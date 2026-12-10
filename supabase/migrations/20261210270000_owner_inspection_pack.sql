-- identlayer: the owner exports the inspection pack (desk pass, 10 December
-- 2026).
--
-- Brief section 5, "Export the inspection pack": officer and deputy Yes,
-- owner Yes. The app lets the owner of a brokerage export, preview and
-- download a pack (requirePackOfficer in
-- apps/compliance/src/server/usecases/inspection.ts). An export writes two
-- issued files: the pack (kind inspection_pack) and its ZIP (kind
-- inspection_pack_zip, 20261209150000_inspection_pack_zip_kind.sql). The
-- insert policy let the owner write the first and not the second, so the
-- owner's export failed as one write on the database. Both kinds are now
-- open to the owner; every other kind stays an officer's.
--
-- The owner's ZIP is for a pack the owner wrote (app.is_own_pack below). A
-- download reads a pack's latest ZIP (openZip in inspection.ts), so a ZIP
-- the owner added to an officer's pack would take that pack's download away
-- (found in review of this pass). Officers are unchanged.
--
-- Unchanged: who reads a pack or its ZIP (app.can_read_file: those who read
-- reports), the access log row of an export or download (access_log_insert),
-- and the export event (events_insert already lets the owner append
-- officer-only events).

-- True when p_file is an inspection pack of p_org written by the signed-in
-- person. Security definer, so the policy below does not read files through
-- its own row level security.
create function app.is_own_pack(p_org uuid, p_file uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.files f
    where f.id = p_file and f.org_id = p_org and f.kind = 'inspection_pack' and f.created_by = (select auth.uid())
  )
$$;

revoke execute on function app.is_own_pack(uuid, uuid) from public, anon;
grant execute on function app.is_own_pack(uuid, uuid) to authenticated;

drop policy files_insert on public.files;
create policy files_insert on public.files
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      app.is_officer(org_id)
      or (
        app.has_brokerage_role(org_id, array['owner']::public.membership_role[])
        and (
          kind = 'inspection_pack'
          or (kind = 'inspection_pack_zip' and subject_type = 'file' and app.is_own_pack(org_id, subject_id))
        )
      )
    )
  );
