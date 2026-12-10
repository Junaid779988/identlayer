-- identlayer: what the rest of the use-cases needed on a store bound to the
-- signed-in person (bound store coverage, 9 December 2026). Found by running
-- the managed desk, the developer workspace, the platform admin screens, the
-- team page, settings and billing, the inspection pack, onboarding and
-- screening as each person (apps/compliance/src/server/auth/
-- bound-coverage.postgres.test.ts). No new right is given to anyone.
--
-- ---------------------------------------------------------------------------
-- 1. An inspection pack's ZIP is an issued file about the pack
-- ---------------------------------------------------------------------------
--
-- Like a buyer file's PDF (20261209130100_officer_records_and_recovery.sql,
-- section 5): its subject is a file (subject_type 'file'), and only a file of
-- the matching kind of the same organisation. It holds the pack, which holds
-- reports, so it is read by exactly those who may read reports, and it is
-- append-only like every issued file. Who may insert it is unchanged
-- (files_insert: an officer here).

alter table public.files drop constraint files_check;
alter table public.files add constraint files_check check (
  (kind = 'inspection_pack') = (subject_type = 'organisation')
  and (kind in ('buyer_file_pdf', 'inspection_pack_zip')) = (subject_type = 'file')
);

create or replace function app.subject_in_org(p_org uuid, p_subject_type text, p_subject_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_subject_type
    when 'deal' then exists (select 1 from public.deals d where d.id = p_subject_id and d.org_id = p_org)
    when 'party' then exists (select 1 from public.parties p where p.id = p_subject_id and p.org_id = p_org)
    when 'organisation' then p_subject_id = p_org
    when 'file' then exists (select 1 from public.files f where f.id = p_subject_id and f.org_id = p_org and f.kind in ('buyer_file', 'inspection_pack'))
    else false
  end
$$;

-- A rendition names a file of the kind it renders: a buyer file's PDF a buyer
-- file, a pack's ZIP a pack. Otherwise a pack's ZIP could pose as a buyer
-- file's PDF, or the reverse, and be read by the wrong people.
create function app.files_rendition_subject() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  wanted public.file_kind;
begin
  -- Any other pairing of kind and subject is files_check's to refuse (23514).
  if new.subject_type <> 'file' or new.kind not in ('buyer_file_pdf', 'inspection_pack_zip') then
    return new;
  end if;
  wanted := case new.kind
    when 'buyer_file_pdf' then 'buyer_file'::public.file_kind
    else 'inspection_pack'::public.file_kind
  end;
  if not exists (
    select 1 from public.files f where f.id = new.subject_id and f.org_id = new.org_id and f.kind = wanted
  ) then
    raise exception 'A file of this kind is about a file of another kind' using errcode = 'IL004';
  end if;
  return new;
end
$$;

revoke execute on function app.files_rendition_subject() from public, anon, authenticated;

create trigger files_rendition_subject
  before insert on public.files
  for each row execute function app.files_rendition_subject();
alter table public.files enable always trigger files_rendition_subject;

create or replace function app.can_read_file(
  p_org uuid,
  p_file uuid,
  p_kind public.file_kind,
  p_subject_type public.file_subject_kind,
  p_subject_id uuid
) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_kind
    -- An inspection pack holds reports. Officer-only, and never shared.
    when 'inspection_pack' then app.can_read_reports(p_org)
    -- Its ZIP holds the same, and is read by the same people.
    when 'inspection_pack_zip' then p_subject_type = 'file' and app.can_read_reports(p_org)
    -- A rendition is read by whoever may read the buyer file it renders.
    when 'buyer_file_pdf' then p_subject_type = 'file' and app.can_read_file(p_subject_id)
    else app.can_read_org(p_org)
      or app.agent_sees_subject(p_org, p_subject_type::text, p_subject_id)
      or app.file_shared_with_me(p_file)
  end
$$;
