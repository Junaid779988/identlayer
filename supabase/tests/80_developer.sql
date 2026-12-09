-- Developer organisations: only files shared with them through shares.
-- Never reports, never officer-only events (see 20_reports_and_tipping_off).
-- Every file a developer can read, they can also log a read of.

do $$
declare
  a uuid := tests.id('a');
  d uuid := tests.id('d');
  person text;
  f record;
  readable int;
  logged int;
  t text;
begin
  foreach person in array array['d_owner', 'd_member'] loop
    perform tests.login(person);

    perform tests.ok(
      (select array_agg(id) from public.files) = array[tests.id('a.file1')],
      person || ' sees the one file shared with their organisation, and no other');
    perform tests.ok(tests.rows('select 1 from public.shares') = 1, person || ' sees the share that gives them the file');
    perform tests.ok((select array_agg(id) from public.organisations) = array[d], person || ' sees only their own organisation');
    foreach t in array array[
      'parties', 'party_links', 'deals', 'deal_parties', 'payments', 'links', 'verifications', 'screenings', 'match_decisions',
      'source_of_funds', 'risk_assessments', 'enhanced_checks', 'decisions', 'reports', 'report_filings', 'events',
      'retention_events', 'legal_holds', 'programme_documents', 'training_records', 'emergency_access', 'officer_approvals', 'managed_assignments'
    ] loop
      perform tests.ok(tests.rows(format('select 1 from public.%I', t)) = 0, format('%s reads nothing from %s', person, t));
    end loop;

    -- Every read path has a matching log entry.
    readable := 0;
    logged := 0;
    for f in select id, org_id from public.files loop
      readable := readable + 1;
      insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id)
      values (f.org_id, f.id, tests.id(person), d);
      logged := logged + 1;
    end loop;
    perform tests.ok(readable = 1 and logged = readable, person || ' can log a read of every file they can read');

    perform tests.throws(
      format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file2'), tests.id(person), d),
      person || ' cannot log a read of a file that was not shared', '42501');
    perform tests.throws(
      format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file3'), tests.id(person), d),
      person || ' cannot log a read of the inspection pack', '42501');
    perform tests.throws(
      format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file1'), tests.id('a_officer'), d),
      person || ' cannot log a read in someone else''s name', '42501');
    perform tests.throws(
      format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file1'), tests.id(person), a),
      person || ' cannot log a read as a member of the brokerage', '42501');
    perform tests.throws(
      format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file1'), tests.id(person), tests.id('d2')),
      person || ' cannot log a read as another developer', '42501');
    perform tests.throws(
      format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id, at) values (%L, %L, %L, %L, now() - interval ''1 year'')', a, tests.id('a.file1'), tests.id(person), d),
      person || ' cannot choose the time of a read', '42501');

    perform tests.throws(
      format('insert into public.shares (org_id, file_id, to_org_id, consent_event_id, shared_by) values (%L, %L, %L, %L, %L)', a, tests.id('a.file2'), d, tests.id('a.ev.consent1'), tests.id(person)),
      person || ' cannot share a file with themselves', '42501');
    perform tests.throws(
      format('insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, ''buyer_file'', ''deal'', %L, ''{}'', %L, ''x'', %L)', a, tests.id('a.deal1'), tests.hash('z'), tests.id(person)),
      person || ' cannot issue a file', '42501');
    perform tests.logout();
  end loop;

  -- Who sees the log.
  perform tests.login('d_member');
  perform tests.ok(tests.rows('select 1 from public.access_log') = 1, 'a developer member sees their own reads');
  perform tests.logout();
  perform tests.login('d_owner');
  perform tests.ok(tests.rows('select 1 from public.access_log') = 2, 'a developer owner sees their organisation''s reads');
  perform tests.logout();
  perform tests.login('a_officer');
  perform tests.ok(
    tests.rows(format('select 1 from public.access_log where viewer_org_id = %L and file_id = %L', d, tests.id('a.file1'))) = 2,
    'the brokerage sees that the developer opened the file');
  perform tests.logout();

  -- The other developer has a file from b, and nothing from a.
  perform tests.login('d2_owner');
  perform tests.ok((select array_agg(id) from public.files) = array[tests.id('b.file1')], 'the other developer sees only the file shared with them');
  perform tests.throws(
    format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file1'), tests.id('d2_owner'), tests.id('d2')),
    'and cannot log a read of a file shared with someone else', '42501');
  perform tests.logout();

  -- A developer owner needs a second factor like any owner.
  perform tests.login('d_owner', 'aal1');
  perform tests.ok(tests.rows('select 1 from public.files') = 0, 'a developer owner without a second factor reads no files');
  perform tests.logout();
end
$$;

-- Sharing: by an officer, a buyer file only, to a developer only.
do $$
declare
  a uuid := tests.id('a');
  d uuid := tests.id('d');
  me uuid := tests.id('a_officer');
begin
  perform tests.login('a_officer');
  perform tests.throws(
    format('insert into public.shares (org_id, file_id, to_org_id, consent_event_id, shared_by) values (%L, %L, %L, %L, %L)', a, tests.id('a.file3'), d, tests.id('a.ev.consent1'), me),
    'an inspection pack cannot be shared', 'IL003');
  perform tests.throws(
    format('insert into public.shares (org_id, file_id, to_org_id, consent_event_id, shared_by) values (%L, %L, %L, %L, %L)', a, tests.id('a.file2'), tests.id('b'), tests.id('a.ev.consent1'), me),
    'a file cannot be shared with another brokerage', 'IL003');
  perform tests.throws(
    format('insert into public.shares (org_id, file_id, to_org_id, consent_event_id, shared_by) values (%L, %L, %L, %L, %L)', a, tests.id('a.file2'), d, tests.id('b.ev.consent1'), me),
    'a share needs a consent event of the same organisation', '23503');
  perform tests.throws(
    format('insert into public.shares (org_id, file_id, to_org_id, shared_by) values (%L, %L, %L, %L)', a, tests.id('a.file2'), d, me),
    'a share needs a consent event', '23502,23514');
  perform tests.lives(
    format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file3'), me, a),
    'an officer logs their own read of the inspection pack');
  perform tests.logout();

  perform tests.login('a_agent1');
  perform tests.throws(
    format('insert into public.shares (org_id, file_id, to_org_id, consent_event_id, shared_by) values (%L, %L, %L, %L, %L)', a, tests.id('a.file1'), tests.id('d2'), tests.id('a.ev.consent1'), tests.id('a_agent1')),
    'an agent cannot share a file', '42501');
  perform tests.lives(
    format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file1'), tests.id('a_agent1'), a),
    'an agent logs a read of the buyer file of their own deal');
  perform tests.throws(
    format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file2'), tests.id('a_agent1'), a),
    'an agent cannot log a read of another agent''s buyer file', '42501');
  perform tests.logout();

  -- A new share opens exactly one more file.
  perform tests.login('a_officer');
  perform tests.lives(
    format('insert into public.shares (org_id, file_id, to_org_id, consent_event_id, shared_by) values (%L, %L, %L, %L, %L)', a, tests.id('a.file2'), d, tests.id('a.ev.consent1'), me),
    'the officer shares a second buyer file with the developer');
  perform tests.logout();
  perform tests.login('d_member');
  perform tests.ok(tests.rows('select 1 from public.files') = 2, 'the developer now sees two files');
  perform tests.lives(
    format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file2'), tests.id('d_member'), d),
    'and can log a read of the newly shared file');
  perform tests.logout();
end
$$;
