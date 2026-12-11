-- supabase/migrations/20261209100000_store_alignment.sql: the app's words
-- for statuses, the hold decision, link actors, and consent named by hash.
-- Each rule that held before still holds in the app's words.

do $$
declare
  org uuid := tests.id('a');
  deal uuid := tests.id('a.align.deal');
  link_id uuid := tests.id('a.align.link');
  consent_hash text;
begin
  perform tests.become('service_role');
  insert into public.deals (id, org_id, sector, type, status, agent_user_id)
  values (deal, org, 'ae.real_estate', 'sale', 'with_compliance', tests.id('a_agent1'));
  perform tests.ok((select status = 'with_compliance' from public.deals where id = deal), 'a deal takes the app''s own status words');

  perform tests.throws(format('update public.deals set status = %L where id = %L', 'cleared', deal),
    'cleared needs a decision to proceed, as approved does', 'IL003');
  perform tests.throws(format('update public.deals set status = %L where id = %L', 'Not A Word', deal),
    'a status is a lower case word', '23514');

  insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id)
  values (org, 'deal', deal, 'hold', 'Waiting for the bank letter', tests.id('a_officer'));
  perform tests.ok((select status = 'with_compliance' from public.deals where id = deal), 'a hold leaves the status to the app');
  perform tests.lives(format('update public.deals set status = %L where id = %L', 'on_hold', deal), 'the app writes on_hold after a hold');
  perform tests.throws(format('update public.deals set status = %L where id = %L', 'cleared', deal),
    'a hold does not clear a deal', 'IL003');

  insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id)
  values (org, 'deal', deal, 'proceed', 'Checks complete', tests.id('a_officer'));
  perform tests.lives(format('update public.deals set status = %L where id = %L', 'cleared', deal), 'cleared after a decision to proceed');

  insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id)
  values (org, 'deal', deal, 'exit_relationship', 'Relationship ended', tests.id('a_officer'));
  perform tests.ok((select status = 'declined' from public.deals where id = deal), 'an exit sets declined, so nobody outside compliance learns it was an exit');
  perform tests.lives(format('update public.deals set status = %L where id = %L', 'exited', deal), 'exited is still allowed after an exit');
  perform tests.lives(format('update public.deals set status = %L where id = %L', 'declined', deal), 'the app shows an exit as declined');
  perform tests.throws(format('update public.deals set status = %L where id = %L', 'with_compliance', deal),
    'an exit holds until another decision', 'IL003');

  insert into public.links (id, org_id, party_id, deal_id, purpose, token_hash, expires_at)
  values (link_id, org, tests.id('a.buyer1'), null, 'onboarding', tests.hash('align-token'), now() + interval '7 days');
  perform tests.lives(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''party'', %L, ''link.opened'', %L, ''Link opened'', %L)',
      org, tests.id('a.buyer1'), 'link:' || link_id, tests.hash('{}')),
    'an event may be written by a party link');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''party'', %L, ''link.opened'', %L, ''Link opened'', %L)',
      org, tests.id('a.buyer1'), 'link:not-a-uuid', tests.hash('{}')),
    'a link actor names a link id', '23514');

  select hash into consent_hash from public.events where org_id = org order by seq desc limit 1;
  perform tests.throws(
    format('insert into public.shares (org_id, file_id, to_org_id, consent_event_hash, shared_by) values (%L, %L, %L, %L, %L)',
      org, tests.id('a.file2'), tests.id('d2'), tests.hash('not an event'), tests.id('a_officer')),
    'a consent hash must be an event of the organisation', 'IL004');

  perform tests.logout();
end
$$;

-- Review, 9 December 2026: a status never names a report, and only the named
-- officer marks a report as filed.
do $$
declare
  org uuid := tests.id('a');
  report uuid := tests.id('a.report1');
  w text;
begin
  perform tests.become('service_role');
  foreach w in array array['str_filed', 'reported', 'goaml_pending', 'suspicious_activity', 'sar', 'with_fiu'] loop
    perform tests.throws(format('update public.deals set status = %L where id = %L', w, tests.id('a.deal1')),
      'a deal status may not name a report: ' || w, '23514');
    perform tests.throws(format('update public.parties set status = %L where id = %L', w, tests.id('a.buyer1')),
      'a party status may not name a report: ' || w, '23514');
  end loop;

  -- The service role names who marked it ready (dbwrites pass, 20261211190000_remaining_decider_writes.sql).
  update public.reports set status = 'ready', marked_ready_by = tests.id('a_officer') where id = report;
  -- Earlier files may have ended the fixture's assignment; m_officer3 is assigned to a, not named.
  insert into public.managed_assignments (id, managed_org_id, client_org_id, user_id, named_as_officer)
  select tests.id('a.assignment3.review'), tests.id('m'), org, tests.id('m_officer3'), false
  where not exists (select 1 from public.managed_assignments where client_org_id = org and user_id = tests.id('m_officer3'));
  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, %L, %L)',
      org, report, 'DEMO-GOAML-M3', tests.id('m_officer3')),
    'the service role cannot record a filing by a managed officer who is not named', 'IL002');

  perform tests.login('m_officer3');
  perform tests.ok(tests.rows(format('select 1 from public.reports where id = %L', report)) = 1, 'an assigned managed officer still reads the report');
  perform tests.throws(
    format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, %L, %L)',
      org, report, 'DEMO-GOAML-M3', tests.id('m_officer3')),
    'a managed officer who is not named cannot mark a report as filed', '42501');
  perform tests.logout();

  perform tests.become('service_role');
  perform tests.ok((select status = 'ready' from public.reports where id = report), 'the report is still not filed');
  perform tests.logout();
end
$$;
