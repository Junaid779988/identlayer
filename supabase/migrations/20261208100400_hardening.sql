-- identlayer M2: fixes from the security review of the first four migrations.
--
-- Each section names the attack it closes. The tests that carry out the
-- attacks are supabase/tests/91 to 97.
--
--   1. Guards that answered before row-level security did
--   2. Emergency reads listed to people who must not learn of a report
--   3. An admin could appoint an officer, themselves included
--   4. A reason made of line breaks counted as a reason
--   5. A deal or party could be deleted under its evidence, or given a new id
--   6. A declined or exited status could be moved on without a new decision
--   7. A visible event or buyer file could name a report
--   8. A helper answered about files the caller has nothing to do with
--   9. Functions created later would be callable by everyone
--  10. An agent could try event ids against the hidden ones
--
-- New error code:
--   IL005  the row has evidence recorded against it, so it stays as it is

-- ---------------------------------------------------------------------------
-- 1. Guards run after row-level security, not before it
-- ---------------------------------------------------------------------------
--
-- A BEFORE trigger fires before the WITH CHECK of a policy. The guards below
-- were BEFORE triggers that look things up as the table owner, so a caller
-- with no right to insert could tell from the error (IL00x or 42501) whether
-- a ready report with a given id exists, whether a person is an officer or a
-- platform admin, whether a deal or party exists in another organisation, and
-- which decision another organisation recorded for a party.
--
-- They are now AFTER triggers. An AFTER trigger only runs for a row the
-- policy has already accepted, so a caller who may not insert always gets
-- 42501 and nothing else. The checks still bind every role. What a guard used
-- to stamp on the row (a clock time) moves to a small BEFORE trigger that
-- looks nothing up.

create function app.stamp_decided_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.decided_at := clock_timestamp();
  return new;
end
$$;

create function app.stamp_filed_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.filed_at := date_trunc('milliseconds', clock_timestamp());
  return new;
end
$$;

create function app.stamp_granted_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.granted_at := clock_timestamp();
  return new;
end
$$;

-- decisions

drop trigger decisions_guard on public.decisions;

create or replace function app.decisions_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.is_officer_user(new.org_id, new.officer_user_id, true) then
    raise exception 'A decision must be recorded by an officer or deputy officer of the organisation, or the managed officer named for it'
      using errcode = 'IL002';
  end if;
  return null;
end
$$;

create trigger decisions_stamp before insert on public.decisions
  for each row execute function app.stamp_decided_at();
alter table public.decisions enable always trigger decisions_stamp;

-- Fires before decisions_set_status (triggers fire in name order).
create trigger decisions_guard after insert on public.decisions
  for each row execute function app.decisions_guard();
alter table public.decisions enable always trigger decisions_guard;

-- match_decisions

drop trigger match_decisions_guard on public.match_decisions;

create or replace function app.match_decisions_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.is_officer_user(new.org_id, new.decided_by, true) then
    raise exception 'A match decision must be recorded by an officer or deputy officer of the organisation, or the managed officer named for it'
      using errcode = 'IL002';
  end if;
  return null;
end
$$;

create trigger match_decisions_stamp before insert on public.match_decisions
  for each row execute function app.stamp_decided_at();
alter table public.match_decisions enable always trigger match_decisions_stamp;

create trigger match_decisions_guard after insert on public.match_decisions
  for each row execute function app.match_decisions_guard();
alter table public.match_decisions enable always trigger match_decisions_guard;

-- report_filings

drop trigger report_filings_guard on public.report_filings;

create or replace function app.report_filings_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  current_status public.report_status;
begin
  if not app.is_officer_user(new.org_id, new.filed_by, false) then
    raise exception 'A filing must be recorded by an officer or deputy officer of the organisation, or a managed officer assigned to it'
      using errcode = 'IL002';
  end if;
  select r.status into current_status
  from public.reports r
  where r.id = new.report_id and r.org_id = new.org_id
  for update;
  if current_status is distinct from 'ready' then
    raise exception 'Only a report that is ready can be marked as filed' using errcode = 'IL003';
  end if;
  return null;
end
$$;

create trigger report_filings_stamp before insert on public.report_filings
  for each row execute function app.stamp_filed_at();
alter table public.report_filings enable always trigger report_filings_stamp;

-- Must fire before report_filings_mark_filed, which sets the report to filed.
-- Triggers fire in name order, and "guard" sorts before "mark_filed".
create trigger report_filings_guard after insert on public.report_filings
  for each row execute function app.report_filings_guard();
alter table public.report_filings enable always trigger report_filings_guard;

-- emergency_access

drop trigger emergency_access_guard on public.emergency_access;

create or replace function app.emergency_access_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.memberships m
    join public.organisations o on o.id = m.org_id
    where m.user_id = new.platform_user_id and o.type = 'platform' and m.role in ('owner', 'admin')
  ) then
    raise exception 'Emergency access is for platform admins only' using errcode = 'IL002';
  end if;
  return null;
end
$$;

-- The 24 hour limit is a check constraint against granted_at, so the stamp
-- has to be in place before the row is checked.
create trigger emergency_access_stamp before insert on public.emergency_access
  for each row execute function app.stamp_granted_at();
alter table public.emergency_access enable always trigger emergency_access_stamp;

create trigger emergency_access_guard after insert on public.emergency_access
  for each row execute function app.emergency_access_guard();
alter table public.emergency_access enable always trigger emergency_access_guard;

-- The subject of a row, the agent on a deal, and what may be shared. These
-- functions change nothing on the row, so the same function serves an AFTER
-- trigger.

do $$
declare
  t text;
begin
  foreach t in array array['decisions', 'risk_assessments', 'enhanced_checks', 'retention_events', 'legal_holds', 'files']
  loop
    execute format('drop trigger %I on public.%I', t || '_subject_in_org', t);
    execute format(
      'create trigger %I after insert or update of subject_type, subject_id on public.%I for each row execute function app.check_subject()',
      t || '_subject_in_org', t);
    execute format('alter table public.%I enable always trigger %I', t, t || '_subject_in_org');
  end loop;
end
$$;

drop trigger deals_agent_guard on public.deals;
create trigger deals_agent_guard after insert or update of agent_user_id on public.deals
  for each row execute function app.deals_agent_guard();
alter table public.deals enable always trigger deals_agent_guard;

drop trigger shares_guard on public.shares;
create trigger shares_guard after insert on public.shares
  for each row execute function app.shares_guard();
alter table public.shares enable always trigger shares_guard;

-- ---------------------------------------------------------------------------
-- 6. (with 1) Status follows the decision, in both directions
-- ---------------------------------------------------------------------------
--
-- Before: approved, completed, declined and exited needed a matching
-- decision, but any status could be left freely. An agent could move their
-- own declined deal back to in progress, hiding the officer's decision from
-- the working view. Now a decline or an exit holds until an officer records
-- another decision.
--
-- It was also a BEFORE trigger, so inserting a party under another
-- organisation's id and a chosen status told the caller which decision that
-- organisation had recorded. It is an AFTER trigger now.

create or replace function app.status_needs_decision() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  latest public.decision_kind;
  wanted text := new.status::text;
  ok boolean;
begin
  if tg_op = 'UPDATE' and new.status = old.status then
    return null;
  end if;
  latest := app.latest_decision(new.org_id, tg_argv[0]::public.subject_kind, new.id);

  if latest = 'decline' and wanted <> 'declined' then
    raise exception 'The latest decision is to decline. The status changes only when an officer records another decision'
      using errcode = 'IL003';
  end if;
  if latest = 'exit_relationship' and wanted <> 'exited' then
    raise exception 'The latest decision is to exit the relationship. The status changes only when an officer records another decision'
      using errcode = 'IL003';
  end if;

  if wanted not in ('approved', 'completed', 'declined', 'exited') then
    return null;
  end if;
  ok := case
    when wanted in ('approved', 'completed') then latest in ('proceed', 'proceed_after_enhanced_checks')
    when wanted = 'declined' then latest = 'decline'
    when wanted = 'exited' then latest = 'exit_relationship'
  end;
  if ok is not true then
    raise exception 'Status % needs a recorded decision that matches it', wanted
      using errcode = 'IL003';
  end if;
  return null;
end
$$;

drop trigger parties_status_needs_decision on public.parties;
create trigger parties_status_needs_decision after insert or update of status on public.parties
  for each row execute function app.status_needs_decision('party');
alter table public.parties enable always trigger parties_status_needs_decision;

drop trigger deals_status_needs_decision on public.deals;
create trigger deals_status_needs_decision after insert or update of status on public.deals
  for each row execute function app.status_needs_decision('deal');
alter table public.deals enable always trigger deals_status_needs_decision;

-- ---------------------------------------------------------------------------
-- 2. Emergency reads are officer-only
-- ---------------------------------------------------------------------------
--
-- A read under emergency access is logged with what was read, for example
-- subject_type report and the report's id. The old policy showed every
-- access_log row of the organisation to everyone who reads the organisation,
-- which includes viewers and admins, and showed a platform admin's emergency
-- reads to the other platform admins. Both learned that a report exists.
--
-- Now a row written under emergency access, or one that names a subject, is
-- read only by those who may read reports in that organisation, and by the
-- person who made the read.

drop policy access_log_select on public.access_log;

create policy access_log_select on public.access_log
  for select to authenticated
  using (
    case
      when emergency_access_id is null and subject_type is null and subject_id is null then
        app.can_read_org(org_id)
        or (viewer_user_id = (select auth.uid()) and app.is_member(viewer_org_id))
        or app.has_org_role(viewer_org_id, array['owner', 'admin']::public.membership_role[])
      else
        app.can_read_reports(org_id)
        or (viewer_user_id = (select auth.uid()) and app.is_member(viewer_org_id))
    end
  );

-- A subject is only named for a read under emergency access.
alter table public.access_log
  add constraint access_log_subject_only_under_emergency_access
  check (emergency_access_id is not null or (subject_type is null and subject_id is null));

-- ---------------------------------------------------------------------------
-- 3. An admin manages agents and viewers only
-- ---------------------------------------------------------------------------
--
-- Before: an admin could insert or update any membership except an owner's.
-- So an admin could change their own role to officer, or add a second account
-- as officer, and read every report. Admins must never see officer-only
-- content, so only the owner appoints owners, admins, officers and deputies.

drop policy memberships_insert on public.memberships;
drop policy memberships_update on public.memberships;
drop policy memberships_delete on public.memberships;

create policy memberships_insert on public.memberships
  for insert to authenticated
  with check (
    app.has_org_role(org_id, array['owner']::public.membership_role[])
    or (app.has_org_role(org_id, array['admin']::public.membership_role[]) and role in ('agent', 'viewer'))
  );

create policy memberships_update on public.memberships
  for update to authenticated
  using (
    app.has_org_role(org_id, array['owner']::public.membership_role[])
    or (app.has_org_role(org_id, array['admin']::public.membership_role[]) and role in ('agent', 'viewer'))
  )
  with check (
    app.has_org_role(org_id, array['owner']::public.membership_role[])
    or (app.has_org_role(org_id, array['admin']::public.membership_role[]) and role in ('agent', 'viewer'))
  );

create policy memberships_delete on public.memberships
  for delete to authenticated
  using (
    app.has_org_role(org_id, array['owner']::public.membership_role[])
    or (app.has_org_role(org_id, array['admin']::public.membership_role[]) and role in ('agent', 'viewer'))
  );

-- ---------------------------------------------------------------------------
-- 4. A written reason has something written in it
-- ---------------------------------------------------------------------------
--
-- btrim() removes spaces only, so ten line breaks passed as the "written
-- reason" for emergency access. Count the characters that are not white
-- space or invisible instead.

create function app.visible_length(p_text text) returns integer
language sql immutable set search_path = ''
as $$
  select length(regexp_replace(
    p_text,
    '[\s\u0085 ­ ᠎ -‏ -  -⁤　﻿]',
    '', 'g'))
$$;

alter table public.emergency_access
  add constraint emergency_access_reason_is_written check (app.visible_length(reason) >= 10);
alter table public.decisions
  add constraint decisions_reason_is_written check (app.visible_length(reason) >= 1);
alter table public.match_decisions
  add constraint match_decisions_reason_is_written check (app.visible_length(reason) >= 1);
alter table public.legal_holds
  add constraint legal_holds_reason_is_written check (app.visible_length(reason) >= 1);
alter table public.enhanced_checks
  add constraint enhanced_checks_text_is_written
  check (app.visible_length(measure) >= 1 and app.visible_length(finding) >= 1);

-- ---------------------------------------------------------------------------
-- 5. Evidence keeps the row it is about
-- ---------------------------------------------------------------------------
--
-- decisions, risk_assessments, enhanced_checks, retention_events,
-- legal_holds, files and events name their deal or party by subject_type and
-- subject_id, with no foreign key. The service role could delete a declined
-- party and insert a different one under the same id, which then inherited
-- the old decision, or give the party a new id and leave the evidence
-- pointing at nothing.
--
-- Now: no id changes on any table, and a deal or party with anything recorded
-- against it cannot be deleted. The retention purge will need its own audited
-- function, as it already does for the append-only tables.

create function app.reject_id_change() returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'The id of a row of % cannot be changed', tg_table_name
    using errcode = 'IL005';
end
$$;

do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public'
  loop
    execute format(
      'create trigger %I before update of id on public.%I for each row when (old.id is distinct from new.id) execute function app.reject_id_change()',
      t || '_id_fixed', t);
    execute format('alter table public.%I enable always trigger %I', t, t || '_id_fixed');
  end loop;
end
$$;

create function app.reject_delete_with_evidence() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  what text := tg_argv[0];
begin
  if exists (select 1 from public.decisions x where x.org_id = old.org_id and x.subject_type::text = what and x.subject_id = old.id)
    or exists (select 1 from public.risk_assessments x where x.org_id = old.org_id and x.subject_type::text = what and x.subject_id = old.id)
    or exists (select 1 from public.enhanced_checks x where x.org_id = old.org_id and x.subject_type::text = what and x.subject_id = old.id)
    or exists (select 1 from public.retention_events x where x.org_id = old.org_id and x.subject_type::text = what and x.subject_id = old.id)
    or exists (select 1 from public.legal_holds x where x.org_id = old.org_id and x.subject_type::text = what and x.subject_id = old.id)
    or exists (select 1 from public.files x where x.org_id = old.org_id and x.subject_type::text = what and x.subject_id = old.id)
    or exists (select 1 from public.events x where x.org_id = old.org_id and x.subject_type = what and x.subject_id = old.id)
  then
    raise exception 'This % has evidence recorded against it and cannot be deleted', what
      using errcode = 'IL005';
  end if;
  return old;
end
$$;

create trigger parties_keep_evidence before delete on public.parties
  for each row execute function app.reject_delete_with_evidence('party');
alter table public.parties enable always trigger parties_keep_evidence;

create trigger deals_keep_evidence before delete on public.deals
  for each row execute function app.reject_delete_with_evidence('deal');
alter table public.deals enable always trigger deals_keep_evidence;

-- ---------------------------------------------------------------------------
-- 7. Text that everyone can read does not name a report
-- ---------------------------------------------------------------------------
--
-- packages/core refuses a visible event whose kind or summary mentions a
-- report (mentionsReport() in src/platform/events.ts). The database did not,
-- so an officer writing through the API could put "STR filed in goAML" on a
-- deal's timeline, where the agent reads it. The same words in a buyer file's
-- manifest or path reach the agent and the developer the file is shared with.
--
-- This mirrors mentionsReport() exactly. Like it, it catches obvious slips
-- only: it cannot prove that a text says nothing about a report.

create function app.mentions_report(p_text text) returns boolean
language sql immutable set search_path = ''
as $$
  select p_text ~* '\ygo\s?aml\y|\ysuspicious\s+(?:transaction|activity)\y'
      or p_text ~ '\y(?:STR|SAR|REAR|HRCA?|CNMR|PNMR|AIFT?)\y'
$$;

alter table public.events
  add constraint events_visible_text_does_not_mention_a_report
  check (officer_only or not (app.mentions_report(summary) or app.mentions_report(kind)));

alter table public.files
  add constraint files_buyer_file_does_not_mention_a_report
  check (kind = 'inspection_pack' or not app.mentions_report(manifest::text || ' ' || storage_path));

-- ---------------------------------------------------------------------------
-- 8. file_shared_with_org answers only about the caller's own organisations
-- ---------------------------------------------------------------------------
--
-- It took any file id and any organisation id, so anyone signed in could ask
-- whether a brokerage had shared a file with a developer. The one policy that
-- uses it already requires the caller to belong to the organisation.

create or replace function app.file_shared_with_org(p_file uuid, p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.is_member(p_org) and exists (
    select 1 from public.shares s where s.file_id = p_file and s.to_org_id = p_org
  )
$$;

-- ---------------------------------------------------------------------------
-- 9. Privileges
-- ---------------------------------------------------------------------------
--
-- Postgres lets everyone execute a new function unless told otherwise, and
-- Supabase also grants new functions in public to anon and authenticated.
-- The earlier migrations revoked this function by function, so one forgotten
-- revoke on a later SECURITY DEFINER function would have opened it to anon.
-- From here on, a function created by this role starts with no grants.

alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;

-- Nobody but the owner creates objects in the application schemas.
revoke create on schema public from public, anon, authenticated, service_role;
revoke create on schema app from public, anon, authenticated, service_role;

revoke execute on all functions in schema app from public, anon;
revoke execute on all functions in schema public from public, anon;

-- Used by check constraints, which run as the caller.
grant execute on function app.visible_length(text) to authenticated, service_role;
grant execute on function app.mentions_report(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 10. An API caller does not choose the id of an event
-- ---------------------------------------------------------------------------
--
-- Visible and officer-only events share one table and one primary key. An
-- agent may write events about their own deals, so an insert with a chosen
-- id failed with a unique violation when that id belonged to an event the
-- agent cannot see, and succeeded otherwise. The id now always comes from
-- the column default for API callers. An officer reads it back with
-- RETURNING; everyone else finds their event in event_timeline().

revoke insert (id) on public.events from authenticated;
