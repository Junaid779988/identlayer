-- The dealer report and the reply with transactions (bound store coverage of
-- the dealer workspace, 10 December 2026)
-- (supabase/migrations/20261210140000_dealer_report_types.sql):
--   a DPMSR and an RFIT can be written, by the same people as any other
--   report and by nobody else, and are read by nobody outside compliance; no
--   deal or party status may name either.

do $$
declare
  org uuid := tests.id('a');
  who text;
  w text;
begin
  perform tests.login('a_officer', 'aal2');
  perform tests.lives(
    format('insert into public.reports (id, org_id, type, deal_id, created_by) values (%L, %L, ''DPMSR'', %L, %L)', tests.id('a.dpmsr1'), org, tests.id('a.deal1'), tests.id('a_officer')),
    'the officer writes a dealer report');
  perform tests.lives(
    format('insert into public.reports (id, org_id, type, created_by) values (%L, %L, ''RFIT'', %L)', tests.id('a.rfit1'), org, tests.id('a_officer')),
    'the officer writes a reply with transactions');
  perform tests.ok(tests.rows(format('select 1 from public.reports where id in (%L, %L)', tests.id('a.dpmsr1'), tests.id('a.rfit1'))) = 2, 'the officer reads both');

  foreach who in array array['a_agent1', 'a_viewer', 'a_admin'] loop
    perform tests.login(who, 'aal2');
    perform tests.ok(tests.rows(format('select 1 from public.reports where id in (%L, %L)', tests.id('a.dpmsr1'), tests.id('a.rfit1'))) = 0, who || ' reads neither');
    perform tests.throws(
      format('insert into public.reports (org_id, type, deal_id, created_by) values (%L, ''DPMSR'', %L, %L)', org, tests.id('a.deal1'), tests.id(who)),
      who || ' cannot write a dealer report', '42501');
  end loop;

  perform tests.login('a_officer', 'aal1');
  perform tests.ok(tests.rows(format('select 1 from public.reports where id = %L', tests.id('a.dpmsr1'))) = 0, 'the officer before the second factor reads no dealer report');

  perform tests.become('service_role');
  foreach w in array array['dpmsr', 'dpmsr_draft', 'rfi', 'with_rfit'] loop
    perform tests.throws(format('update public.deals set status = %L where id = %L', w, tests.id('a.deal1')),
      'a deal status may not name a report: ' || w, '23514');
    perform tests.throws(format('update public.parties set status = %L where id = %L', w, tests.id('a.buyer1')),
      'a party status may not name a report: ' || w, '23514');
  end loop;
  perform tests.logout();
end
$$;
