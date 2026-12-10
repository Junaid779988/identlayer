-- identlayer: a withdrawn share opens nothing in the database (review of the
-- bound store coverage, 9 December 2026).
--
-- withdrawBuyerFileShare (apps/compliance/src/server/usecases/buyerFiles.ts)
-- withdraws a share by appending a file.share_withdrawn event about it; the
-- share row itself is append-only and stays. The app's own reads left a
-- withdrawn share out, but app.file_shared_with_me and
-- app.file_shared_with_org only asked whether a share row existed. So a
-- developer whose share had been withdrawn still read the buyer file, its PDF
-- and the share itself through row-level security (the Data API, or a store
-- bound to them), and could log a read of it. Found by
-- bound-coverage.postgres.test.ts, reading the file as the developer after
-- the withdrawal.
--
-- From here a share counts only while no file.share_withdrawn event of the
-- sharing organisation names it. Nothing new is opened to anyone.

create function app.share_withdrawn(p_org uuid, p_share uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.events e
    where e.org_id = p_org
      and e.subject_type = 'share'
      and e.subject_id = p_share
      and e.kind = 'file.share_withdrawn'
  )
$$;

revoke execute on function app.share_withdrawn(uuid, uuid) from public, anon, authenticated;

create or replace function app.file_shared_with_me(p_file uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.shares s
    where s.file_id = p_file
      and app.is_member(s.to_org_id)
      and not app.share_withdrawn(s.org_id, s.id)
  )
$$;

create or replace function app.file_shared_with_org(p_file uuid, p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.is_member(p_org) and exists (
    select 1 from public.shares s
    where s.file_id = p_file and s.to_org_id = p_org
      and not app.share_withdrawn(s.org_id, s.id)
  )
$$;

-- The receiving organisation sees a share only while it stands. The sharing
-- organisation still sees every share it made, withdrawn or not. A file is
-- shared with an organisation at most once (unique (file_id, to_org_id)), so
-- "the file is still shared with me" is "this share still stands", asked
-- through the helper the policies already use: no new function is opened to
-- a signed-in person.
drop policy shares_select on public.shares;
create policy shares_select on public.shares
  for select to authenticated
  using (app.can_read_org(org_id) or (app.is_member(to_org_id) and app.file_shared_with_me(file_id)));
