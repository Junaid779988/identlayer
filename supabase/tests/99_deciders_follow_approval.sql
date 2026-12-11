-- The database follows the decider rule (dbrule pass, 11 December 2026;
-- supabase/migrations/20261211110000_deciders_follow_approval.sql). Core
-- decidersOf (packages/core/src/platform/deciders.ts) is the rule: nobody
-- decides unless the latest officer approval is accepted; then the person it
-- names (an officer of the brokerage, or a desk officer the desk names for
-- it) and every deputy officer of the brokerage.
--
-- One brokerage of its own, e (Demo Estates), so no other file's rows move:
--   e_old     officer, named by the first accepted approval, then replaced
--   e_new     officer, named by the second
--   e_deputy  deputy officer
--   e_agent   agent
--   e_owner   owner
--   m_desk    officer at the desk m, named by the desk as e's officer
--   m_deskdep deputy officer at the desk m
-- Each attack tries the Data API (the person's own session, row-level
-- security) and the trigger (the service role naming the person), on a
-- decision, a match decision, a filing, a hold and the business risk
-- sign-off. Rolled back at the end.

begin;

insert into auth.users (id, email)
select tests.id(u), u || '@demo.invalid'
from unnest(array['e_owner', 'e_old', 'e_new', 'e_deputy', 'e_agent', 'm_desk', 'm_deskdep']) as u;

insert into public.organisations (id, type, name, slug, jurisdiction_kind, licensing_authority, sector_pack_ids, plan) values
  (tests.id('e'), 'brokerage', 'Demo Estates', 'demo-estates', 'mainland', 'Demo authority', '{ae.real_estate}', 'demo');

insert into public.memberships (id, org_id, user_id, role, mfa_required) values
  (tests.id('e_owner.m'), tests.id('e'), tests.id('e_owner'), 'owner', true),
  (tests.id('e_old.m'), tests.id('e'), tests.id('e_old'), 'officer', true),
  (tests.id('e_new.m'), tests.id('e'), tests.id('e_new'), 'officer', true),
  (tests.id('e_deputy.m'), tests.id('e'), tests.id('e_deputy'), 'deputy_officer', true),
  (tests.id('e_agent.m'), tests.id('e'), tests.id('e_agent'), 'agent', false),
  (tests.id('m_desk.m'), tests.id('m'), tests.id('m_desk'), 'officer', true),
  (tests.id('m_deskdep.m'), tests.id('m'), tests.id('m_deskdep'), 'deputy_officer', true);

insert into public.managed_assignments (id, managed_org_id, client_org_id, user_id, named_as_officer) values
  (tests.id('e.assignment.desk'), tests.id('m'), tests.id('e'), tests.id('m_desk'), true),
  (tests.id('e.assignment.deskdep'), tests.id('m'), tests.id('e'), tests.id('m_deskdep'), false);

insert into public.parties (id, org_id, kind, display_name, residence_country, created_by) values
  (tests.id('e.buyer'), tests.id('e'), 'individual', 'Demo Estates Buyer', 'AE', tests.id('e_agent'));
insert into public.deals (id, org_id, sector, type, emirate, tenure, price_aed, agent_user_id) values
  (tests.id('e.deal'), tests.id('e'), 'ae.real_estate', 'sale', 'Dubai', 'freehold', 900000, tests.id('e_agent'));
insert into public.screenings (id, org_id, party_id, list_id, list_version_hash, result, matches) values
  (tests.id('e.scr'), tests.id('e'), tests.id('e.buyer'), 'demo-list', tests.hash('list'), 'possible', '[{"entry":"DEMO-ENTRY-E"}]');

-- Every way a person decides, as themselves (p_as_self) or named by the
-- service role. 'ok' when every write went through, else the refusals seen.
create function tests.decides_now(p_person text, p_as_self boolean) returns text
language plpgsql
as $$
declare
  e uuid := tests.id('e');
  who uuid := tests.id(p_person);
  outcomes text[] := '{}';
  stmt text;
  report uuid := gen_random_uuid();
begin
  -- A report ready to file, written by the database's owner as the fixture writes one.
  perform tests.logout();
  insert into public.reports (id, org_id, type, party_id, payload, created_by) values (report, e, 'STR', tests.id('e.buyer'), '{}', tests.id('e_new'));
  update public.reports set status = 'ready' where id = report;
  if p_as_self then
    perform tests.login(p_person, 'aal2');
  else
    perform tests.become('service_role');
  end if;
  foreach stmt in array array[
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', e, tests.id('e.buyer'), who),
    format('insert into public.match_decisions (org_id, party_id, list_entry_reference, screening_id, decision, reason, decided_by) values (%L, %L, ''DEMO-ENTRY-E'', %L, ''false_positive'', ''Demo reason'', %L)', e, tests.id('e.buyer'), tests.id('e.scr'), who),
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-GOAML-E'', %L)', e, report, who)
  ] || case when p_as_self then array[
    format('update public.deals set status = ''on_hold'' where id = %L', tests.id('e.deal')),
    format('insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values (%L, ''programme'', ''business'', 0, ''high'', ''programme/1'', ''demo'')', e)
  ] else array[]::text[] end
  loop
    begin
      execute stmt;
      outcomes := outcomes || 'ok'::text;
    exception when others then
      outcomes := outcomes || sqlstate::text;
    end;
  end loop;
  perform tests.logout();
  if outcomes <@ array['ok'] then
    return 'ok';
  end if;
  return array_to_string(outcomes, ',');
end
$$;

-- Refused on every path: as themselves (42501 from the policy) and named by
-- the service role (IL002 from the trigger).
create function tests.refused(p_person text, p_label text) returns void
language plpgsql
as $$
declare
  self text := tests.decides_now(p_person, true);
  named text := tests.decides_now(p_person, false);
begin
  perform tests.ok(self <> 'ok' and not (string_to_array(self, ',') && array['ok']),
    format('%s cannot decide through their own session: %s (got %s)', p_person, p_label, self));
  perform tests.ok(named = 'IL002,IL002,IL002',
    format('%s cannot be named by the service role: %s (got %s)', p_person, p_label, named));
end
$$;

create function tests.allowed(p_person text, p_label text) returns void
language plpgsql
as $$
declare
  self text := tests.decides_now(p_person, true);
  named text := tests.decides_now(p_person, false);
begin
  perform tests.ok(self = 'ok', format('%s decides through their own session: %s (got %s)', p_person, p_label, self));
  perform tests.ok(named = 'ok', format('%s may be named by the service role: %s (got %s)', p_person, p_label, named));
end
$$;

do $$
declare
  e uuid := tests.id('e');
  upload uuid;
  larger boolean;
  at timestamptz;
begin
  -- 1. No approval at all: nobody, not the officer, not the deputy.
  perform tests.ok(app.approved_officer(e) is null, 'with no approval nobody is approved');
  perform tests.refused('e_new', 'no approval yet');
  perform tests.refused('e_deputy', 'a deputy never decides without an accepted approval');

  -- 2. The first accepted approval names e_old.
  perform tests.approve_officer('e', 'e_old');
  perform tests.allowed('e_old', 'the accepted approval names them');
  perform tests.allowed('e_deputy', 'every deputy decides beside the approved officer');
  perform tests.refused('e_new', 'an officer the approval does not name');
  perform tests.refused('e_owner', 'an owner');
  perform tests.refused('e_agent', 'an agent');
  perform tests.refused('m_desk', 'the desk names them, but no accepted approval does');

  -- 3. A newer accepted approval names e_new: e_old is a former officer,
  --    still a member with role officer.
  perform tests.approve_officer('e', 'e_new');
  perform tests.refused('e_old', 'a former officer, after a newer approval names someone else');
  perform tests.allowed('e_new', 'the newer approval names them');
  perform tests.allowed('e_deputy', 'the deputy still decides');

  -- 4. A newer upload waits for the platform's check (question 283).
  upload := tests.upload_officer('e', 'e_old');
  perform tests.refused('e_new', 'an officer while a newer upload waits');
  perform tests.refused('e_deputy', 'a deputy while a newer upload waits');
  perform tests.refused('e_old', 'the person the waiting upload names');

  -- 5. The platform returns it: still nobody, until an approval is accepted.
  insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash)
  values (e, 'officer_approval', upload, 'officer_approval.returned.unreadable', 'system:platform', 'Officer approval document returned', tests.hash('dbrule-return'));
  perform tests.refused('e_new', 'an officer while the latest upload is returned');
  perform tests.refused('e_deputy', 'a deputy while the latest upload is returned');

  -- 6. An accepted approval names the desk officer the desk names for e.
  perform tests.approve_officer('e', 'm_desk');
  perform tests.allowed('m_desk', 'the approved desk officer, named by the desk');
  perform tests.allowed('e_deputy', 'the deputy decides beside the desk officer');
  perform tests.refused('e_new', 'the brokerage''s own officer once the approval names the desk officer');
  perform tests.refused('m_deskdep', 'a desk deputy, assigned but not named');

  -- 7. The desk stops naming them: the approval alone is not enough.
  update public.managed_assignments set named_as_officer = false where id = tests.id('e.assignment.desk');
  perform tests.refused('m_desk', 'an approved desk officer the desk no longer names');
  perform tests.allowed('e_deputy', 'the deputy still decides');

  -- 8. An approval naming a desk deputy whom the desk names: a desk deputy
  --    never decides for a client (brief 5; decidersOf rule 4).
  update public.managed_assignments set named_as_officer = true where id = tests.id('e.assignment.deskdep');
  perform tests.approve_officer('e', 'm_deskdep');
  perform tests.refused('m_deskdep', 'a desk deputy, even named and approved');

  -- 9. An approval naming the agent: an agent never decides.
  perform tests.approve_officer('e', 'e_agent');
  perform tests.refused('e_agent', 'an agent the approval names');
  perform tests.allowed('e_deputy', 'the deputy still decides');

  -- 10. A second factor is still needed.
  perform tests.approve_officer('e', 'e_new');
  perform tests.login('e_new', 'aal1');
  perform tests.ok(not app.can_decide(e), 'the approved officer without a second factor cannot decide');
  perform tests.logout();
  perform tests.login('e_new', 'aal2');
  perform tests.ok(app.can_decide(e), 'the approved officer with a second factor can');
  perform tests.logout();

  -- 11. An upload and its acceptance written at the same time (one
  --     transaction, now()): the acceptance is the latest whichever id is
  --     larger (officerRowsInOrder in packages/core/src/platform/account.ts).
  foreach larger in array array[true, false] loop
    loop
      upload := gen_random_uuid();
      exit when (upload > app.officer_acceptance_id(upload)) = larger;
    end loop;
    at := clock_timestamp() + interval '1 hour';
    insert into public.officer_approvals (id, org_id, user_id, kind, moet_approval_reference, created_at)
    values (upload, e, tests.id('e_old'), 'officer', 'DEMO-TIE', at);
    perform tests.ok(app.approved_officer(e) is null, format('the tied upload waits (upload id larger: %s)', larger));
    insert into public.officer_approvals (id, org_id, user_id, kind, moet_approval_reference, approved_at, created_at)
    values (app.officer_acceptance_id(upload), e, tests.id(case when larger then 'e_old' else 'e_new' end), 'officer', 'DEMO-TIE', at, at);
    perform tests.ok(app.approved_officer(e) = tests.id(case when larger then 'e_old' else 'e_new' end),
      format('its acceptance at the same time is the latest (upload id larger: %s)', larger));
  end loop;

  -- 12. The app reads created_at to the millisecond (selectExpression in
  --     packages/db/src/tables.ts): an acceptance stamped a few microseconds
  --     before its upload, in the same millisecond, is still read after it
  --     (critic of the dbrule pass; packages/db/src/deciders-parity.test.ts).
  upload := gen_random_uuid();
  at := date_trunc('milliseconds', clock_timestamp()) + interval '2 hours';
  insert into public.officer_approvals (id, org_id, user_id, kind, moet_approval_reference, created_at)
  values (upload, e, tests.id('e_old'), 'officer', 'DEMO-TIE-MS', at + interval '600 microseconds');
  insert into public.officer_approvals (id, org_id, user_id, kind, moet_approval_reference, approved_at, created_at)
  values (app.officer_acceptance_id(upload), e, tests.id('e_old'), 'officer', 'DEMO-TIE-MS', at, at + interval '200 microseconds');
  perform tests.ok(app.approved_officer(e) = tests.id('e_old'),
    'an acceptance a few microseconds before its upload in the same millisecond is the latest, as the app reads it');
  perform tests.allowed('e_old', 'named by an acceptance stamped in the same millisecond as its upload');

  -- The helpers that take any person are not open to the API.
  perform tests.login('e_new', 'aal2');
  perform tests.throws(format('select app.decides_for(%L, %L)', e, tests.id('e_new')), 'a signed-in person cannot ask who decides elsewhere', '42501');
  perform tests.throws(format('select app.approved_officer(%L)', e), 'nor whom the approval names', '42501');
  perform tests.logout();
end
$$;

rollback;
