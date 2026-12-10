-- identlayer: team pass review, 10 December 2026.
--
-- A read only organisation can still read (getContext's emergencyAllows in
-- apps/compliance/src/server/context.ts), and every read of a file is logged
-- (access_log, append-only evidence). The app's guarded store keeps
-- access_log open while read only (guardAccountRecords in
-- apps/compliance/src/server/account-store.ts); app.refuse_write_when_held
-- (20261210260000_team_invitations_and_org_states.sql) refused it, so in
-- supabase mode an officer of a read only organisation could not download
-- its inspection pack. Now: a new access_log row is taken while read only,
-- and still refused while suspended, when nobody there reads.

create or replace function app.refuse_write_when_held() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  prior jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  orgs uuid[];
  o uuid;
  state text;
begin
  if (select auth.uid()) is null or app.is_platform_admin() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_table_name = 'organisations' then
    orgs := array[(r ->> 'id')::uuid];
  elsif tg_table_name = 'managed_assignments' then
    orgs := array[(r ->> 'client_org_id')::uuid];
  else
    orgs := array[(r ->> 'org_id')::uuid];
    if prior is not null then orgs := orgs || (prior ->> 'org_id')::uuid; end if;
  end if;
  foreach o in array orgs loop
    if o is null or not app.acts_for_org(o) then continue; end if;
    state := app.org_emergency_state(o);
    if state = 'suspended' then
      raise exception 'This organisation is suspended' using errcode = 'ILT02';
    elsif state = 'read_only' then
      -- A read is still logged while read only: the log of it is not a change.
      if tg_table_name = 'access_log' and tg_op = 'INSERT' then continue; end if;
      raise exception 'This organisation is read only' using errcode = 'ILT02';
    end if;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;

revoke execute on function app.refuse_write_when_held() from public, anon, authenticated;
