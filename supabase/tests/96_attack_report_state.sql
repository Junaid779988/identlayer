-- Security review, part 6: the report state machine.
--
-- draft, then ready, then filed, and nothing after that. A filing is a named
-- officer's act. A report is never deleted.
--
-- Before the fix: all of these failed. Nothing in this file needed a change
-- to the migrations.

do $$
declare
  a uuid := tests.id('a');
  officer uuid := tests.id('a_officer');
  draft uuid := tests.id('atk96.draft');
  ready uuid := tests.id('atk96.ready');
  filed uuid := tests.id('atk96.filed');
  who text;
  col text;
  val text;
  snapshot jsonb;
  filing_snapshot jsonb;
begin
  perform tests.login('a_officer');
  insert into public.reports (id, org_id, type, deal_id, party_id, payload, created_by) values
    (draft, a, 'STR', tests.id('a.deal1'), tests.id('a.buyer1'), '{"v":1}', officer),
    (ready, a, 'SAR', tests.id('a.deal1'), tests.id('a.buyer1'), '{"v":1}', officer),
    (filed, a, 'REAR', tests.id('a.deal1'), tests.id('a.buyer1'), '{"v":1}', officer);
  update public.reports set status = 'ready' where id in (ready, filed);
  insert into public.report_filings (id, org_id, report_id, goaml_reference, filed_by)
  values (tests.id('atk96.filing'), a, filed, 'DEMO-GOAML-96', officer);
  perform tests.logout();

  select to_jsonb(r) into snapshot from public.reports r where r.id = filed;
  select to_jsonb(f) into filing_snapshot from public.report_filings f where f.report_id = filed;
  perform tests.ok(snapshot ->> 'status' = 'filed' and snapshot ->> 'goaml_reference' = 'DEMO-GOAML-96' and snapshot ->> 'filed_by' = officer::text,
    'the report is filed, with the reference and the officer taken from the filing');
  perform tests.ok((snapshot ->> 'filed_at')::timestamptz = (filing_snapshot ->> 'filed_at')::timestamptz
    and (filing_snapshot ->> 'filed_at')::timestamptz > now() - interval '1 minute',
    'and the time of filing is the database clock');

  -- Attack 1: filed back to draft or ready.
  -- Attack 2: any edit after filing, column by column.
  foreach who in array array['a_officer', 'a_deputy', 'm_officer1', 'service_role', 'postgres', 'superuser'] loop
    for col, val in
      select * from (values
        ('status', '''draft'''), ('status', '''ready'''), ('payload', '''{"v":2}'''), ('payload', 'payload || ''{"late":true}'''),
        ('type', '''STR'''), ('deal_id', 'null'), ('party_id', 'null'), ('trigger_rule_id', '''demo.other'''),
        ('due_at', 'now()'), ('hold_until', 'null'), ('hold_until', 'now() - interval ''1 day'''),
        ('goaml_reference', '''DEMO-OTHER'''), ('filed_by', quote_literal(tests.id('a_deputy'))), ('filed_at', 'now() - interval ''1 year'''),
        ('created_by', quote_literal(tests.id('a_deputy'))), ('created_at', 'now()')
      ) x(c, v)
    loop
      if who in ('a_officer', 'a_deputy', 'm_officer1') then
        perform tests.login(who);
        perform tests.throws(format('update public.reports set %I = %s where id = %L', col, val, filed),
          format('%s cannot set %s = %s on a filed report', who, col, val), 'IL003,42501');
      else
        if who <> 'superuser' then perform tests.become(who); end if;
        perform tests.throws(format('update public.reports set %I = %s where id = %L', col, val, filed),
          format('%s cannot set %s = %s on a filed report', who, col, val), 'IL003');
      end if;
      perform tests.logout();
    end loop;

    if who in ('a_officer', 'a_deputy', 'm_officer1') then perform tests.login(who); elsif who <> 'superuser' then perform tests.become(who); end if;
    perform tests.throws(
      format('update public.reports set status = ''filed'', goaml_reference = null, filed_by = null, filed_at = null where id = %L', filed),
      who || ' cannot blank the filing details', 'IL003,42501,23514');
    perform tests.throws(
      format('insert into public.reports (id, org_id, type, created_by) values (%L, %L, ''STR'', %L) on conflict (id) do update set payload = ''{"v":3}'', status = ''draft''', filed, a, tests.id(who)),
      who || ' cannot reopen a filed report through ON CONFLICT DO UPDATE', 'IL003,42501,23503');
    perform tests.throws(format('delete from public.reports where id = %L', filed), who || ' cannot delete a filed report', 'IL001,42501');
    perform tests.throws(format('delete from public.reports where id = %L', ready), who || ' cannot delete a ready report', 'IL001,42501');
    perform tests.throws(format('delete from public.reports where id = %L', draft), who || ' cannot delete a draft', 'IL001,42501');
    -- Unfile by removing or rewriting the filing.
    perform tests.throws(format('delete from public.report_filings where report_id = %L', filed), who || ' cannot delete the filing', 'IL001,42501');
    perform tests.throws(format('update public.report_filings set goaml_reference = ''DEMO-OTHER'' where report_id = %L', filed), who || ' cannot rewrite the filing', 'IL001,42501');
    perform tests.throws(
      format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-SECOND'', %L)', a, filed, officer),
      who || ' cannot file the same report twice', 'IL003,23505,42501');
    -- Skip a step.
    perform tests.throws(format('update public.reports set status = ''filed'' where id = %L', draft), who || ' cannot move a draft straight to filed', 'IL003,23514');
    perform tests.throws(format('update public.reports set status = ''filed'' where id = %L', ready), who || ' cannot set a ready report to filed by hand', 'IL003,23514');
    perform tests.throws(format('update public.reports set status = ''draft'' where id = %L', ready), who || ' cannot move a ready report back to draft', 'IL003');
    perform tests.throws(
      format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-DRAFT'', %L)', a, draft, officer),
      who || ' cannot file a draft', 'IL003,42501');
    perform tests.throws(
      format('insert into public.reports (org_id, type, status, created_by) values (%L, ''STR'', ''filed'', %L)', a, officer),
      who || ' cannot insert a report that is already filed', 'IL003,23514,42501');
    perform tests.throws(
      format('insert into public.reports (org_id, type, status, created_by) values (%L, ''STR'', ''ready'', %L)', a, officer),
      who || ' cannot insert a report that is already ready', 'IL003,42501');
    perform tests.logout();
  end loop;

  perform tests.ok(snapshot = (select to_jsonb(r) from public.reports r where r.id = filed), 'the filed report is exactly as it was');
  perform tests.ok(filing_snapshot = (select to_jsonb(f) from public.report_filings f where f.report_id = filed), 'and so is its filing');
  perform tests.ok(
    (select status = 'draft' from public.reports where id = draft) and (select status = 'ready' from public.reports where id = ready),
    'the draft is a draft and the ready report is ready');

  -- Attack 3: the owner, who reads reports, tries to delete or change a
  -- draft.
  perform tests.login('a_owner');
  perform tests.ok(tests.rows(format('select 1 from public.reports where id = %L', draft)) = 1, 'the owner reads the draft');
  perform tests.throws(format('delete from public.reports where id = %L', draft), 'the owner cannot delete a draft', '42501');
  perform tests.throws('delete from public.reports', 'or all of them', '42501');
  perform tests.throws('truncate public.reports', 'or truncate them', '42501');
  perform tests.ok(tests.affected(format('update public.reports set status = ''ready'' where id = %L', draft)) = 0, 'or move it on');
  perform tests.ok(tests.affected(format('update public.reports set payload = ''{}'' where id = %L', draft)) = 0, 'or empty it');
  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-OWNER'', %L)', a, ready, tests.id('a_owner')),
    'the owner cannot file a report', '42501');
  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-OWNER'', %L)', a, ready, officer),
    'not even in the officer''s name', '42501');
  perform tests.throws(
    format('merge into public.reports r using (select 1) s on r.id = %L when matched then delete', draft),
    'the owner cannot delete a draft through MERGE', '42501');
  perform tests.logout();

  -- A filing is the act of the person signed in.
  perform tests.login('a_deputy');
  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-DEPUTY'', %L)', a, ready, officer),
    'a deputy cannot file in the officer''s name', '42501');
  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by, filed_at) values (%L, %L, ''DEMO-DEPUTY'', %L, now() - interval ''30 days'')', a, ready, tests.id('a_deputy')),
    'or choose the time of filing', '42501');
  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''   '', %L)', a, ready, tests.id('a_deputy')),
    'or file without a reference', '23514');
  perform tests.logout();

  -- Another brokerage's officer.
  perform tests.login('b_officer');
  perform tests.ok(tests.affected(format('update public.reports set payload = ''{}'' where id = %L', draft)) = 0, 'the officer of b cannot edit a report of a');
  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-B'', %L)', a, ready, tests.id('b_officer')),
    'or file it as a''s', '42501');
  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-B'', %L)', tests.id('b'), ready, tests.id('b_officer')),
    'or file it as b''s', 'IL003,23503');
  perform tests.logout();

  -- The service role cannot back-date a filing or name a non-officer.
  perform tests.become('service_role');
  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-SR'', %L)', a, ready, tests.id('a_owner')),
    'the service role cannot file in the name of someone who is not an officer', 'IL002');
  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-SR'', %L)', a, ready, tests.id('b_officer')),
    'or of another organisation''s officer', 'IL002');
  insert into public.report_filings (org_id, report_id, goaml_reference, filed_by, filed_at)
  values (a, ready, 'DEMO-GOAML-96B', officer, '2001-01-01');
  perform tests.logout();
  perform tests.ok(
    (select status = 'filed' and filed_at > now() - interval '1 minute' and goaml_reference = 'DEMO-GOAML-96B' from public.reports where id = ready)
    and (select filed_at > now() - interval '1 minute' from public.report_filings where report_id = ready),
    'a filing sent with a time in 2001 is stamped with the clock, on the filing and on the report');
  perform tests.ok(
    (select count(*) from public.report_filings f join public.reports r on r.id = f.report_id
     where r.status <> 'filed' or r.goaml_reference <> f.goaml_reference or r.filed_by <> f.filed_by or r.filed_at <> f.filed_at) = 0
    and (select count(*) from public.reports r where r.status = 'filed' and not exists (select 1 from public.report_filings f where f.report_id = r.id)) = 0,
    'every filed report has exactly its filing, and every filing its filed report');
end
$$;
