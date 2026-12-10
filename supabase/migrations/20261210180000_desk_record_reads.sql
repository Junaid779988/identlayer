-- identlayer: the managed desk reads its own record (writes review,
-- 10 December 2026).
--
-- Every piece of work done through the desk writes an officer-only line on
-- the desk's own chain (desk.<action>, logDeskAction in
-- apps/compliance/src/server/usecases/deskConsole.ts), and the desk's screens
-- list those lines for the desk's officers. The app's rule for who reads
-- officer-only events (callerSeesOfficerOnly in packages/core) lets the
-- officer, deputy officer and owner of a managed service read their own
-- organisation's. events_select did not: it allowed only can_read_reports,
-- which is about brokerages (has_brokerage_role) and the clients a managed
-- officer is assigned to. So in supabase mode a desk officer read no line of
-- the desk's own record, and the desk's activity was always empty, while the
-- lines were written.
--
-- Now the officer, deputy officer and owner of a managed service also read
-- its own events, as in the local store. Nobody else gains anything: agents,
-- admins and viewers of the managed service, and every other organisation,
-- still read only event_timeline() or nothing. No brokerage changes.

create function app.reads_own_desk_record(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.org_type(p_org) = 'managed_service'
     and app.has_org_role(p_org, array['officer', 'deputy_officer', 'owner']::public.membership_role[])
$$;

revoke execute on function app.reads_own_desk_record(uuid) from public, anon;
grant execute on function app.reads_own_desk_record(uuid) to authenticated, service_role;

drop policy events_select on public.events;
create policy events_select on public.events
  for select to authenticated
  using (app.can_read_reports(org_id) or app.reads_own_desk_record(org_id));
