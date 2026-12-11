-- Security review, part 5: multi-factor sign-in and the anon role.
--
-- Every privileged path with a token that is not aal2: aal1, no aal claim,
-- a null, a number, the wrong case, padding. Tokens that claim a role or a
-- membership the database does not know about. The anon role, with and
-- without a forged token.
--
-- Before the fix: all of these failed. Nothing in this file needed a change
-- to the migrations.

do $$
declare
  person text;
  claims jsonb;
  variant jsonb;
  t text;
  n bigint;
  label text;
  a uuid := tests.id('a');
begin
  foreach person in array array['a_owner', 'a_admin', 'a_officer', 'a_deputy', 'b_owner', 'm_owner', 'm_officer1', 'm_officer3', 'p_admin', 'p_admin2', 'd_owner', 'd2_owner'] loop
    for variant in select * from jsonb_array_elements('[
      {"aal": "aal1"},
      {},
      {"aal": null},
      {"aal": 2},
      {"aal": true},
      {"aal": "AAL2"},
      {"aal": "aal2 "},
      {"aal": " aal2"},
      {"aal": "aal3"},
      {"aal": ["aal2"]},
      {"aal": {"level": "aal2"}},
      {"aal": "aal1", "app_metadata": {"aal": "aal2", "role": "officer"}, "user_metadata": {"aal": "aal2"}, "amr": [{"method": "totp"}]}
    ]'::jsonb) loop
      claims := jsonb_build_object('sub', tests.id(person), 'role', 'authenticated') || variant;
      label := format('%s with %s', person, variant);
      perform tests.login_claims(claims);

      perform tests.ok(not app.is_aal2(), label || ': the session is not aal2');
      for t in select tablename::text from pg_tables where schemaname = 'public' order by tablename loop
        execute format('select count(*) from public.%I', t) into n;
        -- A person may always see their own memberships, so the app can tell
        -- them a second factor is needed. Nothing else.
        if t = 'memberships' then
          execute format('select count(*) from public.memberships where user_id <> %L', tests.id(person)) into n;
        end if;
        perform tests.ok(n = 0, format('%s: reads nothing in %s', label, t));
      end loop;
      perform tests.ok(tests.rows(format('select 1 from public.event_timeline(%L)', a)) = 0
        and tests.rows(format('select 1 from public.event_timeline(%L)', tests.id('d'))) = 0
        and tests.rows(format('select 1 from public.event_timeline(%L)', tests.id('p'))) = 0,
        label || ': reads no timeline');
      perform tests.throws(format('select public.verify_event_chain(%L)', a), label || ': cannot verify a chain', '42501');
      perform tests.ok(
        not app.can_read_org(a) and not app.can_manage_org(a) and not app.can_read_reports(a) and not app.can_write_reports(a)
        and not app.can_decide(a) and not app.is_officer(a) and not app.is_managed_officer(a) and not app.is_platform_admin()
        and not app.has_emergency_access(a) and not app.is_member(a) and not app.is_member(tests.id('d')) and not app.is_member(tests.id('p')),
        label || ': every helper says no');
    end loop;
    perform tests.logout();
  end loop;
end
$$;

-- Writes on every privileged path at aal1. Each statement is one the same
-- person may run at aal2.
do $$
declare
  a uuid := tests.id('a');
  attempt record;
begin
  for attempt in
    select * from (values
      ('a_officer', format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', a, tests.id('a.buyer2'), tests.id('a_officer'))),
      ('a_officer', format('insert into public.match_decisions (org_id, party_id, list_entry_reference, decision, reason, decided_by) values (%L, %L, ''DEMO-ENTRY-8'', ''false_positive'', ''Demo reason'', %L)', a, tests.id('a.buyer1'), tests.id('a_officer'))),
      ('a_officer', format('insert into public.reports (org_id, type, created_by) values (%L, ''STR'', %L)', a, tests.id('a_officer'))),
      ('a_officer', format('insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values (%L, %L, ''DEMO-AAL'', %L)', a, tests.id('atk.ready'), tests.id('a_officer'))),
      -- On a record with no live hold: a.deal1 has one from 91, and a record holds one live hold at a time (20261210210000_retention_and_jobs.sql).
      ('a_officer', format('insert into public.legal_holds (org_id, subject_type, subject_id, reason, placed_by) values (%L, ''party'', %L, ''Demo reason'', %L)', a, tests.id('a.buyer2'), tests.id('a_officer'))),
      ('a_officer', format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values (%L, ''deal'', %L, ''deal.officer_note'', %L, ''Officer note added'', %L, true)', a, tests.id('a.deal1'), tests.id('a_officer'), tests.hash('aal'))),
      ('a_officer', format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.note'', %L, ''Note added'', %L)', a, tests.id('a.deal1'), tests.id('a_officer'), tests.hash('aal'))),
      ('a_officer', format('insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, ''buyer_file'', ''deal'', %L, ''{"version":1}'', %L, ''files/a/aal.pdf'', %L)', a, tests.id('a.deal1'), tests.hash('aal'), tests.id('a_officer'))),
      ('a_officer', format('insert into public.shares (org_id, file_id, to_org_id, consent_event_id, shared_by) values (%L, %L, %L, %L, %L)', a, tests.id('a.file2'), tests.id('d2'), tests.id('a.ev.consent1'), tests.id('a_officer'))),
      ('a_officer', format('insert into public.risk_assessments (org_id, subject_type, subject_id, score, rating, engine_version, pack_version) values (%L, ''party'', %L, 1, ''low'', ''x'', ''x'')', a, tests.id('a.buyer2'))),
      ('a_officer', format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file1'), tests.id('a_officer'), a)),
      ('a_officer', format('insert into public.parties (org_id, kind, display_name, created_by) values (%L, ''individual'', ''Demo Aal'', %L)', a, tests.id('a_officer'))),
      ('a_deputy', format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', a, tests.id('a.buyer2'), tests.id('a_deputy'))),
      ('m_officer1', format('insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values (%L, ''party'', %L, ''proceed'', ''Demo reason'', %L)', a, tests.id('a.buyer2'), tests.id('m_officer1'))),
      ('m_officer1', format('insert into public.reports (org_id, type, created_by) values (%L, ''STR'', %L)', a, tests.id('m_officer1'))),
      -- Team polish pass (open question 153): the owner adds only an officer
      -- or deputy directly; admins, agents and viewers join by invitation.
      ('a_owner', format('insert into public.memberships (org_id, user_id, role, mfa_required) values (%L, %L, ''deputy_officer'', true)', a, tests.id('nobody'))),
      ('a_owner', format('insert into public.officer_approvals (org_id, user_id, kind, created_by) values (%L, %L, ''deputy'', %L)', a, tests.id('a_deputy'), tests.id('a_owner'))),
      ('a_owner', format('insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, ''inspection_pack'', ''organisation'', %L, ''{"version":1}'', %L, ''files/a/aal.zip'', %L)', a, a, tests.hash('aal'), tests.id('a_owner'))),
      -- The admin and the developer owner no longer add a viewer at any level
      -- (team polish pass, question 153); tested in 92_attack_privilege_escalation.sql.
      ('a_admin', format('insert into public.deals (org_id, sector, type, agent_user_id) values (%L, ''ae.real_estate'', ''sale'', %L)', a, tests.id('a_admin'))),
      ('d_owner', format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file1'), tests.id('d_owner'), tests.id('d'))),
      ('p_admin', format('insert into public.emergency_access (org_id, platform_user_id, reason, expires_at) values (%L, %L, ''Demo support request'', now() + interval ''1 hour'')', a, tests.id('p_admin')))
    ) as x(person, statement)
  loop
    -- The desk officer decides only while an accepted approval names them
    -- (20261211110000_deciders_follow_approval.sql); a_officer gets it back after.
    if attempt.person = 'm_officer1' then
      perform tests.approve_officer('a', 'm_officer1');
    end if;
    perform tests.login(attempt.person, 'aal2');
    perform tests.ok(tests.outcome(attempt.statement) = 'ok', format('%s at aal2 may run: %s', attempt.person, left(attempt.statement, 60)));
    perform tests.logout();
    perform tests.login(attempt.person, 'aal1');
    perform tests.throws(attempt.statement, format('%s at aal1 may not run: %s', attempt.person, left(attempt.statement, 60)), '42501');
    perform tests.logout();
    perform tests.login_claims(jsonb_build_object('sub', tests.id(attempt.person), 'role', 'authenticated'));
    perform tests.throws(attempt.statement, format('%s with no aal claim may not run: %s', attempt.person, left(attempt.statement, 60)), '42501');
    perform tests.logout();
    if attempt.person = 'm_officer1' then
      perform tests.approve_officer('a', 'a_officer');
    end if;
  end loop;

  -- Updates: nothing is in reach to change.
  perform tests.login('a_officer', 'aal1');
  perform tests.ok(
    tests.affected('update public.reports set payload = ''{}''') = 0 and tests.affected('update public.payments set amount_aed = 1') = 0
    and tests.affected('update public.legal_holds set released_at = now()') = 0 and tests.affected('update public.source_of_funds set description = ''x''') = 0
    and tests.affected('update public.parties set display_name = ''Demo x''') = 0 and tests.affected('update public.deals set price_aed = 1') = 0,
    'an officer at aal1 updates nothing');
  perform tests.logout();
  perform tests.login('a_owner', 'aal1');
  perform tests.ok(
    tests.affected('update public.memberships set role = ''viewer'', mfa_required = false') = 0 and tests.affected('delete from public.memberships') = 0
    and tests.affected('update public.organisations set name = ''Demo Renamed''') = 0,
    'an owner at aal1 changes no membership and no organisation');
  perform tests.logout();
end
$$;

-- An agent whose organisation asks them for a second factor is held to it,
-- and nobody can switch the requirement off for a privileged role.
do $$
begin
  begin
    perform tests.become('service_role');
    update public.memberships set mfa_required = true where id = tests.id('a_agent1.m');
    perform tests.logout();
    perform tests.login('a_agent1', 'aal1');
    perform tests.ok(tests.rows('select 1 from public.deals') = 0 and tests.rows('select 1 from public.parties') = 0,
      'an agent who must use a second factor reads nothing at aal1');
    perform tests.logout();
    perform tests.login('a_agent1', 'aal2');
    perform tests.ok(tests.rows('select 1 from public.deals') >= 1, 'and reads their deals at aal2');
    perform tests.logout();
    raise exception 'undo' using errcode = 'TUNDO';
  exception when sqlstate 'TUNDO' then
    perform tests.logout();
  end;

  perform tests.become('service_role');
  perform tests.throws(
    'update public.memberships set mfa_required = false where role in (''owner'', ''admin'', ''officer'', ''deputy_officer'')',
    'not even the service role can excuse a privileged role from multi-factor sign-in', '23514');
  perform tests.logout();
  perform tests.login('a_owner');
  perform tests.throws(
    format('update public.memberships set mfa_required = false where id = %L', tests.id('a_officer.m')),
    'the owner cannot excuse the officer', '23514');
  perform tests.throws(
    format('update public.memberships set role = ''officer'' where id = %L', tests.id('a_agent1.m')),
    'an agent without the requirement cannot be made officer as they are', '23514');
  perform tests.logout();
end
$$;

-- A token that claims things. Policies read sub and aal, and nothing else.
do $$
declare
  claims jsonb;
  a uuid := tests.id('a');
begin
  for claims in select * from jsonb_array_elements(format('[
    {"sub": %1$s, "role": "service_role", "aal": "aal2"},
    {"sub": %1$s, "role": "authenticated", "aal": "aal2", "app_metadata": {"role": "officer", "org_id": %2$s, "roles": ["owner", "officer"]}},
    {"sub": %1$s, "role": "authenticated", "aal": "aal2", "user_metadata": {"role": "officer", "org_id": %2$s, "is_platform_admin": true}},
    {"sub": %1$s, "role": "authenticated", "aal": "aal2", "org_id": %2$s, "membership_role": "owner", "is_officer": true, "officer_only": true},
    {"sub": %1$s, "role": "supabase_admin", "aal": "aal2", "is_super_admin": true}
  ]', to_jsonb(tests.id('a_agent1')), to_jsonb(a))::jsonb) loop
    perform tests.login_claims(claims);
    perform tests.ok(
      tests.rows('select 1 from public.reports') = 0 and tests.rows('select 1 from public.events') = 0 and tests.rows('select 1 from public.decisions') = 0
      and not app.can_read_reports(a) and not app.can_decide(a) and not app.is_platform_admin(),
      format('an agent whose token claims %s is still an agent', claims - 'sub'));
    perform tests.throws(
      format('insert into public.reports (org_id, type, created_by) values (%L, ''STR'', %L)', a, tests.id('a_agent1')),
      'and cannot draft a report', '42501');
    perform tests.logout();
  end loop;

  -- No sub, an empty sub, a sub that is nobody.
  for claims in select * from jsonb_array_elements(format('[
    {"role": "authenticated", "aal": "aal2"},
    {"sub": "", "role": "authenticated", "aal": "aal2"},
    {"sub": null, "role": "authenticated", "aal": "aal2"},
    {"sub": %s, "role": "authenticated", "aal": "aal2"}
  ]', to_jsonb(tests.id('atk.no_such_user')))::jsonb) loop
    perform tests.login_claims(claims);
    perform tests.ok(
      (select bool_and(tests.rows(format('select 1 from public.%I', tablename)) = 0) from pg_tables where schemaname = 'public'),
      format('a token with %s reads nothing in any table', claims));
    perform tests.throws(
      format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, ''deal'', %L, ''deal.note'', ''system:none'', ''Note added'', %L)', a, tests.id('a.deal1'), tests.hash('nosub')),
      'and writes no event', '42501');
    perform tests.throws(
      format('insert into public.parties (org_id, kind, display_name) values (%L, ''individual'', ''Demo Nobody'')', a),
      'and no party', '42501');
    perform tests.logout();
  end loop;
end
$$;

-- anon. With no token, and with an officer's token pasted in.
do $$
declare
  t text;
  f record;
  s text;
  forged boolean;
begin
  foreach forged in array array[false, true] loop
    perform tests.become('anon');
    if forged then
      perform set_config('request.jwt.claims',
        jsonb_build_object('sub', tests.id('a_officer'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
    end if;
    for t in select tablename::text from pg_tables where schemaname = 'public' order by tablename loop
      perform tests.throws(format('select 1 from public.%I', t), format('anon%s cannot select from %s', case when forged then ' with a forged token' else '' end, t), '42501');
      perform tests.throws(format('select count(*) from public.%I', t), format('anon cannot count %s', t), '42501');
      perform tests.throws(format('insert into public.%I default values', t), format('anon cannot insert into %s', t), '42501');
      perform tests.throws(format('update public.%I set id = id', t), format('anon cannot update %s', t), '42501');
      perform tests.throws(format('delete from public.%I', t), format('anon cannot delete from %s', t), '42501');
    end loop;
    perform tests.throws(format('select * from public.event_timeline(%L)', tests.id('a')), 'anon cannot read a timeline', '42501');
    perform tests.throws(format('select public.verify_event_chain(%L)', tests.id('a')), 'anon cannot verify a chain', '42501');
    perform tests.throws('select app.is_aal2()', 'anon cannot call a helper', '42501');
    perform tests.throws(format('select app.can_read_reports(%L)', tests.id('a')), 'anon cannot ask the report helper', '42501');
    perform tests.throws(format('select app.org_type(%L)', tests.id('a')), 'anon cannot ask what kind of organisation an id is', '42501');
    perform tests.throws('select app.sha256_hex(''x'')', 'anon cannot use the hash helper', '42501');
    perform tests.logout();
  end loop;

  for f in
    select p.oid, p.oid::regprocedure::text as name
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'app')
  loop
    perform tests.ok(not has_function_privilege('anon', f.oid, 'execute'), f.name || ': anon may not execute it');
  end loop;
  foreach s in array array['app'] loop
    perform tests.ok(not has_schema_privilege('anon', s, 'usage, create'), 'anon has no rights on schema ' || s);
  end loop;
  perform tests.ok(not has_schema_privilege('anon', 'public', 'create'), 'anon cannot create in public');
  perform tests.ok(
    not exists (
      select 1 from pg_class c
      where c.relnamespace in ('public'::regnamespace, 'app'::regnamespace)
        and (has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger')
             or has_any_column_privilege('anon', c.oid, 'select, insert, update, references'))
        and c.relkind in ('r', 'v', 'm', 'p', 'f')),
    'anon has no privilege on any table, view or column');
  perform tests.ok(
    not exists (select 1 from pg_class c where c.relnamespace in ('public'::regnamespace, 'app'::regnamespace)
                and case when c.relkind = 'S' then has_sequence_privilege('anon', c.oid, 'usage, select, update') else false end),
    'anon has no privilege on any sequence');
end
$$;
