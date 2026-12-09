-- identlayer: only the platform accepts an officer approval or writes its own
-- events (review of the store work, 9 December 2026).
--
-- ---------------------------------------------------------------------------
-- 1. Accepting an officer approval
-- ---------------------------------------------------------------------------
--
-- The app reads a row of officer_approvals with approved_at set as the
-- platform's acceptance of the officer (officerApprovalState in
-- packages/core/src/platform/account.ts), and that acceptance opens decisions,
-- reports and filings. The platform accepts through the server's own identity
-- (the service role, src/server/system-account.ts).
--
-- authenticated held insert on approved_at, and the insert policy lets an
-- owner or admin add rows for their organisation. So an owner with their own
-- access token (the Data API, or a store bound to them) could write an
-- accepted row and accept their own officer, with nobody at the platform
-- checking the supervisor's approval. The app refused it; the database did
-- not.
--
-- Now a signed-in person can only upload: approved_at is not theirs to write,
-- and the policy also says so, so a later grant cannot open it again.

revoke insert (approved_at) on public.officer_approvals from authenticated;

drop policy officer_approvals_insert on public.officer_approvals;
create policy officer_approvals_insert on public.officer_approvals
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and approved_at is null
    and app.has_org_role(org_id, array['owner', 'admin']::public.membership_role[])
  );

-- ---------------------------------------------------------------------------
-- 2. The platform's own events
-- ---------------------------------------------------------------------------
--
-- The app reads some events as the platform's word: officer_approval.approved,
-- officer_approval.returned.<reason> (a returned upload), and
-- organisation.suspended, organisation.read_only and organisation.reinstated
-- (the emergency state, emergencyStateFrom in packages/core). The platform
-- writes them through the service role. The app refuses them from anyone
-- inside an organisation (guardAccountRecords, src/server/account-store.ts),
-- but events_insert let any member who may write an event write these kinds
-- too: the owner of a suspended organisation could reinstate it, and an agent
-- could suspend their own. Now no signed-in person may write them.

drop policy events_insert on public.events;
create policy events_insert on public.events
  for insert to authenticated
  with check (
    actor = (select auth.uid())::text
    and kind not in ('officer_approval.approved', 'organisation.suspended', 'organisation.read_only', 'organisation.reinstated')
    and kind not like 'officer\_approval.returned.%'
    and (
      app.is_officer(org_id)
      or app.has_brokerage_role(org_id, array['owner']::public.membership_role[])
      or (
        not officer_only
        and (
          app.has_org_role(org_id, array['owner', 'admin']::public.membership_role[])
          or app.agent_sees_subject(org_id, subject_type, subject_id)
        )
      )
    )
  );
