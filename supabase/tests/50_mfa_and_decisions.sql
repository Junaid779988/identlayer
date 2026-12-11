-- Multi-factor sign-in for privileged roles, and "a named officer decides".

-- Without aal2, a privileged role passes no policy. tests.login(user, null)
-- stands for a token with no aal claim at all.
do $$
declare
  person text;
  aal text;
  t text;
begin
  foreach person in array array['a_owner', 'a_admin', 'a_officer', 'a_deputy', 'm_officer1', 'p_admin'] loop
    foreach aal in array array['aal1', 'none'] loop
      perform tests.login(person, nullif(aal, 'none'));
      foreach t in array array[
        'organisations', 'parties', 'deals', 'payments', 'verifications', 'screenings', 'decisions',
        'reports', 'report_filings', 'events', 'files', 'access_log', 'legal_holds', 'emergency_access'
      ] loop
        perform tests.ok(tests.rows(format('select 1 from public.%I', t)) = 0,
          format('%s with %s reads nothing from %s', person, aal, t));
      end loop;
      perform tests.ok(tests.rows(format('select 1 from public.event_timeline(%L)', tests.id('a'))) = 0,
        format('%s with %s reads no timeline', person, aal));
      perform tests.ok(tests.rows('select 1 from public.memberships') = 1,
        format('%s with %s still sees their own membership, and only that', person, aal));
      perform tests.logout();
    end loop;
  end loop;

  perform tests.login('a_officer', 'aal1');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Fine'', %L)',
           tests.id('a'), tests.id('a.buyer2'), tests.id('a_officer')),
    'an officer without a second factor cannot record a decision', '42501');
  perform tests.throws(
    format('insert into public.reports (org_id, type, created_by) values (%L, ''STR'', %L)', tests.id('a'), tests.id('a_officer')),
    'an officer without a second factor cannot draft a report', '42501');
  perform tests.ok(tests.affected('update public.reports set payload = ''{}''') = 0,
    'an officer without a second factor updates no report');
  perform tests.logout();

  perform tests.login('a_owner', 'aal1');
  perform tests.throws(
    format('insert into public.memberships (org_id, user_id, role) values (%L, %L, ''officer'')', tests.id('a'), tests.id('nobody')),
    'an owner without a second factor cannot add a member', '42501');
  perform tests.logout();

  -- A claim other than aal2 does not pass either.
  perform tests.login('a_officer', 'aal3');
  perform tests.ok(tests.rows('select 1 from public.reports') = 0, 'only aal2 counts as a second factor');
  perform tests.logout();

  -- With aal2 the same people read their organisation.
  perform tests.login('a_officer', 'aal2');
  perform tests.ok(tests.rows('select 1 from public.reports') >= 2, 'an officer with aal2 reads reports');
  perform tests.ok(tests.rows('select 1 from public.parties') >= 4, 'an officer with aal2 reads parties');
  perform tests.logout();

  -- Agents and viewers are not required to use a second factor.
  perform tests.login('a_agent1', 'aal1');
  perform tests.ok(tests.rows('select 1 from public.deals') >= 1, 'an agent works at aal1');
  perform tests.logout();

  -- A privileged role cannot be stored without the requirement.
  perform tests.become('service_role');
  perform tests.throws(
    format('insert into public.memberships (org_id, user_id, role, mfa_required) values (%L, %L, ''officer'', false)', tests.id('a'), tests.id('nobody')),
    'an officer membership cannot waive the second factor', '23514');
  perform tests.throws(
    format('update public.memberships set mfa_required = false where id = %L', tests.id('a_owner.m')),
    'an owner membership cannot waive the second factor', '23514');
  perform tests.logout();
end
$$;

-- Who may record a decision through the API.
do $$
declare
  org uuid := tests.id('a');
  person text;
  stmt text;
begin
  foreach person in array array['a_owner', 'a_admin', 'a_agent1', 'a_agent2', 'a_viewer', 'd_owner', 'b_officer', 'm_owner', 'm_officer3', 'p_admin', 'nobody'] loop
    perform tests.login(person);
    perform tests.throws(
      format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Fine'', %L)',
             org, tests.id('a.buyer2'), tests.id(person)),
      person || ' cannot record a decision for organisation a', '42501,IL002');
    perform tests.throws(
      format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Fine'', %L)',
             org, tests.id('a.buyer2'), tests.id('a_officer')),
      person || ' cannot record a decision in the officer''s name', '42501');
    perform tests.throws(
      format('insert into public.match_decisions (org_id, party_id, list_entry_reference, decision, reason, decided_by) values (%L, %L, ''DEMO-ENTRY-1'', ''confirmed'', ''Same person'', %L)',
             org, tests.id('a.buyer1'), tests.id(person)),
      person || ' cannot record a match decision for organisation a', '42501,IL002');
    perform tests.logout();
  end loop;

  perform tests.login('a_officer');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Fine'', %L)',
           org, tests.id('a.buyer2'), tests.id('a_deputy')),
    'an officer cannot record a decision in the deputy''s name', '42501');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', '' '', %L)',
           org, tests.id('a.buyer2'), tests.id('a_officer')),
    'a decision needs a reason', '23514');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Fine'', %L)',
           org, tests.id('b.buyer2'), tests.id('a_officer')),
    'a decision cannot be about another organisation''s party', 'IL004');
  perform tests.lives(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''decline'', ''Could not verify funds'', %L)',
           org, tests.id('a.buyer2'), tests.id('a_officer')),
    'the officer records a decision');
  perform tests.ok((select status = 'declined' from public.parties where id = tests.id('a.buyer2')),
    'the party status follows the decision');
  perform tests.lives(
    format('insert into public.match_decisions (org_id, party_id, list_entry_reference, decision, reason, decided_by) values (%L, %L, ''DEMO-ENTRY-1'', ''partial'', ''Needs a second look'', %L)',
           org, tests.id('a.buyer1'), tests.id('a_officer')),
    'the officer records a match decision');
  perform tests.logout();

  perform tests.login('a_deputy');
  perform tests.lives(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Funds verified on review'', %L)',
           org, tests.id('a.buyer2'), tests.id('a_deputy')),
    'the deputy officer records a later decision');
  perform tests.ok((select status = 'approved' from public.parties where id = tests.id('a.buyer2')),
    'the latest decision sets the status');
  perform tests.logout();
end
$$;

-- The trigger, which does not depend on the session: it binds the service
-- role, the table owner and a superuser.
do $$
declare
  org uuid := tests.id('a');
  who text;
  person text;
begin
  foreach who in array array['service_role', 'postgres', 'superuser'] loop
    if who <> 'superuser' then
      perform tests.become(who);
    end if;

    foreach person in array array['a_owner', 'a_admin', 'a_agent1', 'a_viewer', 'b_officer', 'd_owner', 'm_owner', 'm_officer2', 'm_officer3', 'p_admin', 'nobody'] loop
      perform tests.throws(
        format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''deal'', %L, ''proceed'', ''Fine'', %L)',
               org, tests.id('a.deal2'), tests.id(person)),
        format('%s cannot store a decision naming %s, who is not an officer of a', who, person), 'IL002');
      perform tests.throws(
        format('insert into public.match_decisions (org_id, party_id, list_entry_reference, decision, reason, decided_by) values (%L, %L, ''DEMO-ENTRY-1'', ''confirmed'', ''Same person'', %L)',
               org, tests.id('a.buyer1'), tests.id(person)),
        format('%s cannot store a match decision naming %s', who, person), 'IL002');
    end loop;

    -- No decision, no approval: for anyone.
    perform tests.throws(format('update public.deals set status = ''approved'' where id = %L', tests.id('a.deal2')),
      who || ' cannot approve a deal that has no decision', 'IL003');
    perform tests.throws(format('update public.deals set status = ''declined'' where id = %L', tests.id('a.deal2')),
      who || ' cannot decline a deal that has no decision', 'IL003');
    perform tests.throws(
      format('insert into public.parties (org_id, kind, display_name, status) values (%L, ''individual'', ''Demo Person'', ''approved'')', org),
      who || ' cannot create a party that is already approved', 'IL003');
    perform tests.throws(format('update public.parties set status = ''exited'' where id = %L', tests.id('a.buyer1')),
      who || ' cannot set a status the latest decision does not support', 'IL003');
    perform tests.throws(format('update public.parties set risk_rating = ''low'' where id = %L', tests.id('a.buyer2')),
      who || ' cannot set a risk rating that no assessment gave', 'IL003');

    perform tests.logout();
  end loop;

  -- The people the trigger accepts. The desk names m_officer1 as a's officer,
  -- but a decides through the approval the platform accepted, which names
  -- a_officer: until an accepted approval names m_officer1, the trigger
  -- refuses them (20261211110000_deciders_follow_approval.sql).
  perform tests.become('service_role');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''deal'', %L, ''proceed'', ''Checks complete'', %L)',
           org, tests.id('a.deal2'), tests.id('m_officer1')),
    'a decision naming the desk officer named for a, whom no accepted approval names, is refused', 'IL002');
  perform tests.approve_officer('a', 'm_officer1');
  perform tests.lives(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''deal'', %L, ''proceed'', ''Checks complete'', %L)',
           org, tests.id('a.deal2'), tests.id('m_officer1')),
    'a decision naming the managed officer named for a is accepted');
  perform tests.ok((select status = 'approved' from public.deals where id = tests.id('a.deal2')), 'and the deal is approved by it');
  perform tests.lives(
    format('insert into public.risk_assessments (org_id, subject_type, subject_id, score, rating, engine_version, pack_version) values (%L, ''party'', %L, 20, ''low'', ''test'', ''test'')',
           org, tests.id('a.buyer2')),
    'a risk assessment is recorded');
  -- The assessment's rating is the officer's and is not copied to the party (store alignment, section 8).
  perform tests.ok((select risk_rating is null from public.parties where id = tests.id('a.buyer2')), 'the officer''s rating is not copied to the party');
  perform tests.lives(format('update public.parties set risk_rating = ''low'' where id = %L', tests.id('a.buyer2')),
    'the rating everyone may see is written to the party');
  perform tests.throws(format('update public.parties set risk_rating = ''medium'' where id = %L', tests.id('a.buyer2')),
    'and never one higher than the assessment', 'IL003');
  perform tests.approve_officer('a', 'a_officer');
  perform tests.logout();
end
$$;

-- Team management cannot be used to climb.
do $$
declare
  org uuid := tests.id('a');
begin
  perform tests.login('a_admin');
  -- An admin manages agents and viewers only, so their own row is not theirs
  -- to update: nothing changes, and nothing is raised.
  perform tests.ok(
    tests.affected(format('update public.memberships set role = ''owner'' where id = %L', tests.id('a_admin.m'))) = 0,
    'an admin cannot make themselves owner');
  perform tests.ok(
    tests.affected(format('update public.memberships set role = ''viewer'', mfa_required = false where id = %L', tests.id('a_owner.m'))) = 0,
    'an admin cannot demote the owner');
  perform tests.ok(
    tests.affected(format('delete from public.memberships where id = %L', tests.id('a_owner.m'))) = 0,
    'an admin cannot remove the owner');
  perform tests.throws(
    format('insert into public.memberships (org_id, user_id, role) values (%L, %L, ''owner'')', org, tests.id('nobody')),
    'an admin cannot add an owner', '42501');
  -- Team polish pass (open question 153): an agent joins by accepting an
  -- invitation, never by a membership row written through the Data API.
  perform tests.throws(
    format('insert into public.memberships (id, org_id, user_id, role, mfa_required) values (%L, %L, %L, ''agent'', false)', tests.id('nobody.m'), org, tests.id('nobody')),
    'an admin cannot add an agent directly', '42501');
  perform tests.throws(
    format('insert into public.memberships (org_id, user_id, role) values (%L, %L, ''agent'')', tests.id('b'), tests.id('a_admin')),
    'an admin cannot add themselves to another organisation', '42501');
  perform tests.logout();
  perform tests.login('a_owner');
  perform tests.lives(
    format('insert into public.memberships (id, org_id, user_id, role, mfa_required) values (%L, %L, %L, ''deputy_officer'', true)', tests.id('nobody.m'), org, tests.id('nobody')),
    'the owner names a deputy officer');
  perform tests.lives(
    format('delete from public.memberships where id = %L', tests.id('nobody.m')),
    'the owner removes them again');
  perform tests.logout();

  perform tests.login('a_officer');
  perform tests.throws(
    format('insert into public.memberships (org_id, user_id, role) values (%L, %L, ''officer'')', org, tests.id('nobody')),
    'an officer cannot add a member', '42501');
  perform tests.ok(
    (select count(*) from public.events where org_id = org and kind in ('membership.added', 'membership.removed') and subject_id = tests.id('nobody.m')) = 2,
    'adding and removing a member is written to the organisation''s events');
  perform tests.logout();
end
$$;
