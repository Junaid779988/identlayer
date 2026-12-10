-- Hardening (10 December 2026): accepted list snapshots kept in the database
-- (open question 139).
--
-- The list job keeps the 80 per cent rule: a new download with fewer than
-- 80 per cent of the entries of the list in use is refused (brief, section
-- 12; acceptSnapshot in packages/core/src/platform/lists.ts). The list in use
-- was held in the memory of one process, so in a serverless deployment each
-- run started with nothing and the rule had nothing to compare with. Each
-- accepted snapshot is now a row here, read back as the latest by the next
-- run on any instance (createPostgresListSnapshots in
-- apps/compliance/src/server/jobs/list-snapshots.ts).
--
-- No list source is confirmed (questions 7, 13, 63), so nothing writes here
-- yet. The table holds what a list said when it was accepted, and its
-- version hash is the one stored with every screening, so it is kept as
-- written: append-only for every role, like the other evidence tables.
--
-- The app schema: no signed-in person reads or writes it. Only the server,
-- as the service role.

create table app.list_snapshots (
  id uuid primary key default gen_random_uuid(),
  -- The order rows were written in, so the latest is the last accepted even when two share a time.
  ord bigint generated always as identity,
  list_id text not null check (length(list_id) between 1 and 200),
  source_url text check (source_url is null or length(source_url) between 1 and 2000),
  fetched_at timestamptz not null,
  version_hash text not null check (version_hash ~ '^[0-9a-f]{64}$'),
  entry_count integer not null check (entry_count >= 0),
  entries jsonb not null check (jsonb_typeof(entries) = 'array' and jsonb_array_length(entries) = entry_count),
  accepted_at timestamptz not null default clock_timestamp()
);
create index list_snapshots_latest_idx on app.list_snapshots (list_id, ord desc);

comment on table app.list_snapshots is
  'List snapshots the list job accepted under the 80 per cent rule (open question 139). Append-only; written by the server only.';

revoke all on table app.list_snapshots from public, anon, authenticated, service_role;
grant select, insert on table app.list_snapshots to service_role;

create trigger list_snapshots_append_only before update or delete on app.list_snapshots
  for each row execute function app.reject_change();
alter table app.list_snapshots enable always trigger list_snapshots_append_only;
create trigger list_snapshots_no_truncate before truncate on app.list_snapshots
  for each statement execute function app.reject_change();
alter table app.list_snapshots enable always trigger list_snapshots_no_truncate;
