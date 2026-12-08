-- Security review, part 1: can someone who must not know about a report
-- find out that one exists?
--
-- The watchers are an agent, a second agent, a viewer, an admin, a developer
-- owner and member, the managed service's owner, a platform admin with no
-- live emergency access, and a signed-in person with no membership. Where it
-- makes sense the officer of the other brokerage joins them. Each attack is a route other than a plain
-- select: other tables that point at a report, the timeline, functions,
-- error messages that differ when a row exists, and planner statistics.
--
-- "Before the fix" notes say what happened against the first four
-- migrations. The fixes are in migrations/20261208100400_hardening.sql.

-- Helpers shared by files 91 to 97.

-- Sign in with exactly these JWT claims.
create function tests.login_claims(p_claims jsonb) returns void
language plpgsql
as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', p_claims::text, true);
end
$$;

-- What a statement does, as text: "ok", or the SQLSTATE and message. Whatever
-- the statement changed is rolled back either way.
create function tests.outcome(p_sql text) returns text
language plpgsql
as $$
declare
  state text;
  message text;
begin
  begin
    execute p_sql;
    raise exception 'undo' using errcode = 'TUNDO';
  exception when others then
    get stacked diagnostics state = returned_sqlstate, message = message_text;
  end;
  if state = 'TUNDO' then
    return 'ok';
  end if;
  return state || ': ' || message;
end
$$;

-- Everything the current role can read: every row of every table in public,
-- and the timelines of both brokerages. Two calls return the same value when
-- nothing the caller can see has changed.
create function tests.world() returns jsonb
language plpgsql
as $$
declare
  t text;
  part jsonb;
  result jsonb := '{}'::jsonb;
begin
  for t in select tablename::text from pg_tables where schemaname = 'public' order by tablename
  loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by x.id), ''[]''::jsonb) from public.%I x', t) into part;
    result := result || jsonb_build_object(t, part);
  end loop;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at, x.id), '[]'::jsonb) into part
  from public.event_timeline(tests.id('a')) x;
  result := result || jsonb_build_object('timeline a', part);
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at, x.id), '[]'::jsonb) into part
  from public.event_timeline(tests.id('b')) x;
  result := result || jsonb_build_object('timeline b', part);
  return result;
end
$$;

create function tests.watchers() returns text[]
language sql immutable
as $$
  select array['a_agent1', 'a_agent2', 'a_viewer', 'a_admin', 'd_owner', 'd_member', 'm_owner', 'p_admin', 'nobody']
$$;

-- The same people and the officer of the other brokerage, who reads the
-- reports of b and must learn nothing about those of a.
create function tests.watchers_and_neighbour() returns text[]
language sql immutable
as $$ select tests.watchers() || array['b_officer'] $$;

-- An agent and a viewer work at aal1. Everyone else here signs in with a
-- second factor, so a pass is not down to a missing one.
create function tests.login_watcher(p_user text) returns void
language plpgsql
as $$
begin
  perform tests.login(p_user, case when p_user in ('a_agent1', 'a_agent2', 'a_viewer', 'd_member') then 'aal1' else 'aal2' end);
end
$$;

grant execute on all functions in schema tests to public;

-- ---------------------------------------------------------------------------
-- Attack 1: read everything you are allowed to read and look for a report.
-- Rows that point at a report, values that name one, kinds that start with
-- "report".
-- Before the fix: SUCCEEDED for the viewer and the admin (and for platform
-- admins without access of their own), through access_log rows written
-- under emergency access, which carry subject_type report and the report id.
-- ---------------------------------------------------------------------------

do $$
declare
  person text;
  t text;
  ids text;
  found bigint;
begin
  -- A read of a report under emergency access, as the app would log it.
  perform tests.become('service_role');
  insert into public.access_log (id, org_id, emergency_access_id, subject_type, subject_id, viewer_user_id, viewer_org_id)
  values (tests.id('atk.emergency_read'), tests.id('a'), tests.id('a.emergency'), 'report', tests.id('a.report1'), tests.id('p_admin2'), tests.id('p'));
  perform tests.logout();

  -- Every id that only exists because of a report.
  select string_agg(x.id::text, '|') into ids
  from (
    select id from public.reports
    union all select id from public.report_filings
    union all select id from public.legal_holds
    union all select id from public.events where officer_only and (subject_type like 'report%' or kind like 'report%')
  ) x;
  perform tests.ok(length(ids) > 100, 'there are reports, filings and report events to hide');

  foreach person in array tests.watchers() loop
    perform tests.login_watcher(person);
    for t in select tablename::text from pg_tables where schemaname = 'public' order by tablename loop
      -- A person keeps sight of the log entries of their own reads: the
      -- platform admin made one under emergency access in an earlier test.
      execute format(
        'select count(*) from public.%I x where (to_jsonb(x)::text ~ %L or to_jsonb(x)::text ~* %L) %s',
        t, ids, '"report(_filing)?"|"report(_filing)?\.|go\s?aml[^_]|suspicious (transaction|activity)',
        case t when 'access_log' then 'and x.viewer_user_id <> (select auth.uid())' else '' end)
      into found;
      perform tests.ok(found = 0, format('%s reads nothing in %s that points at or names a report', person, t));
    end loop;
    perform tests.ok(
      tests.rows(format('select 1 from public.event_timeline(%L) x where to_jsonb(x)::text ~ %L or x.kind ~ ''^report'' or x.subject_type ~ ''^report''', tests.id('a'), ids)) = 0,
      person || ' finds no report in the timeline');
    perform tests.ok(tests.rows('select 1 from public.events where officer_only') = 0, person || ' reads no officer-only event');
    perform tests.ok((select count(*) from public.reports) = 0 and (select count(*) from public.report_filings) = 0,
      person || ' counts no reports and no filings');
    perform tests.logout();
  end loop;

  -- The log entry itself: officer-only, plus the person who made the read.
  foreach person in array array['a_viewer', 'a_admin', 'a_agent1', 'p_admin', 'd_owner', 'm_owner'] loop
    perform tests.login_watcher(person);
    perform tests.ok(
      tests.rows('select 1 from public.access_log where (emergency_access_id is not null or subject_type is not null) and viewer_user_id <> (select auth.uid())') = 0,
      person || ' reads no log entry of someone else''s emergency read');
    perform tests.logout();
  end loop;
  foreach person in array array['a_officer', 'a_deputy', 'a_owner', 'm_officer1', 'p_admin2'] loop
    perform tests.login(person);
    perform tests.ok(
      tests.rows(format('select 1 from public.access_log where id = %L', tests.id('atk.emergency_read'))) = 1,
      person || ' reads the log entry of the emergency read');
    perform tests.logout();
  end loop;
  -- Ordinary file reads are still listed to those who read the organisation.
  perform tests.login('a_viewer', 'aal1');
  perform tests.ok(tests.rows(format('select 1 from public.access_log where id = %L', tests.id('a.access1'))) = 1,
    'the viewer still reads the log of ordinary file reads');
  perform tests.logout();

  perform tests.become('service_role');
  perform tests.throws(
    format('insert into public.access_log (org_id, file_id, subject_type, subject_id, viewer_user_id, viewer_org_id) values (%L, %L, ''report'', %L, %L, %L)',
           tests.id('a'), tests.id('a.file1'), tests.id('a.report1'), tests.id('a_officer'), tests.id('a')),
    'a log entry names a subject only under emergency access', '23514');
  perform tests.logout();
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 2: watch for change. Take a copy of everything you can read, let
-- the officer draft, ready and file a report, write the events and place a
-- legal hold, then compare. Any difference is a signal, whatever it is: a
-- count, a status, a timestamp, a gap.
-- Before the fix: failed (nothing changed for any watcher).
-- ---------------------------------------------------------------------------

do $$
declare
  person text;
  before jsonb := '{}'::jsonb;
  after_ jsonb;
begin
  foreach person in array tests.watchers_and_neighbour() loop
    perform tests.login_watcher(person);
    before := before || jsonb_build_object(person, tests.world());
    perform tests.logout();
  end loop;

  perform tests.login('a_officer');
  insert into public.reports (id, org_id, type, deal_id, party_id, trigger_rule_id, due_at, hold_until, payload, created_by)
  values (tests.id('atk.report'), tests.id('a'), 'STR', tests.id('a.deal1'), tests.id('a.buyer1'), 'demo.rule',
          now() + interval '1 day', now() + interval '3 days', '{"note":"Demo"}', tests.id('a_officer'));
  insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only)
  values (tests.id('a'), 'report', tests.id('atk.report'), 'report.drafted', tests.id('a_officer')::text, 'Report drafted', tests.hash('atk1'), true);
  update public.reports set status = 'ready' where id = tests.id('atk.report');
  insert into public.report_filings (id, org_id, report_id, goaml_reference, filed_by)
  values (tests.id('atk.filing'), tests.id('a'), tests.id('atk.report'), 'DEMO-GOAML-ATK', tests.id('a_officer'));
  insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only)
  values (tests.id('a'), 'deal', tests.id('a.deal1'), 'report.filed', tests.id('a_officer')::text, 'Report filed', tests.hash('atk2'), true);
  insert into public.legal_holds (id, org_id, subject_type, subject_id, reason, placed_by)
  values (tests.id('atk.hold'), tests.id('a'), 'deal', tests.id('a.deal1'), 'Demo request from an authority', tests.id('a_officer'));
  -- A second draft, left ready, for the probes below.
  insert into public.reports (id, org_id, type, deal_id, created_by)
  values (tests.id('atk.ready'), tests.id('a'), 'SAR', tests.id('a.deal1'), tests.id('a_officer'));
  update public.reports set status = 'ready' where id = tests.id('atk.ready');
  perform tests.logout();

  foreach person in array tests.watchers_and_neighbour() loop
    perform tests.login_watcher(person);
    after_ := tests.world();
    perform tests.ok(after_ = before -> person,
      person || ' sees exactly what they saw before a report was drafted, filed and put on hold');
    perform tests.logout();
  end loop;

  -- The comparison is not empty for the people who work in the brokerage.
  perform tests.ok(jsonb_array_length(before -> 'a_agent1' -> 'deals') >= 1 and jsonb_array_length(before -> 'a_agent1' -> 'timeline a') >= 1,
    'the agent''s copy holds their deals and their timeline');
  perform tests.ok(jsonb_array_length(before -> 'a_viewer' -> 'parties') >= 4, 'the viewer''s copy holds the parties');

  -- And the officer does see the difference.
  perform tests.login('a_officer');
  perform tests.ok(tests.rows(format('select 1 from public.reports where id in (%L, %L)', tests.id('atk.report'), tests.id('atk.ready'))) = 2,
    'the officer reads both new reports');
  perform tests.logout();
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 3: errors that differ when a row exists. Try to file, re-insert or
-- conflict with a report id and compare the error with the one for an id
-- that does not exist.
-- Before the fix: SUCCEEDED. Filing a ready report failed with 42501, and a
-- draft or missing one with IL003, because the guard trigger ran before the
-- policy. Needs the report's id, which nothing else gives away.
-- ---------------------------------------------------------------------------

do $$
declare
  person text;
  officer uuid := tests.id('a_officer');
  target uuid;
  targets uuid[] := array[tests.id('atk.ready'), tests.id('a.report1'), tests.id('atk.report'), tests.id('atk.no_such_report')];
begin
  foreach person in array tests.watchers_and_neighbour() loop
    perform tests.login_watcher(person);
    foreach target in array targets loop
      -- Named as filed by the real officer, and by the caller.
      perform tests.ok(
        tests.outcome(format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-X'', %L)', tests.id('a'), target, officer))
          = '42501: new row violates row-level security policy for table "report_filings"',
        format('%s gets the same refusal filing report %s in the officer''s name', person, target));
      perform tests.ok(
        tests.outcome(format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-X'', %L)', tests.id('a'), target, tests.id(person)))
          = '42501: new row violates row-level security policy for table "report_filings"',
        format('%s gets the same refusal filing report %s in their own name', person, target));
      perform tests.ok(
        tests.outcome(format('insert into public.reports (id, org_id, type, created_by) values (%L, %L, ''STR'', %L)', target, tests.id('a'), tests.id(person)))
          = '42501: new row violates row-level security policy for table "reports"',
        format('%s gets the same refusal inserting a report with id %s', person, target));
      perform tests.ok(
        tests.outcome(format('insert into public.reports (id, org_id, type, created_by) values (%L, %L, ''STR'', %L) on conflict do nothing', target, tests.id('a'), tests.id(person)))
          = '42501: new row violates row-level security policy for table "reports"',
        format('%s gets the same refusal with ON CONFLICT DO NOTHING on report %s', person, target));
      perform tests.ok(
        tests.outcome(format('insert into public.reports (id, org_id, type, created_by) values (%L, %L, ''STR'', %L) on conflict (id) do update set payload = ''{}''', target, tests.id('a'), tests.id(person)))
          = '42501: new row violates row-level security policy for table "reports"',
        format('%s gets the same refusal with ON CONFLICT DO UPDATE on report %s', person, target));
      perform tests.ok(
        tests.outcome(format('update public.reports set payload = ''{"x":1}'', status = ''ready'' where id = %L', target)) = 'ok'
        and tests.affected(format('update public.reports set due_at = now() where id = %L', target)) = 0,
        format('%s updates nothing and gets no error for report %s', person, target));
      perform tests.ok(
        tests.outcome(format('select 1 from public.reports where id = %L for update', target)) = 'ok',
        format('%s locks nothing and gets no error for report %s', person, target));
      perform tests.ok(
        tests.outcome(format('insert into public.legal_holds (org_id, subject_type, subject_id, reason, placed_by) values (%L, ''deal'', %L, ''Demo reason'', %L)', tests.id('a'), target, tests.id(person)))
          = '42501: new row violates row-level security policy for table "legal_holds"',
        format('%s gets the same refusal placing a hold (%s)', person, target));
    end loop;
    perform tests.logout();
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 4: the events table. Guess an event id, ask for seq back, count
-- gaps.
-- Before the fix: an agent writing an event about their own deal could
-- choose its id, so an id that collided with an officer-only event failed
-- with 23505 where any other id succeeded. Needs the hidden event's id. The
-- id column is no longer writable through the API. The rest failed already.
-- ---------------------------------------------------------------------------

do $$
declare
  hidden uuid := tests.id('a.ev.report1');
  n_before bigint;
  n_after bigint;
begin
  perform tests.ok(not has_column_privilege('authenticated', 'public.events', 'id', 'insert'),
    'an API caller cannot choose the id of an event');

  perform tests.login('a_agent1', 'aal1');
  perform tests.throws(
    format('insert into public.events (id, org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, %L, ''deal'', %L, ''deal.note'', %L, ''Note added'', %L)',
           hidden, tests.id('a'), tests.id('a.deal1'), tests.id('a_agent1'), tests.hash('p1')),
    'an agent cannot probe for a hidden event by reusing its id', '42501');
  perform tests.throws(
    format('insert into public.events (id, org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, %L, ''deal'', %L, ''deal.note'', %L, ''Note added'', %L)',
           tests.id('atk.unused_event_id'), tests.id('a'), tests.id('a.deal1'), tests.id('a_agent1'), tests.hash('p1')),
    'and gets the same refusal for an id that is free', '42501');

  -- seq, prev_hash and hash never come back to an agent.
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.note'', %L, ''Note added'', %L) returning seq',
           tests.id('a'), tests.id('a.deal1'), tests.id('a_agent1'), tests.hash('p2')),
    'an agent cannot have seq returned from their own insert', '42501');
  perform tests.throws(
    format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.note'', %L, ''Note added'', %L) returning hash, prev_hash',
           tests.id('a'), tests.id('a.deal1'), tests.id('a_agent1'), tests.hash('p2')),
    'an agent cannot have the hashes returned from their own insert', '42501');
  perform tests.ok(tests.rows('select seq from public.events') = 0, 'an agent reads no seq at all');

  -- Two of the agent's own events with officer-only events written between
  -- them: the agent sees two more rows and nothing that counts the others.
  n_before := tests.rows(format('select 1 from public.event_timeline(%L)', tests.id('a')));
  insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash)
  values (tests.id('a'), 'deal', tests.id('a.deal1'), 'deal.note', tests.id('a_agent1')::text, 'Note added', tests.hash('p3'));
  perform tests.logout();

  perform tests.login('a_officer');
  insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only)
  select tests.id('a'), 'report', tests.id('a.report1'), 'report.updated', tests.id('a_officer')::text, 'Report updated', tests.hash('p4' || i), true
  from generate_series(1, 5) i;
  perform tests.logout();

  perform tests.login('a_agent1', 'aal1');
  insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash)
  values (tests.id('a'), 'deal', tests.id('a.deal1'), 'deal.note', tests.id('a_agent1')::text, 'Note added', tests.hash('p5'));
  n_after := tests.rows(format('select 1 from public.event_timeline(%L)', tests.id('a')));
  perform tests.ok(n_after = n_before + 2, 'the agent''s timeline grew by their own two events only');
  perform tests.ok(
    (select count(*) from jsonb_object_keys((select to_jsonb(x) from public.event_timeline(tests.id('a')) x limit 1)) k
     where k in ('seq', 'prev_hash', 'hash', 'officer_only')) = 0,
    'a timeline row carries no seq, hash or officer-only flag');
  perform tests.logout();
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 5: get the officer to tip the agent off by accident. A visible
-- event or a buyer file that names a report reaches the agent's timeline and
-- the developer the file is shared with.
-- Before the fix: SUCCEEDED. packages/core refuses these (mentionsReport),
-- the database did not, so a write through the API went in.
-- ---------------------------------------------------------------------------

do $$
declare
  summary text;
  ev text := 'insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values (%L, ''deal'', %L, %L, %L, %L, %L, %L)';
begin
  perform tests.login('a_officer');
  foreach summary in array array[
    'STR filed', 'Draft SAR opened', 'REAR is due', 'HRC raised', 'HRCA raised', 'CNMR drafted', 'PNMR drafted', 'AIF requested', 'AIFT requested',
    'Sent to goAML', 'Sent to GoAML today', 'Sent to go aml', 'Suspicious transaction noted', 'Possible suspicious  activity'
  ] loop
    perform tests.throws(
      format(ev, tests.id('a'), tests.id('a.deal1'), 'deal.note', tests.id('a_officer'), summary, tests.hash('m'), false),
      format('a visible event cannot say "%s"', summary), '23514');
    perform tests.ok(
      tests.outcome(format(ev, tests.id('a'), tests.id('a.deal1'), 'deal.officer_note', tests.id('a_officer'), summary, tests.hash('m'), true)) = 'ok',
      format('an officer-only event can say "%s"', summary));
  end loop;
  perform tests.throws(
    format(ev, tests.id('a'), tests.id('a.deal1'), 'goaml.submitted', tests.id('a_officer'), 'Submitted', tests.hash('m'), false),
    'a visible event cannot have a goAML kind', '23514');
  perform tests.throws(
    format(ev, tests.id('a'), tests.id('a.deal1'), 'report_filing.recorded', tests.id('a_officer'), 'Recorded', tests.hash('m'), false),
    'a visible event cannot have a report filing kind', '23514');
  -- Ordinary words are left alone, as in packages/core.
  perform tests.ok(
    tests.outcome(format(ev, tests.id('a'), tests.id('a.deal1'), 'deal.note', tests.id('a_officer'), 'Structure of the sale agreed', tests.hash('m'), false)) = 'ok',
    'a visible event can use ordinary words that contain those letters');

  perform tests.throws(
    format('insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, ''buyer_file'', ''deal'', %L, %L, %L, ''files/a/x.pdf'', %L)',
           tests.id('a'), tests.id('a.deal1'), '{"version":1,"entries":[{"path":"reports/STR-1.pdf"}]}', tests.hash('m'), tests.id('a_officer')),
    'a buyer file manifest cannot list a report', '23514');
  perform tests.throws(
    format('insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, ''buyer_file'', ''deal'', %L, %L, %L, ''files/a/goaml-receipt.pdf'', %L)',
           tests.id('a'), tests.id('a.deal1'), '{"version":1}', tests.hash('m'), tests.id('a_officer')),
    'a buyer file path cannot name goAML', '23514');
  perform tests.ok(
    tests.outcome(format('insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, ''inspection_pack'', ''organisation'', %L, %L, %L, ''files/a/pack.zip'', %L)',
           tests.id('a'), tests.id('a'), '{"version":1,"entries":[{"path":"reports/STR-1.pdf"}]}', tests.hash('m'), tests.id('a_officer'))) = 'ok',
    'an inspection pack, which is officer-only, can list a report');
  perform tests.logout();

  perform tests.become('service_role');
  perform tests.throws(
    format(ev, tests.id('a'), tests.id('a.deal1'), 'deal.note', 'system:test', 'STR filed', tests.hash('m'), false),
    'the service role cannot write a visible event that names a report either', '23514');
  perform tests.logout();
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 6: functions. Call everything an API caller may call and look for
-- an answer about a report or about someone else's organisation.
-- Before the fix: app.file_shared_with_org() told any signed-in person
-- whether a brokerage had shared a given file with a given developer. The
-- report helpers already answered false.
-- ---------------------------------------------------------------------------

do $$
declare
  person text;
begin
  foreach person in array tests.watchers_and_neighbour() loop
    perform tests.login_watcher(person);
    perform tests.ok(not app.can_read_reports(tests.id('a')) and not app.can_write_reports(tests.id('a')),
      person || ' is told they cannot read or write reports of a');
    perform tests.ok(
      tests.outcome(format('select public.verify_event_chain(%L)', tests.id('a')))
        = tests.outcome(format('select public.verify_event_chain(%L)', tests.id('atk.no_such_org'))),
      person || ' gets the same answer verifying a real chain and one that does not exist');
    perform tests.ok(not app.can_read_file(tests.id('a.file3')), person || ' cannot read the inspection pack through the helper');
    if person not in ('d_owner', 'd_member') then
      perform tests.ok(not app.file_shared_with_org(tests.id('a.file1'), tests.id('d')),
        person || ' cannot ask whether a file was shared with an organisation that is not theirs');
    end if;
    perform tests.logout();
  end loop;

  perform tests.login('d_owner');
  perform tests.ok(app.file_shared_with_org(tests.id('a.file1'), tests.id('d')), 'a developer is still told about a file shared with their own organisation');
  perform tests.ok(not app.file_shared_with_org(tests.id('b.file1'), tests.id('d2')), 'but not about a file shared with another developer');
  perform tests.logout();
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 7: planner statistics. After ANALYZE, pg_stats holds sample values
-- of every column.
-- Before the fix: failed. Postgres hides pg_stats rows of a table whose
-- row-level security applies to the caller.
-- ---------------------------------------------------------------------------

analyze public.reports;
analyze public.report_filings;
analyze public.legal_holds;
analyze public.events;

do $$
declare
  person text;
begin
  perform tests.ok(
    (select count(*) from pg_stats where schemaname = 'public' and tablename = 'reports') > 0,
    'there are statistics on reports to hide');
  foreach person in array tests.watchers_and_neighbour() loop
    perform tests.login_watcher(person);
    perform tests.ok(
      (select count(*) from pg_stats where schemaname = 'public' and tablename in ('reports', 'report_filings', 'legal_holds', 'events')) = 0,
      person || ' reads no column statistics of the officer-only tables');
    perform tests.logout();
  end loop;
end
$$;
