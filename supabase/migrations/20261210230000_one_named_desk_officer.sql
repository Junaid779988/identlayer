-- One named desk officer per client (workspace review, 10 December 2026).
--
-- A client brokerage has at most one managed officer named as its
-- compliance officer at a time; others assist (brief, section 8, "Managed
-- service": "our officers are named as a client's compliance officer").
-- The app checks this before naming one (setManagedAssignment in
-- apps/compliance/src/server/system-account.ts), but two transactions under
-- read committed can both find none and both name one. This index makes the
-- second one fail. Assisting assignments are not limited.
--
-- Tested in supabase/tests/99_one_named_desk_officer.sql.

create unique index managed_assignments_one_named_per_client
  on public.managed_assignments (client_org_id)
  where named_as_officer;
