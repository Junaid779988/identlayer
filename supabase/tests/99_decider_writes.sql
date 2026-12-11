-- Every officer write follows the decider rule (writes pass, 11 December
-- 2026; supabase/migrations/20261211121500_every_decider_write.sql): legal
-- holds, a report marked ready, officer events that record a decision, the
-- inspection pack's events and files. Core decidersOf
-- (packages/core/src/platform/deciders.ts) is the rule.
--
-- One brokerage of its own, w (Demo Writes Realty), so no other file's rows
-- move:
--   w_officer  officer the accepted approval names
--   w_other    officer the approval does not name
--   w_deputy   deputy officer
--   w_owner    owner (exports the inspection pack, decides nothing else)
--   w_agent    agent
-- Each attack tries the Data API (the person's own session, row-level
-- security) and the trigger (the service role naming the person). Rolled
-- back at the end.

begin;

insert into auth.users (id, email)
select tests.id(u), u || '@demo.invalid'
from unnest(array['w_owner', 'w_officer', 'w_other', 'w_deputy', 'w_agent']) as u;

insert into public.organisations (id, type, name, slug, jurisdiction_kind, licensing_authority, sector_pack_ids, plan) values
  (tests.id('w'), 'brokerage', 'Demo Writes Realty', 'demo-writes-realty', 'mainland', 'Demo authority', '{ae.real_estate}', 'demo');

insert into public.memberships (id, org_id, user_id, role, mfa_required) values
  (tests.id('w_owner.m'), tests.id('w'), tests.id('w_owner'), 'owner', true),
  (tests.id('w_officer.m'), tests.id('w'), tests.id('w_officer'), 'officer', true),
  (tests.id('w_other.m'), tests.id('w'), tests.id('w_other'), 'officer', true),
  (tests.id('w_deputy.m'), tests.id('w'), tests.id('w_deputy'), 'deputy_officer', true),
  (tests.id('w_agent.m'), tests.id('w'), tests.id('w_agent'), 'agent', false);

insert into public.parties (id, org_id, kind, display_name, residence_country, created_by) values
  (tests.id('w.buyer'), tests.id('w'), 'individual', 'Demo Writes Buyer', 'AE', tests.id('w_agent'));

-- Every officer write the rule guards, by p_person, as themselves or named by
-- the service role. One outcome per write, in this order:
--   hold, ready, decision event, export event, pack file
-- 'ok' when written, else the SQLSTATE, or 'none' when an update touched no
-- row. The service role has no person on a report marked ready, so 'n/a'.
create function tests.writes_now(p_person text, p_as_self boolean) returns text
language plpgsql
as $$
declare
  w uuid := tests.id('w');
  who uuid := tests.id(p_person);
  deal uuid := gen_random_uuid();
  report uuid := gen_random_uuid();
  outcomes text[] := '{}';
  stmt text;
  touched bigint;
begin
  perform tests.logout();
  insert into public.deals (id, org_id, sector, type, emirate, tenure, price_aed, agent_user_id)
  values (deal, w, 'ae.real_estate', 'sale', 'Dubai', 'freehold', 900000, tests.id('w_agent'));
  insert into public.reports (id, org_id, type, party_id, payload, created_by) values (report, w, 'STR', tests.id('w.buyer'), '{}', tests.id('w_officer'));
  if p_as_self then
    perform tests.login(p_person, 'aal2');
  else
    perform tests.become('service_role');
  end if;
  foreach stmt in array array[
    format('insert into public.legal_holds (org_id, subject_type, subject_id, reason, placed_by) values (%L, ''deal'', %L, ''Demo hold reason'', %L)', w, deal, who),
    case when p_as_self then format('update public.reports set status = ''ready'' where id = %L', report) else null end,
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values (%L, ''party'', %L, ''decision.recorded'', %L, ''Decision recorded'', tests.hash(''w-d''), true)', w, tests.id('w.buyer'), who),
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values (%L, ''organisation'', %L, ''inspection.exported'', %L, ''Inspection pack exported'', tests.hash(''w-i''), true)', w, w, who),
    format('insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, retain_until, created_by) values (%L, ''inspection_pack'', ''organisation'', %L, ''{"version":1}'', tests.hash(%L), %L, null, %L)', w, w, report::text, 'files/w/' || report || '.zip', who)
  ]
  loop
    if stmt is null then
      outcomes := outcomes || 'n/a'::text;
      continue;
    end if;
    begin
      execute stmt;
      get diagnostics touched = row_count;
      outcomes := outcomes || case when touched = 0 then 'none' else 'ok' end;
    exception when others then
      outcomes := outcomes || sqlstate::text;
    end;
  end loop;
  perform tests.logout();
  return array_to_string(outcomes, ',');
end
$$;

do $$
declare
  w uuid := tests.id('w');
  upload uuid;
  hold uuid := gen_random_uuid();
  stamped timestamptz;
  outcome text;
begin
  -- 1. No approval yet: nobody writes a decision; the owner still exports.
  perform tests.ok(tests.writes_now('w_officer', true) = '42501,42501,42501,42501,42501',
    'with no approval the officer writes none of them in their own session (got ' || tests.writes_now('w_officer', true) || ')');
  perform tests.ok(tests.writes_now('w_officer', false) = 'IL002,n/a,IL002,IL002,IL002',
    'nor named by the service role (got ' || tests.writes_now('w_officer', false) || ')');
  perform tests.ok(tests.writes_now('w_owner', true) = '42501,none,42501,ok,ok',
    'the owner exports the pack and writes no decision, approval or not (got ' || tests.writes_now('w_owner', true) || ')');

  -- 2. The accepted approval names w_officer.
  perform tests.approve_officer('w', 'w_officer');
  perform tests.ok(tests.writes_now('w_officer', true) = 'ok,ok,ok,ok,ok',
    'the approved officer writes each in their own session (got ' || tests.writes_now('w_officer', true) || ')');
  perform tests.ok(tests.writes_now('w_officer', false) = 'ok,n/a,ok,ok,ok',
    'and may be named by the service role (got ' || tests.writes_now('w_officer', false) || ')');
  perform tests.ok(tests.writes_now('w_deputy', true) = 'ok,ok,ok,ok,ok',
    'the deputy writes each beside the approved officer (got ' || tests.writes_now('w_deputy', true) || ')');
  perform tests.ok(tests.writes_now('w_other', true) = '42501,42501,42501,42501,42501',
    'an officer the approval does not name writes none (got ' || tests.writes_now('w_other', true) || ')');
  perform tests.ok(tests.writes_now('w_other', false) = 'IL002,n/a,IL002,IL002,IL002',
    'nor named by the service role (got ' || tests.writes_now('w_other', false) || ')');
  perform tests.ok(tests.writes_now('w_owner', true) = '42501,none,42501,ok,ok',
    'the owner exports the pack and decides nothing (got ' || tests.writes_now('w_owner', true) || ')');
  perform tests.ok(tests.writes_now('w_owner', false) = 'IL002,n/a,IL002,ok,ok',
    'named by the service role the same (got ' || tests.writes_now('w_owner', false) || ')');
  -- An agent reads the policy's refusal on every write, as for any refused
  -- row: nothing in it says whether a hold or a report exists.
  perform tests.ok(tests.writes_now('w_agent', true) = '42501,none,42501,42501,42501',
    'an agent writes none (got ' || tests.writes_now('w_agent', true) || ')');
  perform tests.ok(tests.writes_now('w_agent', false) = 'IL002,n/a,IL002,IL002,IL002',
    'nor named by the service role (got ' || tests.writes_now('w_agent', false) || ')');

  -- The system's own actors never record a decision.
  perform tests.become('service_role');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values (%L, ''party'', %L, ''match.decision_recorded'', ''system:triggers'', ''Forged'', tests.hash(''w-s''), true)', w, tests.id('w.buyer')),
    'a decision event in a system actor''s name is refused', 'IL002');
  perform tests.logout();

  -- 3. A hold placed by the approved officer: released by the deputy, not by
  --    the officer the approval does not name.
  perform tests.login('w_officer', 'aal2');
  insert into public.legal_holds (id, org_id, subject_type, subject_id, reason, placed_by)
  values (hold, w, 'party', tests.id('w.buyer'), 'Demo hold to release', tests.id('w_officer'));
  perform tests.login('w_other', 'aal2');
  perform tests.throws(format('update public.legal_holds set released_at = now(), release_reason = ''Demo'' where id = %L', hold),
    'an officer the approval does not name cannot release a hold', '42501');
  perform tests.become('service_role');
  perform tests.throws(format('update public.legal_holds set released_at = now(), released_by = %L, release_reason = ''Demo'' where id = %L', tests.id('w_other'), hold),
    'nor be named releasing it by the service role', 'IL002');
  perform tests.login('w_deputy', 'aal2');
  perform tests.lives(format('update public.legal_holds set released_at = now(), release_reason = ''Demo'' where id = %L', hold),
    'the deputy releases it');
  perform tests.logout();
  perform tests.ok((select released_by from public.legal_holds where id = hold) = tests.id('w_deputy'), 'released in the deputy''s name');

  -- 4. A newer upload waits for the platform's check: nobody writes, the
  --    approved officer included; the owner still exports (question 180).
  upload := tests.upload_officer('w', 'w_other');
  perform tests.ok(tests.writes_now('w_officer', true) = '42501,42501,42501,42501,42501',
    'while an upload waits the approved officer writes none (got ' || tests.writes_now('w_officer', true) || ')');
  perform tests.ok(tests.writes_now('w_deputy', false) = 'IL002,n/a,IL002,IL002,IL002',
    'nor the deputy named by the service role (got ' || tests.writes_now('w_deputy', false) || ')');
  perform tests.ok(tests.writes_now('w_owner', true) = '42501,none,42501,ok,ok',
    'the owner still exports (got ' || tests.writes_now('w_owner', true) || ')');

  -- 5. officer_approvals.created_at is the time of the insert for every API
  --    role, whatever the row says.
  insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash)
  values (w, 'officer_approval', upload, 'officer_approval.returned.unreadable', 'system:platform', 'Officer approval document returned', tests.hash('w-return'));
  perform tests.become('service_role');
  insert into public.officer_approvals (org_id, user_id, kind, moet_approval_reference, created_at)
  values (w, tests.id('w_officer'), 'officer', 'DEMO-BACKDATED', now() - interval '30 days')
  returning created_at into stamped;
  perform tests.logout();
  perform tests.ok(stamped > now() - interval '1 minute', 'an upload the service role backdates is stamped at the insert');

  -- 6. One report per trigger key; the key is fixed once written.
  perform tests.login('w_officer', 'aal2');
  insert into public.reports (org_id, type, party_id, payload, created_by, trigger_key)
  values (w, 'PNMR', tests.id('w.buyer'), '{}', tests.id('w_officer'), 'DEMO-KEY-1');
  perform tests.throws(
    format('insert into public.reports (org_id, type, party_id, payload, created_by, trigger_key) values (%L, ''PNMR'', %L, ''{}'', %L, ''DEMO-KEY-1'')', w, tests.id('w.buyer'), tests.id('w_officer')),
    'a second draft for the same trigger is refused', '23505');
  perform tests.lives(
    format('insert into public.reports (org_id, type, party_id, payload, created_by, trigger_key) values (%L, ''PNMR'', %L, ''{}'', %L, ''DEMO-KEY-2'')', w, tests.id('w.buyer'), tests.id('w_officer')),
    'a draft for another trigger is written');
  perform tests.lives(
    format('insert into public.reports (org_id, type, party_id, payload, created_by) values (%L, ''PNMR'', %L, ''{}'', %L)', w, tests.id('w.buyer'), tests.id('w_officer')),
    'drafts with no key are not limited');
  perform tests.throws(format('update public.reports set trigger_key = ''DEMO-KEY-3'' where org_id = %L and trigger_key = ''DEMO-KEY-1''', w),
    'a person cannot change the key', '42501');
  perform tests.become('service_role');
  perform tests.throws(format('update public.reports set trigger_key = ''DEMO-KEY-3'' where org_id = %L and trigger_key = ''DEMO-KEY-1''', w),
    'nor the service role', 'IL003');
  perform tests.logout();

  -- The helpers that take any person are not open to the API.
  perform tests.login('w_officer', 'aal2');
  perform tests.throws(format('select app.require_decider(%L, %L, ''x'')', w, tests.id('w_officer')), 'a signed-in person cannot call the decider check', '42501');
  perform tests.throws(format('select app.lock_deciders(%L)', w), 'nor take an organisation''s lock', '42501');
  perform tests.throws(format('select app.owns_brokerage(%L, %L)', w, tests.id('w_owner')), 'nor ask who owns a brokerage', '42501');
  perform tests.logout();
end
$$;

rollback;
