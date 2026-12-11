-- Our managed officers: assigned client organisations only, and a decision
-- only where named as the client's officer.
--   m_officer1  assigned to a, named as its officer
--   m_officer3  assigned to a, not named
--   m_officer2  assigned to b, not named
--   m_owner     owner of the managed service, assigned to nobody

do $$
declare
  a uuid := tests.id('a');
  b uuid := tests.id('b');
  t text;
begin
  perform tests.login('m_officer1');
  perform tests.ok(
    (select array_agg(id order by id) from public.organisations) = (select array_agg(x order by x) from unnest(array[a, tests.id('m')]) x),
    'a managed officer sees their own organisation and the assigned client, and no other');
  foreach t in array array['parties', 'deals', 'payments', 'verifications', 'screenings', 'decisions', 'reports', 'report_filings', 'events', 'files', 'legal_holds'] loop
    perform tests.ok(tests.rows(format('select 1 from public.%I where org_id = %L', t, a)) > 0,
      'the managed officer assigned to a reads its ' || t);
    -- The managed service's own record is theirs to read (99_desk_record_reads.sql).
    perform tests.ok(tests.rows(format('select 1 from public.%I where org_id <> %L and org_id <> %L', t, a, tests.id('m'))) = 0,
      'and no ' || t || ' of any other organisation');
  end loop;
  perform tests.ok(tests.rows('select 1 from public.managed_assignments') = 1, 'a managed officer sees their own assignment only');

  perform tests.lives(
    format('insert into public.reports (id, org_id, type, party_id, created_by) values (%L, %L, ''STR'', %L, %L)', tests.id('a.report.managed'), a, tests.id('a.buyer1'), tests.id('m_officer1')),
    'the managed officer drafts a report for the assigned client');
  -- Named by the desk is not enough: the accepted approval names a_officer.
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Reviewed for the client'', %L)', a, tests.id('a.company1'), tests.id('m_officer1')),
    'the managed officer named for a, whom no accepted approval names, cannot decide', '42501');
  -- Once the platform accepts an approval naming them, they decide.
  perform tests.approve_officer('a', 'm_officer1');
  perform tests.lives(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Reviewed for the client'', %L)', a, tests.id('a.company1'), tests.id('m_officer1')),
    'the managed officer named for a, whom the accepted approval names, records a decision');
  perform tests.approve_officer('a', 'a_officer');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Fine'', %L)', b, tests.id('b.buyer2'), tests.id('m_officer1')),
    'the managed officer cannot decide for a client they are not assigned to', '42501,IL002');
  perform tests.throws(
    format('insert into public.reports (org_id, type, created_by) values (%L, ''STR'', %L)', b, tests.id('m_officer1')),
    'the managed officer cannot draft a report for a client they are not assigned to', '42501');
  perform tests.throws(
    format('insert into public.managed_assignments (managed_org_id, client_org_id, user_id, named_as_officer) values (%L, %L, %L, true)', tests.id('m'), b, tests.id('m_officer1')),
    'a managed officer cannot assign themselves to a client', '42501');
  perform tests.throws(
    format('update public.managed_assignments set named_as_officer = true where user_id = %L', tests.id('m_officer1')),
    'a managed officer cannot change an assignment', '42501');
  perform tests.logout();

  perform tests.login('m_officer1', 'aal1');
  perform tests.ok(tests.rows('select 1 from public.parties') = 0, 'a managed officer without a second factor reads no parties');
  perform tests.ok(tests.rows('select 1 from public.reports') = 0, 'a managed officer without a second factor reads no reports');
  perform tests.logout();

  -- Assigned, not named: everything but the decision.
  perform tests.login('m_officer3');
  perform tests.ok(tests.rows(format('select 1 from public.parties where org_id = %L', a)) > 0, 'an assigned managed officer reads the client''s parties');
  perform tests.ok(tests.rows(format('select 1 from public.reports where org_id = %L', a)) > 0, 'an assigned managed officer reads the client''s reports');
  perform tests.ok(
    tests.affected(format('update public.reports set payload = ''{"reviewed":true}'' where id = %L', tests.id('a.report.managed'))) = 1,
    'an assigned managed officer works on a draft');
  perform tests.throws(
    format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Fine'', %L)', a, tests.id('a.ubo1'), tests.id('m_officer3')),
    'a managed officer who is not the named officer cannot decide', '42501,IL002');
  perform tests.throws(
    format('insert into public.match_decisions (org_id, party_id, list_entry_reference, decision, reason, decided_by) values (%L, %L, ''DEMO-ENTRY-1'', ''confirmed'', ''Same'', %L)', a, tests.id('a.buyer1'), tests.id('m_officer3')),
    'nor record a match decision', '42501,IL002');
  perform tests.logout();

  perform tests.login('m_officer2');
  perform tests.ok(tests.rows(format('select 1 from public.parties where org_id = %L', b)) > 0, 'the managed officer assigned to b reads b');
  perform tests.ok(tests.rows(format('select 1 from public.parties where org_id = %L', a)) = 0, 'and nothing of a');
  perform tests.ok(tests.rows(format('select 1 from public.reports where org_id = %L', a)) = 0, 'including its reports');
  perform tests.logout();

  -- Belonging to the managed service is not enough.
  perform tests.login('m_owner');
  perform tests.ok(tests.rows('select 1 from public.parties') = 0, 'the managed service owner, assigned to nobody, reads no client parties');
  perform tests.ok(tests.rows('select 1 from public.reports') = 0, 'and no client reports');
  perform tests.ok(tests.rows('select 1 from public.managed_assignments') = 3, 'but sees who is assigned where');
  perform tests.logout();

  -- The client sees who was assigned to it.
  perform tests.login('a_owner');
  perform tests.ok(tests.rows('select 1 from public.managed_assignments') = 2, 'the client owner sees the managed officers assigned to them');
  perform tests.ok(
    tests.rows('select 1 from public.event_timeline(''' || a || ''') where kind = ''managed_assignment.added''') = 2,
    'and the assignments are in the client''s events');
  perform tests.logout();

  -- Access ends with the assignment.
  perform tests.become('service_role');
  delete from public.managed_assignments where id = tests.id('a.assignment3');
  perform tests.logout();
  perform tests.login('m_officer3');
  perform tests.ok(tests.rows('select 1 from public.parties') = 0, 'once the assignment is removed, the managed officer reads nothing of the client');
  perform tests.ok(tests.rows('select 1 from public.reports') = 0, 'including reports');
  perform tests.logout();
end
$$;
