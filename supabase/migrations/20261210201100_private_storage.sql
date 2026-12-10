-- Private file storage on Supabase (brief, section 10: "private storage with
-- signed URLs that expire in minutes").
--
-- The app stores every file through the server with the service role key
-- (createSupabaseStorage in apps/compliance/src/server/gateways/storage.ts)
-- and hands out signed links that last at most five minutes. Two private
-- buckets, by what the files are:
--   identlayer-officer   officer material: documents a party uploads
--                        (uploads/<org>/<party>/...), the officer approval
--                        document (uploads/<org>/officer/...), reused identity
--                        documents and receipts (reuse/<org>/...), and
--                        inspection packs (inspection/<org>/...,
--                        inspection-zips/<org>/...), which hold reports.
--   identlayer-records   the organisation's own records: buyer files
--                        (files/<org>/...), their PDFs (renditions/<org>/...)
--                        and programme documents (programme/<org>/...).
-- The second segment of every path is the organisation's id.
--
-- Row-level security on storage.objects decides what a signed-in person may
-- do with their own access token through the Storage API, the same route as
-- the Data API (docs/SUPABASE.md, setup step 4). The app never takes that
-- route, so these policies only ever narrow:
--   - officer material: the organisation's officers and deputy officers (at
--     the assurance level their membership requires) and an assigned managed
--     officer. Not the owner, not an admin, an agent, a viewer, a developer,
--     platform staff or emergency access (whose reads the app must log, and
--     the Storage API would not). No tipping off: report material is
--     officer-only.
--   - the organisation's records: the same people and the owner.
--   - nobody signed in, and nobody anonymous, may upload, change or remove a
--     file. Evidence is append-only.
--
-- storage.buckets and storage.objects belong to Supabase. Their columns used
-- here (buckets: id, name, public, file_size_limit, allowed_mime_types;
-- objects: bucket_id, name) are those of the `Bucket` and `FileObjectV2`
-- types in @supabase/storage-js 2.120.0 (dist/index.d.mts), whose
-- remarks name the `buckets` and `objects` tables the policies apply to.
-- Whether the migration role of a hosted project may insert buckets and
-- create policies on storage.objects is open question 124.
--
-- private_files.objects is the app's own ledger of what it stored: the
-- SHA-256 and size of every file, written when the file is stored and
-- checked on every read (a file whose bytes do not match is refused). It is
-- append-only for every role, and closed to everyone signed in.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('identlayer-officer', 'identlayer-officer', false, null, null),
  ('identlayer-records', 'identlayer-records', false, null, null)
on conflict (id) do update set public = false;

create policy identlayer_officer_material_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'identlayer-officer'
    and split_part(name, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and (
      app.has_brokerage_role(split_part(name, '/', 2)::uuid, array['officer', 'deputy_officer']::public.membership_role[])
      or app.is_managed_officer(split_part(name, '/', 2)::uuid)
    )
  );

create policy identlayer_records_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'identlayer-records'
    and split_part(name, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and (
      app.has_brokerage_role(split_part(name, '/', 2)::uuid, array['officer', 'deputy_officer', 'owner']::public.membership_role[])
      or app.is_managed_officer(split_part(name, '/', 2)::uuid)
    )
  );

-- The ledger.
create schema private_files;
revoke all on schema private_files from public, anon, authenticated;
grant usage on schema private_files to service_role;

create table private_files.objects (
  id uuid primary key default gen_random_uuid(),
  bucket text not null check (bucket in ('identlayer-officer', 'identlayer-records')),
  path text not null check (length(path) between 1 and 512 and path !~ '(^/|//|(^|/)\.\.?(/|$))'),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  size bigint not null check (size >= 0),
  content_type text,
  created_at timestamptz not null default now(),
  constraint objects_one_per_path unique (bucket, path)
);

comment on table private_files.objects is
  'What the app stored in Supabase storage, with its SHA-256. Append-only; checked on every read.';

alter table private_files.objects enable row level security;
alter table private_files.objects force row level security;
revoke all on table private_files.objects from public, anon, authenticated, service_role;
grant select, insert on table private_files.objects to service_role;

create trigger objects_append_only before update or delete on private_files.objects
  for each row execute function app.reject_change();
alter table private_files.objects enable always trigger objects_append_only;
create trigger objects_no_truncate before truncate on private_files.objects
  for each statement execute function app.reject_change();
alter table private_files.objects enable always trigger objects_no_truncate;
