-- Security review, part 2: can someone give themselves more than they have?
--
-- "Before the fix" notes say what happened against the first four
-- migrations. The fixes are in migrations/20261208100400_hardening.sql.

-- ---------------------------------------------------------------------------
-- Attack 1: write your own membership.
-- Before the fix: SUCCEEDED for an admin, who could change their own role to
-- officer (or add a second account as officer) and then read every report.
-- Everyone else was already refused.
-- ---------------------------------------------------------------------------

do $$
declare
  person text;
  role_ text;
  a uuid := tests.id('a');
  before jsonb;
begin
  select jsonb_agg(to_jsonb(m) order by m.id) into before from public.memberships m;

  foreach person in array array['a_agent1', 'a_viewer', 'a_officer', 'a_deputy', 'd_owner', 'd_member', 'm_owner', 'm_officer1', 'p_admin', 'nobody'] loop
    perform tests.login(person);
    foreach role_ in array array['owner', 'admin', 'officer', 'deputy_officer', 'agent', 'viewer'] loop
      perform tests.throws(
        format('insert into public.memberships (org_id, user_id, role) values (%L, %L, %L)', tests.id('b'), tests.id(person), role_),
        format('%s cannot join b as %s', person, role_), '42501');
      perform tests.throws(
        format('insert into public.memberships (org_id, user_id, role) values (%L, %L, %L)', a, tests.id('nobody'), role_),
        format('%s cannot add someone to a as %s', person, role_), '42501,23505');
      perform tests.ok(
        tests.affected(format('update public.memberships set role = %L where org_id = %L', role_, a)) = 0,
        format('%s cannot change any role in a to %s', person, role_));
    end loop;
    perform tests.ok(
      tests.affected(format('delete from public.memberships where org_id = %L', a)) = 0,
      person || ' cannot remove anyone from a');
    perform tests.throws(
      format('update public.memberships set org_id = %L where user_id = %L', a, tests.id(person)),
      person || ' cannot move their membership into a', '42501');
    perform tests.throws(
      format('update public.memberships set user_id = %L where org_id = %L', tests.id(person), a),
      person || ' cannot take over someone else''s membership', '42501');
    perform tests.logout();
  end loop;

  -- The admin of a: agents and viewers only.
  perform tests.login('a_admin');
  foreach role_ in array array['owner', 'admin', 'officer', 'deputy_officer'] loop
    perform tests.ok(
      tests.affected(format('update public.memberships set role = %L where id = %L', role_, tests.id('a_admin.m'))) = 0,
      format('an admin cannot make themselves %s', role_));
    perform tests.throws(
      format('insert into public.memberships (org_id, user_id, role) values (%L, %L, %L)', a, tests.id('nobody'), role_),
      format('an admin cannot add a second account as %s', role_), '42501');
    perform tests.throws(
      format('update public.memberships set role = %L where id = %L', role_, tests.id('a_agent2.m')),
      format('an admin cannot promote an agent to %s', role_), '42501');
  end loop;
  perform tests.ok(
    tests.affected(format('update public.memberships set role = ''viewer'', mfa_required = false where org_id = %L and role in (''owner'', ''admin'', ''officer'', ''deputy_officer'')', a)) = 0,
    'an admin cannot demote the owner, an officer or another admin');
  perform tests.ok(
    tests.affected(format('delete from public.memberships where org_id = %L and role in (''owner'', ''admin'', ''officer'', ''deputy_officer'')', a)) = 0,
    'an admin cannot remove the owner, an officer or another admin');
  -- Changed by the team polish pass (20261210281000_team_invitations_polish.sql,
  -- open question 153): an admin used to add a viewer or agent straight
  -- through the Data API, which skipped the invitation and the seat count.
  -- Members now join only by accepting an invitation, written by the server.
  foreach role_ in array array['agent', 'viewer'] loop
    perform tests.throws(
      format('insert into public.memberships (org_id, user_id, role, mfa_required) values (%L, %L, %L, false)', a, tests.id('nobody'), role_),
      format('an admin cannot add a %s straight through the Data API (invitations only)', role_), '42501');
  end loop;
  perform tests.ok(
    tests.outcome(format('update public.memberships set role = ''viewer'' where id = %L', tests.id('a_agent2.m'))) = 'ok',
    'an admin still moves an agent to viewer');
  perform tests.ok(tests.rows('select 1 from public.reports') = 0, 'and the admin still reads no reports');
  perform tests.logout();

  -- The owner appoints officers (onboarding names the officer this way), and
  -- adds nobody else directly: admins, agents and viewers join by invitation
  -- (team polish pass, open question 153).
  perform tests.login('a_owner');
  foreach role_ in array array['owner', 'admin', 'agent', 'viewer'] loop
    perform tests.throws(
      format('insert into public.memberships (org_id, user_id, role, mfa_required) values (%L, %L, %L, true)', a, tests.id('nobody'), role_),
      format('the owner cannot add a %s straight through the Data API (invitations only)', role_), '42501');
  end loop;
  perform tests.ok(
    tests.outcome(format('insert into public.memberships (org_id, user_id, role) values (%L, %L, ''deputy_officer'')', a, tests.id('nobody'))) = 'ok',
    'the owner appoints a deputy officer');
  perform tests.throws(
    format('insert into public.memberships (org_id, user_id, role, mfa_required) values (%L, %L, ''officer'', false)', a, tests.id('nobody')),
    'not even the owner appoints an officer without multi-factor sign-in', '23514');
  perform tests.throws(
    format('insert into public.memberships (org_id, user_id, role) values (%L, %L, ''officer'')', tests.id('b'), tests.id('a_owner')),
    'the owner of a cannot appoint themselves in b', '42501');
  perform tests.logout();

  perform tests.ok(before = (select jsonb_agg(to_jsonb(m) order by m.id) from public.memberships m),
    'after all of that, memberships are exactly as they were');
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 2: use an organisation you do control. A developer owner makes a
-- colleague "officer" of the developer organisation; nobody can create an
-- organisation or change what kind theirs is.
-- Before the fix: failed.
-- ---------------------------------------------------------------------------

do $$
declare
  person text;
begin
  foreach person in array array['a_agent1', 'a_owner', 'a_officer', 'd_owner', 'm_owner', 'p_admin', 'nobody'] loop
    perform tests.login(person);
    perform tests.throws(
      'insert into public.organisations (type, name, slug) values (''brokerage'', ''Demo Shell'', ''demo-shell'')',
      person || ' cannot create an organisation', '42501');
    perform tests.throws('update public.organisations set type = ''platform''', person || ' cannot change an organisation''s type', '42501');
    perform tests.throws('update public.organisations set plan = ''demo''', person || ' cannot change a plan', '42501');
    perform tests.throws('update public.organisations set id = gen_random_uuid()', person || ' cannot change an organisation''s id', '42501');
    perform tests.throws('delete from public.organisations', person || ' cannot delete an organisation', '42501');
    perform tests.logout();
  end loop;

  -- An officer role outside a brokerage opens nothing.
  begin
    perform tests.login('d_owner');
    update public.memberships set role = 'officer', mfa_required = true where id = tests.id('d_member.m');
    insert into public.memberships (org_id, user_id, role) values (tests.id('d'), tests.id('nobody'), 'deputy_officer');
    perform tests.logout();
    foreach person in array array['d_member', 'nobody'] loop
      perform tests.login(person);
      perform tests.ok(
        tests.rows('select 1 from public.reports') = 0 and tests.rows('select 1 from public.parties') = 0
        and tests.rows('select 1 from public.decisions') = 0 and tests.rows('select 1 from public.events') = 0,
        person || ', made an officer of a developer organisation, reads no reports, parties, decisions or events');
      perform tests.ok(not app.can_read_reports(tests.id('d')) and not app.can_decide(tests.id('d')) and not app.can_read_reports(tests.id('a')),
        person || ' is not an officer as far as the helpers are concerned');
      perform tests.throws(
        format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)',
               tests.id('a'), tests.id('a.buyer2'), tests.id(person)),
        person || ' cannot decide for a brokerage', '42501');
      perform tests.throws(
        format('insert into public.reports (org_id, type, created_by) values (%L, ''STR'', %L)', tests.id('d'), tests.id(person)),
        person || ' cannot draft a report even in the developer organisation', '42501');
      perform tests.logout();
    end loop;
    raise exception 'undo' using errcode = 'TUNDO';
  exception when sqlstate 'TUNDO' then
    perform tests.logout();
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 3: move a row you can update into another organisation, or insert
-- with another organisation's id.
-- Before the fix: failed.
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
  a uuid := tests.id('a');
  b uuid := tests.id('b');
  me uuid := tests.id('a_agent1');
begin
  perform tests.login('a_agent1', 'aal1');
  for t in select table_name::text from information_schema.columns where table_schema = 'public' and column_name = 'org_id' loop
    perform tests.throws(format('update public.%I set org_id = %L', t, b), format('an agent cannot move rows of %s to b', t), '42501');
  end loop;
  perform tests.throws(
    format('insert into public.parties (org_id, kind, display_name, created_by) values (%L, ''individual'', ''Demo Planted'', %L)', b, me),
    'an agent of a cannot insert a party into b', '42501');
  perform tests.throws(
    format('insert into public.deals (org_id, sector, type, agent_user_id) values (%L, ''ae.real_estate'', ''sale'', %L)', b, me),
    'an agent of a cannot insert a deal into b', '42501');
  perform tests.throws(
    format('insert into public.deals (org_id, sector, type, agent_user_id) values (%L, ''ae.real_estate'', ''sale'', %L)', b, tests.id('b_agent1')),
    'an agent of a cannot insert a deal into b in the name of b''s agent', '42501');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.note'', %L, ''Note added'', %L)',
           b, tests.id('b.deal1'), me, tests.hash('q')),
    'an agent of a cannot write into b''s event chain', '42501');
  perform tests.throws(
    format('insert into public.deal_parties (org_id, deal_id, party_id, side) values (%L, %L, %L, ''seller'')', a, tests.id('a.deal1'), tests.id('b.buyer1')),
    'an agent cannot attach b''s party to their own deal', '42501,23503');
  perform tests.throws(
    format('insert into public.payments (org_id, deal_id, method, amount_aed) values (%L, %L, ''cash'', 10)', b, tests.id('b.deal1')),
    'an agent of a cannot record a payment in b', '42501');
  perform tests.throws(
    format('insert into public.links (org_id, party_id, purpose, token_hash, expires_at, created_by) values (%L, %L, ''onboarding'', %L, now() + interval ''1 day'', %L)',
           b, tests.id('b.buyer1'), tests.hash('atk.token'), me),
    'an agent of a cannot mint a link for b''s party', '42501');
  perform tests.throws(
    format('insert into public.links (org_id, party_id, purpose, token_hash, expires_at, created_by) values (%L, %L, ''onboarding'', %L, now() + interval ''1 day'', %L)',
           a, tests.id('b.buyer1'), tests.hash('atk.token'), me),
    'nor one that claims b''s party for a', '42501,23503');
  perform tests.ok(
    tests.affected(format('update public.deals set agent_user_id = %L where id = %L', tests.id('a_agent1'), tests.id('a.deal2'))) = 0,
    'an agent cannot take over a colleague''s deal');
  perform tests.throws(
    format('update public.deals set agent_user_id = %L where id = %L', tests.id('a_agent2'), tests.id('a.deal1')),
    'or hand their own deal to a colleague', '42501');
  perform tests.ok(
    tests.affected(format('update public.deals set price_aed = 1 where id = %L', tests.id('a.deal2'))) = 0,
    'an agent cannot edit a colleague''s deal');
  perform tests.logout();

  perform tests.become('service_role');
  for t in select table_name::text from information_schema.columns where table_schema = 'public' and column_name = 'org_id' loop
    perform tests.throws(
      format('update public.%I set org_id = %L where org_id = %L', t, b, a),
      format('the service role cannot move rows of %s to b', t), 'IL001,IL003,IL004,23503,23505');
  end loop;
  perform tests.logout();
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 4: forge the officer on a decision, and use the insert as a
-- question: "is this person an officer of that organisation?", "is this
-- person a platform admin?", "does this deal exist over there?", "what did
-- they decide about this party?".
-- Before the fix: the forgery failed, but the questions were ANSWERED. The
-- guards ran before the policy, so a refused caller got IL002, IL003 or
-- IL004 for one answer and 42501 for the other.
-- ---------------------------------------------------------------------------

do $$
declare
  person text;
  a uuid := tests.id('a');
  b uuid := tests.id('b');
  rls text := '42501: new row violates row-level security policy for table "%s"';
  probe text;
  who uuid;
begin
  foreach person in array array['a_agent1', 'a_viewer', 'a_admin', 'a_owner', 'd_owner', 'p_admin', 'nobody'] loop
    perform tests.login(person);

    -- Is this person an officer of a? Of b?
    foreach who in array array[tests.id('a_officer'), tests.id('a_deputy'), tests.id('m_officer1'), tests.id('b_officer'), tests.id('a_agent1'), tests.id(person), tests.id('atk.no_such_user')] loop
      perform tests.ok(
        tests.outcome(format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', a, tests.id('a.buyer2'), who))
          = format(rls, 'decisions'),
        format('%s cannot record a decision in a naming %s, and learns nothing from the refusal', person, who));
      perform tests.ok(
        tests.outcome(format('insert into public.match_decisions (org_id, party_id, list_entry_reference, decision, reason, decided_by) values (%L, %L, ''DEMO-ENTRY-9'', ''false_positive'', ''Demo reason'', %L)', b, tests.id('b.buyer1'), who))
          = format(rls, 'match_decisions'),
        format('%s cannot record a match decision in b naming %s, and learns nothing', person, who));
      -- Is this person a platform admin?
      if not (person = 'p_admin' and who = tests.id('p_admin')) then
        perform tests.ok(
          tests.outcome(format('insert into public.emergency_access (org_id, platform_user_id, reason, expires_at) values (%L, %L, ''Demo support request'', now() + interval ''1 hour'')', a, who))
            = format(rls, 'emergency_access'),
          format('%s cannot grant emergency access to %s, and learns nothing', person, who));
      end if;
      -- Is this person a member of b?
      perform tests.ok(
        tests.outcome(format('insert into public.deals (org_id, sector, type, agent_user_id) values (%L, ''ae.real_estate'', ''sale'', %L)', b, who))
          = format(rls, 'deals'),
        format('%s cannot open a deal in b for %s, and learns nothing', person, who));
    end loop;

    -- Does this deal or party exist in b? What was decided about it?
    foreach who in array array[tests.id('b.buyer1'), tests.id('b.buyer2'), tests.id('b.deal1'), tests.id('atk.no_such_subject')] loop
      foreach probe in array array['draft', 'approved', 'declined', 'exited'] loop
        perform tests.ok(
          tests.outcome(format('insert into public.parties (id, org_id, kind, display_name, status, created_by) values (%L, %L, ''individual'', ''Demo Probe'', %L, %L)', who, b, probe, tests.id(person)))
            = format(rls, 'parties'),
          format('%s cannot learn whether %s is %s in b', person, who, probe));
      end loop;
      perform tests.ok(
        tests.outcome(format('insert into public.risk_assessments (org_id, subject_type, subject_id, score, rating, engine_version, pack_version) values (%L, ''party'', %L, 1, ''low'', ''x'', ''x'')', b, who))
          = format(rls, 'risk_assessments'),
        format('%s cannot learn whether party %s exists in b', person, who));
      perform tests.ok(
        tests.outcome(format('insert into public.retention_events (org_id, subject_type, subject_id, kind, occurred_on, recorded_by) values (%L, ''deal'', %L, ''final_judgment'', current_date, %L)', b, who, tests.id(person)))
          = format(rls, 'retention_events'),
        format('%s cannot learn whether deal %s exists in b', person, who));
      perform tests.ok(
        tests.outcome(format('insert into public.enhanced_checks (org_id, subject_type, subject_id, measure, finding, recorded_by) values (%L, ''party'', %L, ''Demo'', ''Demo'', %L)', b, who, tests.id(person)))
          = format(rls, 'enhanced_checks'),
        format('%s cannot learn it through enhanced checks either (%s)', person, who));
    end loop;

    -- Does this file exist in b, and is it a buyer file?
    foreach who in array array[tests.id('b.file1'), tests.id('b.file2'), tests.id('b.file3'), tests.id('atk.no_such_file')] loop
      perform tests.ok(
        tests.outcome(format('insert into public.shares (org_id, file_id, to_org_id, consent_event_id, shared_by) values (%L, %L, %L, %L, %L)',
                             b, who, tests.id('d'), tests.id('b.ev.consent1'), tests.id(person)))
          = format(rls, 'shares'),
        format('%s cannot learn whether file %s exists in b', person, who));
    end loop;
    perform tests.logout();
  end loop;

  -- The real officer still gets the specific errors, because the policy lets
  -- the row through to the guard.
  perform tests.login('a_officer');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', a, tests.id('a.buyer2'), tests.id('a_deputy')),
    'an officer cannot record a decision in the deputy''s name', '42501');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', a, tests.id('b.buyer2'), tests.id('a_officer')),
    'an officer of a cannot decide on a party of b by calling it a''s', 'IL004');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', b, tests.id('b.buyer2'), tests.id('a_officer')),
    'an officer of a cannot decide in b', '42501');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', E''\n \t'', %L)', a, tests.id('a.buyer2'), tests.id('a_officer')),
    'a decision needs a reason that is more than white space', '23514');
  perform tests.logout();

  -- The owner reads everything and decides nothing.
  perform tests.login('a_owner');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', a, tests.id('a.buyer2'), tests.id('a_owner')),
    'the owner cannot decide', '42501');
  perform tests.logout();

  -- The guards still bind the service role.
  perform tests.become('service_role');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', a, tests.id('a.buyer2'), tests.id('a_owner')),
    'the service role cannot record a decision for someone who is not an officer', 'IL002');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', a, tests.id('a.buyer2'), tests.id('b_officer')),
    'nor for the officer of another organisation', 'IL002');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', a, tests.id('a.buyer2'), tests.id('m_officer3')),
    'nor for a managed officer who is assigned but not named', 'IL002');
  perform tests.throws(
    format('insert into public.match_decisions (org_id, party_id, list_entry_reference, decision, reason, decided_by) values (%L, %L, ''DEMO-ENTRY-9'', ''confirmed'', ''Demo reason'', %L)', a, tests.id('a.buyer1'), tests.id('a_agent1')),
    'nor a match decision for an agent', 'IL002');
  perform tests.throws(
    format('insert into public.deals (org_id, sector, type, agent_user_id) values (%L, ''ae.real_estate'', ''sale'', %L)', a, tests.id('b_agent1')),
    'nor a deal whose agent belongs to another organisation', 'IL004');
  perform tests.throws(
    format('insert into public.parties (org_id, kind, display_name, status) values (%L, ''individual'', ''Demo Shortcut'', ''approved'')', a),
    'nor a party that starts out approved', 'IL003');
  perform tests.throws(
    format('insert into public.shares (org_id, file_id, to_org_id, consent_event_id, shared_by) values (%L, %L, %L, %L, %L)',
           a, tests.id('a.file3'), tests.id('d'), tests.id('a.ev.consent1'), tests.id('a_officer')),
    'nor share an inspection pack', 'IL003');
  perform tests.logout();
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 5: a managed officer reaching a client they are not assigned to,
-- or deciding where they are assigned but not named.
-- Before the fix: failed.
-- ---------------------------------------------------------------------------

do $$
declare
  a uuid := tests.id('a');
  b uuid := tests.id('b');
  t text;
  n bigint;
begin
  -- m_officer1: named for a, nothing to do with b.
  perform tests.login('m_officer1');
  for t in select table_name::text from information_schema.columns where table_schema = 'public' and column_name = 'org_id' and table_name <> 'memberships' loop
    execute format('select count(*) from public.%I where org_id = %L', t, b) into n;
    perform tests.ok(n = 0, format('a managed officer assigned to a reads nothing of b in %s', t));
  end loop;
  perform tests.ok(tests.rows(format('select 1 from public.event_timeline(%L)', b)) = 0, 'and nothing in b''s timeline');
  perform tests.throws(format('select public.verify_event_chain(%L)', b), 'and cannot verify b''s chain', '42501');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', b, tests.id('b.buyer2'), tests.id('m_officer1')),
    'a managed officer cannot decide for a client they are not assigned to', '42501');
  perform tests.throws(
    format('insert into public.reports (org_id, type, created_by) values (%L, ''STR'', %L)', b, tests.id('m_officer1')),
    'or draft a report there', '42501');
  perform tests.ok(tests.affected(format('update public.reports set payload = ''{}'' where org_id = %L', b)) = 0, 'or edit a report there');
  perform tests.throws(
    format('insert into public.managed_assignments (managed_org_id, client_org_id, user_id, named_as_officer) values (%L, %L, %L, true)', tests.id('m'), b, tests.id('m_officer1')),
    'or assign themselves', '42501');
  perform tests.throws('update public.managed_assignments set named_as_officer = true', 'or name themselves', '42501');
  perform tests.logout();

  -- m_officer3: assigned to a for this block, not named.
  begin
  perform tests.become('service_role');
  insert into public.managed_assignments (managed_org_id, client_org_id, user_id, named_as_officer)
  values (tests.id('m'), a, tests.id('m_officer3'), false);
  perform tests.logout();
  perform tests.login('m_officer3');
  perform tests.ok(tests.rows(format('select 1 from public.reports where org_id = %L', a)) > 0, 'an assigned managed officer reads the client''s reports');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', a, tests.id('a.buyer2'), tests.id('m_officer3')),
    'but cannot decide unless named as the officer', '42501');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', a, tests.id('a.buyer2'), tests.id('m_officer1')),
    'or decide in the named officer''s name', '42501');
  perform tests.throws('update public.managed_assignments set named_as_officer = true', 'or name themselves', '42501');
  perform tests.logout();
    raise exception 'undo' using errcode = 'TUNDO';
  exception when sqlstate 'TUNDO' then
    perform tests.logout();
  end;

  -- The managed service's owner is not an officer of anyone.
  perform tests.login('m_owner');
  perform tests.ok(tests.rows('select 1 from public.reports') = 0 and tests.rows('select 1 from public.parties') = 0,
    'the managed service''s owner reads no client data');
  perform tests.throws(
    format('insert into public.managed_assignments (managed_org_id, client_org_id, user_id) values (%L, %L, %L)', tests.id('m'), a, tests.id('m_owner')),
    'and cannot assign themselves to a client', '42501,23503');
  perform tests.logout();

  -- Losing the officer role in the managed service ends the access at once.
  begin
    perform tests.become('service_role');
    update public.memberships set role = 'agent', mfa_required = false where id = tests.id('m_officer1.m');
    perform tests.logout();
    perform tests.login('m_officer1');
    perform tests.ok(tests.rows('select 1 from public.reports') = 0 and tests.rows('select 1 from public.parties') = 0,
      'a managed officer who is no longer an officer reads nothing of the client');
    perform tests.logout();
    raise exception 'undo' using errcode = 'TUNDO';
  exception when sqlstate 'TUNDO' then
    perform tests.logout();
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 6: emergency access by someone who is not a platform admin, with
-- no real reason, or for longer than a day.
-- Before the fix: a reason made only of line breaks, tabs or invisible
-- characters was ACCEPTED (btrim removes spaces only). The rest failed.
-- ---------------------------------------------------------------------------

do $$
declare
  person text;
  a uuid := tests.id('a');
  me uuid := tests.id('p_admin');
  reason text;
  ins text := 'insert into public.emergency_access (org_id, platform_user_id, reason, expires_at) values (%L, %L, %L, %s)';
begin
  foreach person in array array['a_agent1', 'a_owner', 'a_officer', 'a_admin', 'd_owner', 'm_officer1', 'm_owner', 'nobody'] loop
    perform tests.login(person);
    perform tests.throws(
      format(ins, a, tests.id(person), 'Demo support request', 'now() + interval ''1 hour'''),
      person || ' cannot grant themselves emergency access', '42501');
    perform tests.throws(
      format(ins, a, me, 'Demo support request', 'now() + interval ''1 hour'''),
      person || ' cannot grant it to a platform admin either', '42501');
    perform tests.logout();
  end loop;

  perform tests.login('p_admin');
  perform tests.ok(tests.rows('select 1 from public.reports') = 0, 'the platform admin starts with no access to reports');
  foreach reason in array array[
    '', '          ', E'\n\n\n\n\n\n\n\n\n\n\n\n', E'\t\t\t\t\t\t\t\t\t\t\t\t', E'\r\n\r\n\r\n\r\n\r\n\r\n',
    repeat(U&'\00A0', 12), repeat(U&'\200B', 12), repeat(U&'\3000', 12), repeat(U&'\FEFF', 12),
    E'a \n b \n c \n d \n e', 'too short', E'.\n.\n.\n.\n.\n.\n.\n.\n.'
  ] loop
    perform tests.throws(
      format(ins, a, me, reason, 'now() + interval ''1 hour'''),
      format('emergency access needs a written reason, not %s', quote_literal(reason)), '23514');
  end loop;
  perform tests.throws(
    format('insert into public.emergency_access (org_id, platform_user_id, expires_at) values (%L, %L, now() + interval ''1 hour'')', a, me),
    'or no reason at all', '23502');
  perform tests.throws(format(ins, a, me, 'Demo support request', 'now() + interval ''24 hours 1 minute'''), 'not for longer than 24 hours', '23514');
  perform tests.throws(format(ins, a, me, 'Demo support request', '''2099-01-01'''), 'not until 2099', '23514');
  perform tests.throws(format(ins, a, me, 'Demo support request', '''infinity'''), 'not for ever', '23514');
  perform tests.throws(format(ins, a, me, 'Demo support request', 'now() - interval ''1 second'''), 'not already expired', '23514');
  perform tests.throws(
    format('insert into public.emergency_access (org_id, platform_user_id, reason, expires_at, granted_at) values (%L, %L, ''Demo support request'', now() + interval ''30 hours'', now() + interval ''10 hours'')', a, me),
    'the start time cannot be supplied to stretch the window', '42501');
  perform tests.throws(format(ins, a, tests.id('p_admin2'), 'Demo support request', 'now() + interval ''1 hour'''),
    'one platform admin cannot grant access in another''s name', '42501');
  perform tests.logout();

  perform tests.login('p_admin', 'aal1');
  perform tests.throws(format(ins, a, me, 'Demo support request', 'now() + interval ''1 hour'''),
    'a platform admin without a second factor cannot grant it', '42501');
  perform tests.logout();

  -- The service role is bound by the same limits.
  perform tests.become('service_role');
  perform tests.throws(format(ins, a, tests.id('a_owner'), 'Demo support request', 'now() + interval ''1 hour'''),
    'the service role cannot grant emergency access to someone who is not a platform admin', 'IL002');
  perform tests.throws(format(ins, a, me, E'\n\n\n\n\n\n\n\n\n\n\n\n', 'now() + interval ''1 hour'''),
    'or without a reason', '23514');
  perform tests.throws(
    format('insert into public.emergency_access (org_id, platform_user_id, reason, expires_at, granted_at) values (%L, %L, ''Demo support request'', now() + interval ''30 hours'', now() + interval ''10 hours'')', a, me),
    'or with a start time in the future to stretch the window', '23514');
  perform tests.logout();

end
$$;

-- A proper grant works, is read-only, and is written where the officers see
-- it. Separate statements, because the grant starts at the clock time of its
-- insert and counts from the next statement on. Rolled back at the end.
begin;
select tests.login('p_admin');
insert into public.emergency_access (id, org_id, platform_user_id, reason, expires_at)
values (tests.id('atk.grant'), tests.id('a'), tests.id('p_admin'), 'Demo owner asked for help with a filing', now() + interval '1 hour');
select tests.ok(tests.rows(format('select 1 from public.reports where org_id = %L', tests.id('a'))) > 0,
  'a platform admin with a reasoned grant reads the reports of that organisation');
select tests.ok(tests.rows(format('select 1 from public.reports where org_id = %L', tests.id('b'))) = 0, 'but not of any other');
select tests.ok(tests.affected('update public.reports set payload = ''{}''') = 0, 'and changes nothing: the access is read-only');
select tests.throws(
  format('insert into public.reports (org_id, type, created_by) values (%L, ''STR'', %L)', tests.id('a'), tests.id('p_admin')),
  'and drafts nothing', '42501');
select tests.throws('update public.emergency_access set expires_at = now() + interval ''1 year''', 'and cannot extend it', '42501');
select tests.logout();
select tests.ok(
  (select count(*) from public.events
   where org_id = tests.id('a') and kind = 'emergency_access.granted' and officer_only and subject_id = tests.id('atk.grant') and actor = tests.id('p_admin')::text) = 1,
  'the grant is written to the organisation''s events, officer-only, in the admin''s name');
rollback;
