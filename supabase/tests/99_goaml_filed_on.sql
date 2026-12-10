-- Parity review (10 December 2026): the day a report was filed in goAML.
--
-- filed_at is the recording, stamped by the database. goaml_filed_on keeps
-- the Dubai day the officer says they filed in goAML
-- (20261210301000_goaml_filed_on.sql). It is never after the Dubai day of
-- the recording, and, like the rest of the filing, it cannot be changed.

do $$
declare
  a uuid := tests.id('a');
  officer uuid := tests.id('a_officer');
  report uuid := tests.id('gfo.ready');
  dubai_today date := (now() at time zone 'Asia/Dubai')::date;
  kept date;
begin
  perform tests.login('a_officer');
  insert into public.reports (id, org_id, type, deal_id, party_id, payload, created_by) values
    (report, a, 'REAR', tests.id('a.deal1'), tests.id('a.buyer1'), '{"v":1}', officer);
  update public.reports set status = 'ready' where id = report;

  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by, goaml_filed_on) values (%L, %L, ''DEMO-GFO-1'', %L, %L)', a, report, officer, dubai_today + 1),
    'a goAML day after today in Dubai is refused', '23514');
  perform tests.ok((select status from public.reports where id = report) = 'ready', 'and the report stays ready');

  insert into public.report_filings (org_id, report_id, goaml_reference, filed_by, goaml_filed_on)
  values (a, report, 'DEMO-GFO-2', officer, dubai_today - 1);
  select goaml_filed_on into kept from public.report_filings where report_id = report;
  perform tests.ok(kept = dubai_today - 1, 'the goAML day the officer gives is kept as given');

  perform tests.throws(format('update public.report_filings set goaml_filed_on = %L where report_id = %L', dubai_today - 30, report),
    'the officer cannot change the goAML day afterwards', 'IL001,42501');
  perform tests.logout();

  perform tests.become('service_role');
  perform tests.throws(format('update public.report_filings set goaml_filed_on = %L where report_id = %L', dubai_today - 30, report),
    'nor can the service role', 'IL001');
  perform tests.logout();
end
$$;
