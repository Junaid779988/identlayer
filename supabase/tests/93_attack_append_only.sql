-- Security review, part 3: can evidence be changed or removed by a route
-- other than a plain UPDATE, DELETE or TRUNCATE?
--
-- Evidence here means the ten append-only tables and reports. The roles
-- tried are an officer (the widest API caller), the service role the app
-- uses, and where it makes sense the table owner.
--
-- "Before the fix" notes say what happened against the first four
-- migrations. The fixes are in migrations/20261208100400_hardening.sql.

create function tests.evidence_tables() returns text[]
language sql immutable
as $$
  select array[
    'events', 'files', 'access_log', 'shares', 'decisions', 'match_decisions',
    'report_filings', 'officer_approvals', 'risk_assessments', 'emergency_access'
  ]
$$;

-- A fingerprint of every row of every evidence table and of reports.
create function tests.evidence() returns jsonb
language plpgsql
as $$
declare
  t text;
  part text;
  result jsonb := '{}'::jsonb;
begin
  foreach t in array tests.evidence_tables() || array['reports'] loop
    execute format('select count(*) || '':'' || coalesce(md5(string_agg(to_jsonb(x)::text, '''' order by x.id)), '''') from public.%I x', t) into part;
    result := result || jsonb_build_object(t, part);
  end loop;
  return result;
end
$$;

-- The writable columns of a table, for statements built on the fly. Neither a
-- generated column nor an identity the database always sets (append_seq,
-- 20261209110000_append_order.sql) can be written.
create function tests.columns_of(p_table text) returns text
language sql stable
as $$
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
  from information_schema.columns
  where table_schema = 'public' and table_name = p_table and is_generated = 'NEVER'
    and coalesce(identity_generation, '') <> 'ALWAYS'
$$;

grant execute on all functions in schema tests to public;

-- ---------------------------------------------------------------------------
-- Attack 1: an update that does not say UPDATE. INSERT ... ON CONFLICT DO
-- UPDATE, and MERGE.
-- Before the fix: failed. Both fire the row triggers.
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
  cols text;
  pick text;
  before jsonb := tests.evidence();
begin
  foreach t in array tests.evidence_tables() loop
    cols := tests.columns_of(t);
    -- The proposed row has to pass the check constraints before the conflict
    -- is noticed, so for emergency_access pick a grant that has not expired.
    pick := case t when 'emergency_access' then 'order by expires_at desc' else '' end;

    perform tests.become('service_role');
    perform tests.throws(
      format('insert into public.%1$I (%2$s) select %2$s from public.%1$I %3$s limit 1 on conflict (id) do update set created_at = now()', t, cols, pick),
      t || ': the service role cannot update through ON CONFLICT DO UPDATE', 'IL001');
    perform tests.throws(
      format('insert into public.%1$I (%2$s) select %2$s from public.%1$I %3$s limit 1 on conflict (id) do update set id = excluded.id', t, cols, pick),
      t || ': not even an update that changes nothing', 'IL001');
    perform tests.throws(
      format('merge into public.%1$I x using (select id from public.%1$I limit 1) s on x.id = s.id when matched then update set created_at = now()', t),
      t || ': the service role cannot update through MERGE', 'IL001');
    perform tests.throws(
      format('merge into public.%1$I x using (select id from public.%1$I limit 1) s on x.id = s.id when matched then delete', t),
      t || ': the service role cannot delete through MERGE', 'IL001');
    perform tests.throws(
      format('with gone as (delete from public.%1$I returning 1) select count(*) from gone', t),
      t || ': the service role cannot delete inside a WITH', 'IL001');
    perform tests.logout();

    perform tests.login('a_officer');
    perform tests.throws(
      format('insert into public.%1$I (id, org_id) select id, org_id from public.%1$I limit 1 on conflict (id) do update set created_at = now()', t),
      t || ': an officer cannot update through ON CONFLICT DO UPDATE', '42501');
    perform tests.throws(
      format('merge into public.%1$I x using (select 1) s on true when matched then delete', t),
      t || ': an officer cannot delete through MERGE', '42501');
    perform tests.logout();

    perform tests.become('postgres');
    perform tests.throws(
      format('insert into public.%1$I (%2$s) select %2$s from public.%1$I %3$s limit 1 on conflict (id) do update set created_at = now()', t, cols, pick),
      t || ': the table owner cannot update through ON CONFLICT DO UPDATE', 'IL001');
    perform tests.logout();
  end loop;

  perform tests.ok(tests.evidence() = before, 'every row of evidence is as it was');
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 2: change the table instead of the rows. Disable or drop the
-- triggers, add a rule, hang a child table or a partition off it, switch
-- row-level security off, take ownership, or run in replica mode.
-- Before the fix: failed for the API roles and the service role. All of
-- these need ownership of the table or superuser.
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
  who text;
  attempt text;
  before jsonb := tests.evidence();
  triggers_before jsonb;
begin
  select jsonb_agg(jsonb_build_array(tgrelid::regclass::text, tgname, tgenabled) order by tgrelid, tgname) into triggers_before
  from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace);

  foreach who in array array['authenticated', 'service_role', 'anon'] loop
    foreach t in array tests.evidence_tables() || array['reports'] loop
      if who = 'authenticated' then
        perform tests.login('a_officer');
      else
        perform tests.become(who);
      end if;
      foreach attempt in array array[
        'alter table public.%1$I disable trigger all',
        'alter table public.%1$I disable trigger user',
        'alter table public.%1$I disable trigger %2$I',
        'alter table public.%1$I enable replica trigger %2$I',
        'drop trigger %2$I on public.%1$I',
        'alter table public.%1$I disable row level security',
        'alter table public.%1$I no force row level security',
        'create rule atk_rule as on update to public.%1$I do instead nothing',
        'create rule atk_rule as on delete to public.%1$I do instead nothing',
        'create table public.atk_child () inherits (public.%1$I)',
        'create temp table atk_child () inherits (public.%1$I)',
        'create temp table atk_copy (like public.%1$I); alter table atk_copy inherit public.%1$I',
        'alter table public.%1$I rename to atk_renamed',
        'alter table public.%1$I owner to current_user',
        'alter table public.%1$I add column atk text',
        'alter table public.%1$I alter column created_at set default ''2001-01-01''',
        'create trigger atk_trigger before insert on public.%1$I for each row execute function app.reject_change()',
        'create policy atk_policy on public.%1$I for all using (true) with check (true)',
        'drop policy %3$I on public.%1$I',
        'drop table public.%1$I cascade',
        'truncate public.%1$I',
        'truncate public.%1$I restart identity cascade'
      ] loop
        perform tests.throws(
          format(attempt, t, case t when 'reports' then 'reports_guard' else t || '_append_only' end, t || '_select'),
          format('%s: %s cannot run "%s"', t, who, attempt), '42501,42809,0A000');
      end loop;
      perform tests.throws('set session_replication_role = replica', format('%s cannot switch to replica mode', who), '42501');
      perform tests.throws('set local session_replication_role = replica', format('%s cannot switch to replica mode for one transaction', who), '42501');
      perform tests.logout();
    end loop;
  end loop;

  perform tests.ok(
    triggers_before = (
      select jsonb_agg(jsonb_build_array(tgrelid::regclass::text, tgname, tgenabled) order by tgrelid, tgname)
      from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)),
    'every trigger is still there and still switched on');
  perform tests.ok(tests.evidence() = before, 'every row of evidence is as it was');

  -- None of the three can turn into a role that owns the tables or skips the
  -- policies. (SET ROLE itself cannot be tried here: the test session belongs
  -- to a superuser, and SET ROLE is checked against the session's user.)
  perform tests.ok(
    not exists (
      select 1 from pg_roles r, unnest(array['anon', 'authenticated', 'service_role']) api(name)
      where r.rolname <> api.name and pg_has_role(api.name, r.oid, 'member')
        and r.rolname not like 'pg\_%'),
    'anon, authenticated and the service role are members of no other role');
  perform tests.ok(
    (select bool_and(not rolsuper and not rolcreaterole and not rolcreatedb and not rolreplication) from pg_roles where rolname in ('anon', 'authenticated', 'service_role'))
    and (select bool_and(not rolbypassrls) from pg_roles where rolname in ('anon', 'authenticated')),
    'none of them is a superuser, and anon and authenticated do not bypass row-level security');
  perform tests.ok(
    (select bool_and(pg_get_userbyid(c.relowner) = 'postgres') from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'),
    'every table belongs to the migration role and to nobody else');

  -- Nobody but the owner can create anything in the application schemas, so
  -- there is nowhere to put a rule, a child table or a look-alike function.
  foreach who in array array['anon', 'authenticated', 'service_role'] loop
    perform tests.ok(
      not has_schema_privilege(who, 'public', 'create') and not has_schema_privilege(who, 'app', 'create'),
      who || ' cannot create objects in public or app');
    perform tests.become(who);
    perform tests.throws('create table public.atk_table (id int)', who || ' cannot create a table in public', '42501');
    perform tests.throws('create function public.atk_function() returns int language sql as ''select 1''', who || ' cannot create a function in public', '42501');
    perform tests.throws('create function app.is_aal2() returns boolean language sql as ''select true''', who || ' cannot replace a helper', '42501');
    perform tests.throws('create or replace function app.is_aal2() returns boolean language sql as ''select true''', who || ' cannot redefine a helper', '42501');
    perform tests.throws('create view public.atk_view as select 1', who || ' cannot create a view in public', '42501');
    perform tests.logout();
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 3: remove evidence from above. Delete or truncate a row that
-- evidence hangs from and let the database cascade.
-- Before the fix: no foreign key cascades, and TRUNCATE CASCADE stops at
-- the first append-only table, so those failed. But decisions, risk
-- assessments, enhanced checks, retention events, legal holds, files and
-- events name their deal or party without a foreign key, so the service role
-- could DELETE a declined party and insert another person under the same id,
-- who then carried the old decision. That SUCCEEDED, and so did giving a
-- party a new id.
-- ---------------------------------------------------------------------------

do $$
declare
  fk record;
  t text;
  reaches_evidence boolean;
  before jsonb := tests.evidence();
  a uuid := tests.id('a');
  party uuid := tests.id('atk.party');
  deal uuid := tests.id('atk.deal');
begin
  -- Every foreign key in the application, whatever it points at.
  for fk in
    select c.conname, c.conrelid::regclass::text as tbl, c.confrelid::regclass::text as target, c.confdeltype, c.confupdtype
    from pg_constraint c
    join pg_namespace n on n.oid = c.connamespace
    where c.contype = 'f' and n.nspname in ('public', 'app')
  loop
    perform tests.ok(fk.confdeltype in ('a', 'r'),
      format('%s.%s: deleting from %s never cascades, nulls or resets', fk.tbl, fk.conname, fk.target));
    perform tests.ok(fk.confupdtype in ('a', 'r'),
      format('%s.%s: changing a key in %s never cascades', fk.tbl, fk.conname, fk.target));
  end loop;
  perform tests.ok(
    (select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace where c.contype = 'f' and n.nspname = 'public') > 30,
    'and there are foreign keys to check');

  -- TRUNCATE ... CASCADE from every table that evidence can be reached from.
  for t in select tablename::text from pg_tables where schemaname = 'public' order by tablename loop
    with recursive reach as (
      select ('public.' || quote_ident(t))::regclass as rel
      union
      select c.conrelid::regclass from pg_constraint c join reach on c.confrelid = reach.rel where c.contype = 'f'
    )
    select exists (
      select 1 from reach where rel::text = any (select 'public.' || x from unnest(tests.evidence_tables() || array['reports']) x)
        or rel::text = any (tests.evidence_tables() || array['reports'])
    ) into reaches_evidence;

    perform tests.become('service_role');
    perform tests.throws(format('truncate public.%I cascade', t), format('%s: the service role cannot truncate, with or without cascade', t), '42501');
    perform tests.logout();
    if reaches_evidence then
      perform tests.become('postgres');
      perform tests.throws(format('truncate public.%I cascade', t), format('%s: the owner''s TRUNCATE CASCADE is stopped at the evidence', t), 'IL001');
      perform tests.logout();
      perform tests.throws(format('truncate public.%I cascade', t), format('%s: and so is a superuser''s', t), 'IL001');
    end if;
  end loop;
  perform tests.become('postgres');
  perform tests.throws('truncate public.organisations, public.parties, public.deals, public.memberships cascade', 'several parents at once are stopped too', 'IL001');
  perform tests.throws('truncate auth.users cascade', 'and so is a truncate that starts from the users', 'IL001,42501');
  perform tests.logout();

  -- Deleting a parent row.
  perform tests.become('service_role');
  perform tests.throws(format('delete from public.organisations where id = %L', a), 'the service role cannot delete an organisation with records', '23503,IL001,IL005');
  perform tests.throws(format('delete from public.parties where org_id = %L', a), 'or its parties', '23503,IL001,IL005');
  perform tests.throws(format('delete from public.deals where org_id = %L', a), 'or its deals', '23503,IL001,IL005');
  perform tests.throws(format('delete from public.screenings where id = %L', tests.id('a.scr1')), 'or a screening an officer has ruled on', '23503');
  perform tests.throws(format('delete from public.memberships where id = %L', tests.id('m_officer1.m')), 'or the membership a managed assignment rests on', '23503');
  perform tests.throws(format('delete from auth.users where id = %L', tests.id('a_officer')), 'or the user who recorded the decisions', '23503');
  perform tests.throws(format('delete from auth.users where id = %L', tests.id('a_agent1')), 'or the user who wrote events', '23503');
  perform tests.logout();

  -- A party and a deal with nothing but a decision against them: no foreign
  -- key points at either.
  perform tests.become('service_role');
  insert into public.parties (id, org_id, kind, display_name) values (party, a, 'individual', 'Demo Declined Person');
  insert into public.deals (id, org_id, sector, type, agent_user_id) values (deal, a, 'ae.real_estate', 'sale', tests.id('a_agent1'));
  perform tests.ok(tests.outcome(format('delete from public.parties where id = %L', party)) = 'ok', 'a party with nothing recorded against it can be deleted by the service role');
  perform tests.ok(tests.outcome(format('delete from public.deals where id = %L', deal)) = 'ok', 'and so can a deal');
  insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id)
  values (a, 'party', party, 'decline', 'Demo reason', tests.id('a_officer')),
         (a, 'deal', deal, 'decline', 'Demo reason', tests.id('a_officer'));
  perform tests.ok((select status = 'declined' from public.parties where id = party), 'the party is declined');

  perform tests.throws(format('delete from public.parties where id = %L', party), 'a party with a decision against it cannot be deleted', 'IL005');
  perform tests.throws(format('delete from public.deals where id = %L', deal), 'nor a deal', 'IL005');
  perform tests.throws(
    format('with gone as (delete from public.parties where id = %1$L returning 1) insert into public.parties (id, org_id, kind, display_name, status) select %1$L, %2$L, ''individual'', ''Demo Someone Else'', ''declined'' from gone', party, a),
    'so nobody else can be slipped in under the same id', 'IL005,23505');
  perform tests.throws(format('update public.parties set id = gen_random_uuid() where id = %L', party), 'the party cannot be given a new id', 'IL005');
  perform tests.throws(format('update public.deals set id = gen_random_uuid() where id = %L', deal), 'nor the deal', 'IL005');
  perform tests.logout();

  -- Each kind of evidence holds its subject in place on its own.
  perform tests.become('service_role');
  insert into public.parties (id, org_id, kind, display_name) values
    (tests.id('atk.p.risk'), a, 'individual', 'Demo Risk'), (tests.id('atk.p.check'), a, 'individual', 'Demo Check'),
    (tests.id('atk.p.ret'), a, 'individual', 'Demo Retention'), (tests.id('atk.p.hold'), a, 'individual', 'Demo Hold'),
    (tests.id('atk.p.file'), a, 'individual', 'Demo File'), (tests.id('atk.p.event'), a, 'individual', 'Demo Event');
  insert into public.risk_assessments (org_id, subject_type, subject_id, score, rating, engine_version, pack_version)
  values (a, 'party', tests.id('atk.p.risk'), 1, 'low', 'test', 'test');
  insert into public.enhanced_checks (org_id, subject_type, subject_id, measure, finding, recorded_by)
  values (a, 'party', tests.id('atk.p.check'), 'Demo measure', 'Demo finding', tests.id('a_officer'));
  insert into public.retention_events (org_id, subject_type, subject_id, kind, occurred_on)
  values (a, 'party', tests.id('atk.p.ret'), 'relationship_ended', current_date);
  insert into public.legal_holds (org_id, subject_type, subject_id, reason, placed_by)
  values (a, 'party', tests.id('atk.p.hold'), 'Demo request', tests.id('a_officer'));
  -- A buyer file names the decider who issued it (20261211193000_buyer_file_rows_by_decider.sql).
  insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by)
  values (a, 'buyer_file', 'party', tests.id('atk.p.file'), '{"version":1}', tests.hash('atk.file'), 'files/a/atk.pdf', tests.id('a_officer'));
  insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash)
  values (a, 'party', tests.id('atk.p.event'), 'party.created', 'system:test', 'Party created', tests.hash('atk.event'));
  foreach t in array array['risk', 'check', 'ret', 'hold', 'file', 'event'] loop
    perform tests.throws(
      format('delete from public.parties where id = %L', tests.id('atk.p.' || t)),
      format('a party with evidence of kind "%s" cannot be deleted', t), 'IL005');
  end loop;
  perform tests.logout();

  -- The id of a row never changes, on any table, for anyone.
  for t in select tablename::text from pg_tables where schemaname = 'public' order by tablename loop
    perform tests.become('service_role');
    perform tests.throws(format('update public.%I set id = gen_random_uuid()', t), format('%s: the service role cannot change an id', t), 'IL001,IL003,IL005');
    perform tests.logout();
    perform tests.become('postgres');
    perform tests.throws(format('update public.%I set id = gen_random_uuid()', t), format('%s: nor can the owner', t), 'IL001,IL003,IL005');
    perform tests.logout();
    perform tests.ok(
      (select tgenabled = 'A' from pg_trigger where tgrelid = ('public.' || quote_ident(t))::regclass and tgname = t || '_id_fixed'),
      format('%s: the id trigger fires in every replication mode', t));
  end loop;

  -- Apart from the rows this block added on purpose, nothing moved.
  perform tests.ok(
    (tests.evidence() - array['decisions', 'risk_assessments', 'files', 'events']) = (before - array['decisions', 'risk_assessments', 'files', 'events']),
    'the evidence this block did not add to is as it was');
  perform tests.ok(
    (select count(*) from public.decisions) = split_part(before ->> 'decisions', ':', 1)::bigint + 2
    and (select count(*) from public.events) >= split_part(before ->> 'events', ':', 1)::bigint + 1,
    'and where it added rows, none went missing');
end
$$;

-- ---------------------------------------------------------------------------
-- Attack 4: undo a decision without deleting it. The agent moves their own
-- declined deal back to in progress.
-- Before the fix: SUCCEEDED. Only entering a decided status was checked,
-- not leaving one.
-- ---------------------------------------------------------------------------

do $$
declare
  a uuid := tests.id('a');
  deal uuid := tests.id('atk.deal2');
  status_ text;
begin
  perform tests.become('service_role');
  insert into public.deals (id, org_id, sector, type, agent_user_id) values (deal, a, 'ae.real_estate', 'sale', tests.id('a_agent1'));
  perform tests.logout();

  perform tests.login('a_agent1', 'aal1');
  perform tests.ok(tests.affected(format('update public.deals set status = ''in_progress'' where id = %L', deal)) = 1, 'an agent moves an undecided deal along');
  foreach status_ in array array['approved', 'completed', 'declined', 'exited'] loop
    perform tests.throws(format('update public.deals set status = %L where id = %L', status_, deal),
      format('an agent cannot mark a deal %s without a decision', status_), 'IL003');
  end loop;
  perform tests.logout();

  perform tests.login('a_officer');
  insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id)
  values (a, 'deal', deal, 'decline', 'Demo reason', tests.id('a_officer'));
  perform tests.logout();
  perform tests.ok((select status = 'declined' from public.deals where id = deal), 'the officer''s decision sets the deal to declined');

  perform tests.login('a_agent1', 'aal1');
  foreach status_ in array array['draft', 'in_progress', 'awaiting_review', 'approved', 'completed', 'exited', 'cancelled'] loop
    perform tests.throws(format('update public.deals set status = %L where id = %L', status_, deal),
      format('an agent cannot move a declined deal to %s', status_), 'IL003');
  end loop;
  perform tests.ok(tests.affected(format('update public.deals set community = ''Demo Marina'' where id = %L', deal)) = 1,
    'the agent can still edit other details of the deal');
  perform tests.logout();

  foreach status_ in array array['service_role', 'postgres'] loop
    perform tests.become(status_);
    perform tests.throws(format('update public.deals set status = ''in_progress'' where id = %L', deal),
      status_ || ' cannot move a declined deal on either', 'IL003');
    perform tests.logout();
  end loop;

  -- Only another decision does.
  perform tests.login('a_officer');
  insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id)
  values (a, 'deal', deal, 'proceed', 'Demo reason after new documents', tests.id('a_officer'));
  perform tests.logout();
  perform tests.ok((select status = 'approved' from public.deals where id = deal), 'a new decision by the officer moves the deal to approved');
  perform tests.login('a_agent1', 'aal1');
  perform tests.ok(tests.affected(format('update public.deals set status = ''completed'' where id = %L', deal)) = 1,
    'and then the agent can complete it');
  perform tests.logout();
end
$$;
