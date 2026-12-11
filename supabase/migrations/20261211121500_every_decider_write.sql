-- identlayer: every officer write follows the decider rule, in the same order
-- as the officer approval rows (writes pass, 11 December 2026). CLAUDE.md
-- rule 1, "a named officer decides", enforced in the data layer.
--
-- The dbrule pass (20261211110000_deciders_follow_approval.sql) made
-- app.can_decide and app.is_officer_user(..., true) read core decidersOf
-- (packages/core/src/platform/deciders.ts; sources there: brief section 5;
-- ER-087, ER-093, DG-083 and DG-085 in ae.real_estate; questions 58, 282 and
-- 283) through app.decides_for. Four kinds of officer write still asked only
-- whether the person is an officer (app.is_officer, app.can_write_reports),
-- though the app sends each through requireNamedOfficer
-- (apps/compliance/src/server/usecases/_ctx.ts):
--   1. legal holds, placed and released (usecases/legalHolds.ts);
--   2. a report marked ready to file (usecases/markReportReady.ts);
--   3. officer events that record a decision: decision.*, the match call,
--      the report marked ready or filed, the hold placed or released, the
--      source of funds or wealth verified, an engagement's red flag or
--      control, a policy approved and the business risk assessment signed off
--      (the kinds the named-officer use cases emit), and the inspection pack's
--      export and download (usecases/inspection.ts, requirePackOfficer: the
--      decider or the brokerage's owner, 20261210270000_owner_inspection_pack.sql);
--      the owner could write any of them in their own name;
--   4. the inspection pack and its ZIP (files of kind inspection_pack and
--      inspection_pack_zip), which any officer could write.
-- Each now asks app.can_decide for the signed-in person (row-level security)
-- and app.decides_for for whoever the row names (a trigger, the service role
-- included), as the decisions, match decisions and filings already do. Each
-- trigger pair takes the lock BEFORE the row is written and reads the rule
-- AFTER it, once row-level security has answered, so a person the policy
-- refuses gets the policy's refusal whatever the row (no tipping off: the
-- refusal an agent reads does not depend on what exists).
--
-- The race the review of the dbrule pass left open: a decision written at the
-- same moment as a new officer approval upload or acceptance committed against
-- the approval rows its statement had read, and officer_approvals.created_at
-- was the writing transaction's start, so the record could show a decision
-- stamped after an upload that replaced its writer. Now:
--   - one lock per organisation, app.lock_deciders, is taken by every officer
--     approval row before it is written and by every write the decider rule
--     guards before the rule is read. It is the organisation's event chain
--     lock (app.events_chain, 20261208100200_integrity.sql), which every such
--     write takes anyway when it records its event, so no new order between
--     locks is made and two writers cannot wait on each other through it;
--   - the rule is read again after the lock, in a statement of its own, so it
--     sees every approval row committed before the lock was granted (READ
--     COMMITTED, the isolation the app's transactions use: postgres.js
--     `begin`, packages/db/src/driver.ts). A policy reads the statement's
--     snapshot, taken before the lock, so it can only refuse more; the
--     trigger is the answer;
--   - officer_approvals.created_at is stamped when the row is written, under
--     the lock (clock_timestamp()), for every API role. An approval row and a
--     decision are then in the order they were made: whichever took the lock
--     first is stamped first, and the other waits for it to commit.
--
-- Report drafts made by one trigger are made once (writes pass, item 4):
-- reports.trigger_key names the fact a draft is for, and the index
-- reports_one_per_trigger keeps one report per key in an organisation. The
-- app sets it for drafts a match call raises (recordMatchDecision.ts), so two
-- identical calls sent at once make one draft.
--
-- Nothing here changes who reads what. Events, files and officer approvals
-- stay append-only.

-- The organisation's decider lock: held until the transaction ends.
create function app.lock_deciders(p_org uuid) returns void
language sql volatile security definer set search_path = ''
as $$
  -- The same key as app.events_chain (20261208100200_integrity.sql).
  select pg_advisory_xact_lock(hashtextextended('identlayer.events.' || p_org::text, 0))
$$;

comment on function app.lock_deciders(uuid) is
  'Takes the organisation''s event chain lock, shared by officer approval rows and every write the decider rule guards (writes pass).';

-- Takes the lock, then reads the rule in a statement of its own, so the
-- answer sees every approval row committed before the lock was granted.
create function app.require_decider(p_org uuid, p_user uuid, p_what text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform app.lock_deciders(p_org);
  if not app.decides_for(p_org, p_user) then
    raise exception '% must be recorded by someone who may decide for the organisation now', p_what
      using errcode = 'IL002';
  end if;
end
$$;

-- The owner of the brokerage: the one person besides the decider who exports
-- an inspection pack (20261210270000_owner_inspection_pack.sql; question 180).
create function app.owns_brokerage(p_org uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.organisations o on o.id = m.org_id
    where m.org_id = p_org and m.user_id = p_user and m.role = 'owner' and o.type = 'brokerage'
  )
$$;

-- Event kinds that record a decision: only someone who may decide writes them
-- in their own name. Each is emitted only after requireNamedOfficer
-- (apps/compliance/src/server/usecases: recordDecision.ts,
-- recordMatchDecision.ts, markReportReady.ts, markReportFiled.ts,
-- legalHolds.ts, verifySourceOfFunds.ts, engagementReview.ts, policies.ts and
-- businessRisk.ts through requireProgrammeSigner).
create function app.event_kind_decides(p_kind text) returns boolean
language sql immutable set search_path = ''
as $$
  select p_kind like 'decision.%'
      or p_kind in (
        'match.decision_recorded',
        'report.marked_ready',
        'report.filed',
        'report_filing.recorded',
        'legal_hold.placed',
        'legal_hold.released',
        'source_of_funds.verified',
        'source_of_wealth.verified',
        'engagement.red_flag_recorded',
        'engagement.control_confirmed',
        'programme.policy.approved',
        'programme.risk_assessment.signed_off'
      )
$$;

-- The inspection pack's own events: the decider or the brokerage's owner
-- (inspection.ts, requirePackOfficer).
create function app.event_kind_exports_pack(p_kind text) returns boolean
language sql immutable set search_path = ''
as $$
  select p_kind in ('inspection.exported', 'inspection.downloaded')
$$;

grant execute on function app.event_kind_decides(text), app.event_kind_exports_pack(text) to authenticated, service_role;
revoke execute on function app.lock_deciders(uuid), app.require_decider(uuid, uuid, text), app.owns_brokerage(uuid, uuid)
  from public, anon, authenticated, service_role;

-- 1. Officer approval rows take the lock and are stamped under it. A database
-- administrator's session (migrations, the test fixture) keeps a time it
-- sets; every API role gets the time of the insert.
create function app.officer_approvals_stamp() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.lock_deciders(new.org_id);
  -- The session's role (Supabase sets it per request), not this function's owner.
  if current_setting('role', true) in ('anon', 'authenticated', 'service_role') or new.created_at = now() then
    new.created_at := clock_timestamp();
  end if;
  return new;
end
$$;

-- Named to fire before officer_approvals_refuse_when_held (BEFORE triggers
-- fire in name order).
create trigger officer_approvals_decider_lock
  before insert on public.officer_approvals
  for each row execute function app.officer_approvals_stamp();

-- 2. Decisions, match decisions and filings take the lock before they are
-- stamped (decisions_stamp, match_decisions_stamp, report_filings_stamp fire
-- after it by name); their guards (decisions_guard, match_decisions_guard,
-- report_filings_guard, AFTER INSERT) then read the rule after the lock.
create function app.take_decider_lock() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.lock_deciders(new.org_id);
  return new;
end
$$;

create trigger decisions_decider_lock
  before insert on public.decisions
  for each row execute function app.take_decider_lock();
create trigger match_decisions_decider_lock
  before insert on public.match_decisions
  for each row execute function app.take_decider_lock();
create trigger report_filings_decider_lock
  before insert on public.report_filings
  for each row execute function app.take_decider_lock();

-- 3. Legal holds: placed by placed_by, released by the signed-in person (or,
-- for the service role, released_by). Fires before legal_holds_guard.
create function app.legal_holds_by_decider() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_when = 'BEFORE' then
    perform app.lock_deciders(new.org_id);
    return new;
  end if;
  if tg_op = 'INSERT' then
    perform app.require_decider(new.org_id, new.placed_by, 'A legal hold');
  elsif new.released_at is not null and old.released_at is null then
    perform app.require_decider(new.org_id, new.released_by, 'The release of a legal hold');
  end if;
  return null;
end
$$;

create trigger legal_holds_decider_lock
  before insert or update on public.legal_holds
  for each row execute function app.legal_holds_by_decider();
create trigger legal_holds_decider_guard
  after insert or update on public.legal_holds
  for each row execute function app.legal_holds_by_decider();

drop policy legal_holds_insert on public.legal_holds;
create policy legal_holds_insert on public.legal_holds
  for insert to authenticated
  with check (placed_by = (select auth.uid()) and app.can_write_reports(org_id) and app.can_decide(org_id));

drop policy legal_holds_update on public.legal_holds;
create policy legal_holds_update on public.legal_holds
  for update to authenticated
  using (app.can_write_reports(org_id))
  with check (app.can_write_reports(org_id) and app.can_decide(org_id));

-- 4. A report marked ready: by the signed-in person who may decide. The
-- service role (the system's own writes) has no person on the row to ask
-- about and moves no report to ready (system.ts writes drafts only).
create function app.reports_ready_by_decider() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.trigger_key is distinct from old.trigger_key then
    raise exception 'The trigger a report was drafted for cannot be changed' using errcode = 'IL003';
  end if;
  if not (new.status = 'ready' and old.status is distinct from 'ready' and (select auth.uid()) is not null) then
    return case when tg_when = 'BEFORE' then new end;
  end if;
  if tg_when = 'BEFORE' then
    perform app.lock_deciders(new.org_id);
    return new;
  end if;
  perform app.require_decider(new.org_id, (select auth.uid()), 'A report marked ready');
  return null;
end
$$;

-- A row written as ready, by a person, needs the decider in the policy too, so
-- an officer the rule refuses reads the same refusal as anyone the policy
-- refuses. Drafts stay with whoever writes reports.
drop policy reports_update on public.reports;
create policy reports_update on public.reports
  for update to authenticated
  using (app.can_write_reports(org_id))
  with check (app.can_write_reports(org_id) and (status = 'draft' or app.can_decide(org_id)));

-- 5. Officer events that record a decision, and the pack's events. Fires
-- after events_chain by name (BEFORE triggers fire in name order), which
-- takes the same lock first, so the lock is held either way.
create function app.events_by_decider() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  person uuid;
begin
  if not (app.event_kind_decides(new.kind) or app.event_kind_exports_pack(new.kind)) then
    return case when tg_when = 'BEFORE' then new end;
  end if;
  if tg_when = 'BEFORE' then
    perform app.lock_deciders(new.org_id);
    return new;
  end if;
  if new.actor ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    person := new.actor::uuid;
  end if;
  if person is null then
    -- The system's own actors (system:...) never record a decision.
    raise exception 'An event that records a decision must name the person who made it' using errcode = 'IL002';
  end if;
  if app.decides_for(new.org_id, person) then
    return null;
  end if;
  if app.event_kind_exports_pack(new.kind) and app.owns_brokerage(new.org_id, person) then
    return null;
  end if;
  raise exception 'An event that records a decision must be written by someone who may decide for the organisation now'
    using errcode = 'IL002';
end
$$;

create trigger events_decider_lock
  before insert on public.events
  for each row execute function app.events_by_decider();
create trigger events_decider_guard
  after insert on public.events
  for each row execute function app.events_by_decider();

drop policy events_insert on public.events;
create policy events_insert on public.events
  for insert to authenticated
  with check (
    actor = (select auth.uid())::text
    and kind not in ('officer_approval.approved', 'organisation.suspended', 'organisation.read_only', 'organisation.reinstated')
    and kind not like 'officer\_approval.returned.%'
    and kind not like 'second\_factor.%'
    and kind not like 'emergency\_access.%'
    and kind not like 'operator.%'
    and subject_type <> 'emergency_access'
    and subject_type <> 'operator_task'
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
    and (
      not (app.event_kind_decides(kind) or app.event_kind_exports_pack(kind))
      or app.can_decide(org_id)
      or (app.event_kind_exports_pack(kind) and app.has_brokerage_role(org_id, array['owner']::public.membership_role[]))
    )
  );

-- 6. The inspection pack and its ZIP: the decider or the brokerage's owner,
-- by created_by (the signed-in person, or whom the service role names).
create function app.files_pack_by_decider() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  person uuid := coalesce((select auth.uid()), new.created_by);
begin
  if new.kind not in ('inspection_pack', 'inspection_pack_zip') then
    return case when tg_when = 'BEFORE' then new end;
  end if;
  if tg_when = 'BEFORE' then
    perform app.lock_deciders(new.org_id);
    return new;
  end if;
  -- The server's own write naming nobody (the service role, no created_by)
  -- has no person to ask about, as a report marked ready by it; the app
  -- writes packs only through the person's own session (inspection.ts).
  if person is null or app.decides_for(new.org_id, person) or app.owns_brokerage(new.org_id, person) then
    return null;
  end if;
  raise exception 'An inspection pack is exported by someone who may decide for the organisation now, or its owner'
    using errcode = 'IL002';
end
$$;

-- Fires before files_refuse_when_held and files_rendition_subject by name.
create trigger files_pack_decider_lock
  before insert on public.files
  for each row execute function app.files_pack_by_decider();
create trigger files_pack_decider_guard
  after insert on public.files
  for each row execute function app.files_pack_by_decider();

drop policy files_insert on public.files;
create policy files_insert on public.files
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      (kind not in ('inspection_pack', 'inspection_pack_zip') and app.is_officer(org_id))
      or (kind in ('inspection_pack', 'inspection_pack_zip') and app.can_decide(org_id))
      or (
        app.has_brokerage_role(org_id, array['owner']::public.membership_role[])
        and (
          kind = 'inspection_pack'
          or (kind = 'inspection_pack_zip' and subject_type = 'file' and app.is_own_pack(org_id, subject_id))
        )
      )
    )
  );

-- 7. The writes that already asked app.can_decide in a policy read it again
-- after the lock: the rated business risk assessment (risk_assessments_insert,
-- 20261209130100_officer_records_and_recovery.sql) ...
create function app.risk_assessments_by_decider() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not (new.subject_type = 'programme' and new.rating <> 'none' and (select auth.uid()) is not null) then
    return case when tg_when = 'BEFORE' then new end;
  end if;
  if tg_when = 'BEFORE' then
    perform app.lock_deciders(new.org_id);
    return new;
  end if;
  perform app.require_decider(new.org_id, (select auth.uid()), 'A rated business risk assessment');
  return null;
end
$$;

create trigger risk_assessments_decider_lock
  before insert on public.risk_assessments
  for each row execute function app.risk_assessments_by_decider();
create trigger risk_assessments_decider_guard
  after insert on public.risk_assessments
  for each row execute function app.risk_assessments_by_decider();

-- ... and placing, lifting and exiting through a hold
-- (20261210200000_hold_kept_from_status.sql), unchanged but for the lock,
-- taken before the first time the rule is read.
create or replace function app.keep_hold_off_status()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  kind public.subject_kind := tg_argv[0]::public.subject_kind;
begin
  if (select auth.uid()) is not null and (
    new.status in ('on_hold', 'exited')
    or (tg_op = 'UPDATE' and old.status is distinct from new.status)
  ) then
    perform app.lock_deciders(new.org_id);
  end if;
  -- `exited` comes only from compliance (6 below).
  -- Only on UPDATE: row-level security has already chosen the rows, and a
  -- new row has no decisions to ask about.
  if tg_op = 'UPDATE' and new.status = 'exited'
     and new.status is distinct from old.status
     and (select auth.uid()) is not null and not app.can_decide(new.org_id) then
    raise exception 'Status % needs a recorded decision that matches it', new.status
      using errcode = 'IL003';
  end if;
  if new.status = 'on_hold' then
    if (select auth.uid()) is not null and not app.can_decide(new.org_id) then
      raise exception 'Only compliance places a hold'
        using errcode = '42501';
    end if;
    insert into public.status_holds (org_id, subject_type, subject_id)
    values (new.org_id, kind, new.id)
    on conflict (subject_type, subject_id) do nothing;
    if tg_op = 'INSERT' or old.status in ('approved', 'completed', 'cleared', 'declined', 'exited', 'on_hold') then
      new.status := 'with_compliance';
    else
      new.status := old.status;
    end if;
  elsif tg_op = 'UPDATE' and (
    (select auth.uid()) is null
    or app.can_decide(new.org_id)
  ) then
    delete from public.status_holds h
    where h.subject_type = kind and h.subject_id = new.id;
  end if;
  return new;
end
$$;

-- 8. One draft per trigger. The key is the app's (recordMatchDecision.ts,
-- matchDraftTriggerKey); null for every other report, as before.
alter table public.reports add column trigger_key text;
alter table public.reports add constraint reports_trigger_key_shape
  check (trigger_key is null or (length(trigger_key) between 1 and 200));
create unique index reports_one_per_trigger on public.reports (org_id, trigger_key)
  where trigger_key is not null;
grant select (trigger_key), insert (trigger_key) on public.reports to authenticated;
grant select (trigger_key), insert (trigger_key) on public.reports to service_role;

create trigger reports_ready_decider_lock
  before update on public.reports
  for each row execute function app.reports_ready_by_decider();
create trigger reports_ready_decider_guard
  after update on public.reports
  for each row execute function app.reports_ready_by_decider();

-- As every guard since 20261208100200_integrity.sql: the new triggers fire
-- whatever session_replication_role a session sets.
alter table public.officer_approvals enable always trigger officer_approvals_decider_lock;
alter table public.decisions enable always trigger decisions_decider_lock;
alter table public.match_decisions enable always trigger match_decisions_decider_lock;
alter table public.report_filings enable always trigger report_filings_decider_lock;
alter table public.legal_holds enable always trigger legal_holds_decider_lock;
alter table public.legal_holds enable always trigger legal_holds_decider_guard;
alter table public.reports enable always trigger reports_ready_decider_lock;
alter table public.reports enable always trigger reports_ready_decider_guard;
alter table public.events enable always trigger events_decider_lock;
alter table public.events enable always trigger events_decider_guard;
alter table public.files enable always trigger files_pack_decider_lock;
alter table public.files enable always trigger files_pack_decider_guard;
alter table public.risk_assessments enable always trigger risk_assessments_decider_lock;
alter table public.risk_assessments enable always trigger risk_assessments_decider_guard;
