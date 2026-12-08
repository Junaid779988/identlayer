-- M2 acceptance: an agent cannot select, insert or update reports. The same
-- holds for viewers, admins, developer organisations and people with no
-- membership. Nothing they can read reveals that a report exists.

-- The policies on reports and report_filings are exactly these, and each
-- calls only the officer-only helpers.
do $$
begin
  perform tests.ok(
    (select array_agg(policyname::text order by policyname) from pg_policies where schemaname = 'public' and tablename = 'reports')
      = array['reports_insert', 'reports_select', 'reports_update'],
    'reports has a select, an insert and an update policy and no other');
  perform tests.ok(
    (select array_agg(policyname::text order by policyname) from pg_policies where schemaname = 'public' and tablename = 'report_filings')
      = array['report_filings_insert', 'report_filings_select'],
    'report_filings has a select and an insert policy and no other');
  perform tests.ok(
    (select bool_and(coalesce(qual, '') || coalesce(with_check, '') ~ 'app\.can_(read|write)_reports\(org_id\)')
     from pg_policies where schemaname = 'public' and tablename in ('reports', 'report_filings')),
    'every policy on reports and report_filings goes through can_read_reports or can_write_reports');
  perform tests.ok(
    not has_table_privilege('authenticated', 'public.reports', 'delete')
    and not has_table_privilege('authenticated', 'public.report_filings', 'update, delete'),
    'no API caller can delete a report or change a filing');
end
$$;

do $$
declare
  person text;
  before jsonb;
begin
  select to_jsonb(r) into before from public.reports r where r.id = tests.id('a.report1');

  foreach person in array array['a_agent1', 'a_agent2', 'a_viewer', 'a_admin', 'd_owner', 'd_member', 'm_owner', 'p_admin', 'nobody']
  loop
    perform tests.login(person);

    perform tests.ok(tests.rows('select 1 from public.reports') = 0, person || ' selects no reports');
    perform tests.ok(tests.rows('select 1 from public.report_filings') = 0, person || ' selects no report filings');
    perform tests.ok(
      tests.rows(format('select 1 from public.reports where id = %L', tests.id('a.report1'))) = 0,
      person || ' cannot select a report by its id');

    perform tests.throws(
      format('insert into public.reports (org_id, type, created_by) values (%L, ''STR'', %L)', tests.id('a'), tests.id(person)),
      person || ' cannot insert a report', '42501');
    perform tests.throws(
      format('insert into public.reports (org_id, type, deal_id, created_by) values (%L, ''REAR'', %L, %L)', tests.id('a'), tests.id('a.deal1'), tests.id(person)),
      person || ' cannot insert a report about a deal', '42501');

    perform tests.ok(
      tests.affected('update public.reports set payload = ''{"changed":true}''') = 0,
      person || ' updates no reports');
    perform tests.ok(
      tests.affected(format('update public.reports set status = ''ready'' where id = %L', tests.id('a.report1'))) = 0,
      person || ' cannot move a report forward');
    perform tests.throws('delete from public.reports', person || ' cannot delete reports', '42501');

    perform tests.throws(
      format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-X'', %L)',
             tests.id('a'), tests.id('a.report1'), tests.id(person)),
      person || ' cannot record a filing', '42501,IL002,IL003');

    -- Other officer-only content.
    perform tests.ok(tests.rows('select 1 from public.legal_holds') = 0, person || ' selects no legal holds');
    perform tests.ok(
      tests.rows(format('select 1 from public.files where org_id = %L and kind = ''inspection_pack''', tests.id('a'))) = 0,
      person || ' selects no inspection pack');

    -- Events: the table is closed to them, and the timeline holds no
    -- officer-only row.
    perform tests.ok(
      tests.rows(format('select 1 from public.events where org_id = %L', tests.id('a'))) = 0,
      person || ' reads nothing from the events table of a');
    perform tests.ok(
      tests.rows(format(
        'select 1 from public.event_timeline(%L) t where t.id in (%L, %L) or t.kind like ''report%%'' or t.subject_type like ''report%%'' or t.kind like ''emergency%%''',
        tests.id('a'), tests.id('a.ev.report1'), tests.id('a.ev.note1'))) = 0,
      person || ' sees no officer-only event in the timeline');

    perform tests.logout();
  end loop;

  perform tests.ok(
    before = (select to_jsonb(r) from public.reports r where r.id = tests.id('a.report1')),
    'the report is unchanged after all those attempts');
  perform tests.ok(
    (select count(*) from public.reports where org_id = tests.id('a')) = 2,
    'no report was added');
end
$$;

-- What each of them does see in the timeline, so the test above is not
-- passing on an empty result.
do $$
declare
  visible bigint;
begin
  select count(*) into visible from public.events where org_id = tests.id('a') and not officer_only;

  perform tests.login('a_agent1');
  perform tests.ok(
    (select array_agg(t.id order by t.id) from public.event_timeline(tests.id('a')) t)
      = (select array_agg(x order by x) from unnest(array[tests.id('a.ev.deal1'), tests.id('a.ev.consent1')]) x),
    'agent 1 sees the events of their own deal and its party, and no others');
  perform tests.logout();

  perform tests.login('a_viewer', 'aal1');
  perform tests.ok(
    tests.rows(format('select 1 from public.event_timeline(%L)', tests.id('a')))
      = visible and visible > 5,
    'the viewer sees every event that is not officer-only');
  perform tests.logout();

  perform tests.login('d_owner');
  perform tests.ok(tests.rows(format('select 1 from public.event_timeline(%L)', tests.id('a'))) = 0,
    'a developer sees no events of the brokerage at all');
  perform tests.logout();

  perform tests.ok(
    not exists (
      select 1 from pg_proc p, unnest(p.proargnames) as arg
      where p.oid = 'public.event_timeline(uuid)'::regprocedure and arg in ('seq', 'prev_hash', 'hash', 'officer_only')
    ),
    'the timeline does not return seq, prev_hash or hash, so gaps cannot be counted');
end
$$;

-- Nobody below officer can write an officer-only event, and an event about a
-- report cannot be written as visible by anyone.
do $$
begin
  perform tests.login('a_agent1');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values (%L, ''deal'', %L, ''deal.note'', %L, ''Note'', %L, true)',
           tests.id('a'), tests.id('a.deal1'), tests.id('a_agent1'), tests.hash('x')),
    'an agent cannot write an officer-only event', '42501');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.note'', %L, ''Note'', %L)',
           tests.id('a'), tests.id('a.deal2'), tests.id('a_agent1'), tests.hash('x')),
    'an agent cannot write an event about another agent''s deal', '42501');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.note'', %L, ''Note'', %L)',
           tests.id('a'), tests.id('a.deal1'), tests.id('a_officer'), tests.hash('x')),
    'an agent cannot write an event in someone else''s name', '42501');
  perform tests.lives(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.note'', %L, ''Note added'', %L)',
           tests.id('a'), tests.id('a.deal1'), tests.id('a_agent1'), tests.hash('x')),
    'an agent can write an event about their own deal');
  perform tests.logout();

  perform tests.login('a_officer');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values (%L, ''report'', %L, ''report.updated'', %L, ''Report updated'', %L, false)',
           tests.id('a'), tests.id('a.report1'), tests.id('a_officer'), tests.hash('x')),
    'an event about a report cannot be written as visible', '23514');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values (%L, ''deal'', %L, ''report.drafted'', %L, ''Report drafted'', %L, false)',
           tests.id('a'), tests.id('a.deal1'), tests.id('a_officer'), tests.hash('x')),
    'an event of a report kind cannot be written as visible', '23514');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.note'', %L, ''Call demo.buyer@example.invalid'', %L)',
           tests.id('a'), tests.id('a.deal1'), tests.id('a_officer'), tests.hash('x')),
    'an event summary cannot hold an email address', '23514');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.note'', %L, ''Passport DEMO-1234567 checked'', %L)',
           tests.id('a'), tests.id('a.deal1'), tests.id('a_officer'), tests.hash('x')),
    'an event summary cannot hold an ID number', '23514');
  perform tests.logout();
end
$$;

-- Who can read and write reports, and the one-way status.
do $$
declare
  new_report uuid := tests.id('a.report3');
begin
  perform tests.login('a_owner');
  perform tests.ok(tests.rows('select 1 from public.reports') = 2, 'the owner reads the reports of their organisation');
  perform tests.ok(tests.rows('select 1 from public.report_filings') = 1, 'the owner reads the filings');
  perform tests.throws(
    format('insert into public.reports (org_id, type, created_by) values (%L, ''STR'', %L)', tests.id('a'), tests.id('a_owner')),
    'the owner cannot draft a report', '42501');
  perform tests.ok(tests.affected('update public.reports set payload = ''{"x":1}''') = 0, 'the owner updates no reports');
  perform tests.logout();

  perform tests.login('a_deputy');
  perform tests.ok(tests.rows('select 1 from public.reports') = 2, 'the deputy officer reads the reports');
  perform tests.logout();

  perform tests.login('a_officer');
  perform tests.throws(
    format('insert into public.reports (org_id, type, status, created_by) values (%L, ''STR'', ''ready'', %L)', tests.id('a'), tests.id('a_officer')),
    'a report cannot start as ready', 'IL003');
  perform tests.lives(
    format('insert into public.reports (id, org_id, type, party_id, created_by) values (%L, %L, ''SAR'', %L, %L)',
           new_report, tests.id('a'), tests.id('a.buyer2'), tests.id('a_officer')),
    'the officer drafts a report');
  perform tests.throws(
    format('update public.reports set status = ''filed'' where id = %L', new_report),
    'a draft cannot jump to filed', 'IL003,23514');
  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-REF-3'', %L)',
           tests.id('a'), new_report, tests.id('a_officer')),
    'a draft cannot be marked as filed', 'IL003');
  perform tests.ok(
    tests.affected(format('update public.reports set status = ''ready'', payload = ''{"ready":true}'' where id = %L', new_report)) = 1,
    'the officer moves the draft to ready');
  perform tests.throws(
    format('update public.reports set status = ''draft'' where id = %L', new_report),
    'a ready report cannot go back to draft', 'IL003');
  perform tests.throws(
    format('update public.reports set goaml_reference = ''DEMO-FAKE'' where id = %L', new_report),
    'the goAML reference cannot be typed straight into a report', '42501');
  perform tests.logout();

  -- Even the service role cannot mark a report filed without a filing row.
  perform tests.become('service_role');
  perform tests.throws(
    format('update public.reports set status = ''filed'', goaml_reference = ''DEMO-FAKE'', filed_by = %L, filed_at = now() where id = %L',
           tests.id('a_officer'), new_report),
    'the service role cannot mark a report filed without a filing', 'IL003');
  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-REF-3'', %L)',
           tests.id('a'), new_report, tests.id('a_owner')),
    'a filing cannot name someone who is not an officer', 'IL002');
  perform tests.logout();

  perform tests.login('a_officer');
  perform tests.lives(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-REF-3'', %L)',
           tests.id('a'), new_report, tests.id('a_officer')),
    'the officer marks the report as filed in goAML');
  perform tests.ok(
    (select status = 'filed' and goaml_reference = 'DEMO-REF-3' and filed_by = tests.id('a_officer') and filed_at is not null
     from public.reports where id = new_report),
    'the report is now filed, with the reference and the officer');
  perform tests.throws(
    format('update public.reports set payload = ''{"late":true}'' where id = %L', new_report),
    'a filed report cannot be changed', 'IL003');
  perform tests.throws(
    format('update public.reports set status = ''ready'' where id = %L', new_report),
    'a filed report cannot go back to ready', 'IL003');
  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-REF-4'', %L)',
           tests.id('a'), new_report, tests.id('a_officer')),
    'a filed report cannot be filed twice', 'IL003,23505');
  perform tests.logout();

  perform tests.become('service_role');
  perform tests.throws(format('update public.reports set payload = ''{}'' where id = %L', new_report),
    'the service role cannot change a filed report', 'IL003');
  perform tests.throws(format('delete from public.reports where id = %L', tests.id('a.report1')),
    'the service role cannot delete a report', 'IL001');
  perform tests.throws('truncate public.reports cascade', 'the service role cannot truncate reports', '42501,IL001');
  perform tests.logout();

  perform tests.become('postgres');
  perform tests.throws(format('delete from public.reports where id = %L', tests.id('a.report1')),
    'the table owner cannot delete a report', 'IL001');
  perform tests.throws('truncate public.reports cascade', 'the table owner cannot truncate reports', 'IL001');
  perform tests.throws(format('update public.reports set status = ''ready'' where id = %L', new_report),
    'the table owner cannot reopen a filed report', 'IL003');
  perform tests.logout();
end
$$;
