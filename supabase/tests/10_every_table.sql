-- Every table in public, found through information_schema, so a table added
-- later cannot be forgotten:
--   1. Row-level security is enabled and forced, policies are for the
--      authenticated role only, anon has no privileges, nobody may TRUNCATE.
--   2. Both brokerages in the fixture have rows in it (otherwise the checks
--      below would pass on an empty table).
--   3. No member of one organisation, of any role, can select, insert,
--      update or delete another organisation's rows.
--   4. An officer does see their own organisation's rows.
--
-- A table names its organisation in org_id. The two exceptions are listed in
-- tests.org_column.

create table tests.org_column (table_name text primary key, column_name text not null);
insert into tests.org_column values
  ('organisations', 'id'),
  ('managed_assignments', 'client_org_id');

create function tests.org_col(p_table text) returns text
language sql stable
as $$ select coalesce((select column_name from tests.org_column where table_name = p_table), 'org_id') $$;

create view tests.public_tables as
  select table_name::text as table_name
  from information_schema.tables
  where table_schema = 'public' and table_type = 'BASE TABLE'
  order by table_name;

-- One sample row per table and brokerage, kept as JSON for the insert test.
create table tests.sample (table_name text, org text, body jsonb);
create table tests.row_count (table_name text, org text, n bigint);
grant select on all tables in schema tests to public;

-- 1. Structure.
do $$
declare
  t text;
  c record;
  n int := 0;
begin
  for t in select table_name from tests.public_tables loop
    n := n + 1;
    select relrowsecurity, relforcerowsecurity into c from pg_class where oid = ('public.' || quote_ident(t))::regclass;
    perform tests.ok(c.relrowsecurity, t || ': row-level security is enabled');
    perform tests.ok(c.relforcerowsecurity, t || ': row-level security is forced');
    perform tests.ok(
      exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and cmd = 'SELECT'),
      t || ': has a select policy');
    perform tests.ok(
      not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and roles <> '{authenticated}'),
      t || ': every policy is for the authenticated role only');
    perform tests.ok(
      not has_table_privilege('anon', 'public.' || quote_ident(t), 'select, insert, update, delete, truncate, references, trigger')
      and not has_any_column_privilege('anon', 'public.' || quote_ident(t), 'select, insert, update, references'),
      t || ': anon has no privileges');
    perform tests.ok(
      not has_table_privilege('authenticated', 'public.' || quote_ident(t), 'truncate, references, trigger'),
      t || ': authenticated cannot truncate, reference or add triggers');
    perform tests.ok(
      not has_table_privilege('service_role', 'public.' || quote_ident(t), 'truncate'),
      t || ': service_role cannot truncate');
    perform tests.ok(
      exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = t and column_name = tests.org_col(t)
      ),
      t || ': names its organisation in ' || tests.org_col(t) || ' (or add it to tests.org_column)');
    perform tests.ok(
      t = 'organisations' or exists (
        select 1 from pg_trigger
        where tgrelid = ('public.' || quote_ident(t))::regclass
          and tgname = t || '_' || tests.org_col(t) || '_fixed' and tgenabled = 'A'
      ),
      t || ': its organisation cannot be changed');
  end loop;
  perform tests.ok(n >= 28, 'all 28 tables of the schema proposal exist, found ' || n);
end
$$;

-- Functions: nothing for anon, a fixed search_path on everything that runs
-- with the owner's rights, and no way for an API caller to write an event or
-- ask about other people through the internal helpers.
do $$
declare
  f record;
  n int := 0;
begin
  for f in
    select p.oid, p.oid::regprocedure::text as name, p.prosecdef, p.proconfig
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname in ('public', 'app')
  loop
    n := n + 1;
    perform tests.ok(not has_function_privilege('anon', f.oid, 'execute'), f.name || ': anon cannot call it');
    perform tests.ok(
      not f.prosecdef or exists (select 1 from unnest(f.proconfig) c where c in ('search_path=', 'search_path=""')),
      f.name || ': SECURITY DEFINER with an empty search_path');
  end loop;
  perform tests.ok(n > 30, 'the helper functions were found, ' || n);
  perform tests.ok(not has_schema_privilege('anon', 'app', 'usage'), 'anon cannot use schema app');

  perform tests.login('a_officer');
  perform tests.throws(
    format('select app.write_event(%L, ''deal'', %L, ''deal.note'', ''system:forged'', ''Forged'', ''{}'', false)', tests.id('b'), tests.id('b.deal1')),
    'an API caller cannot write an event through the internal helper', '42501');
  perform tests.throws(
    format('select app.is_officer_user(%L, %L, false)', tests.id('b'), tests.id('b_officer')),
    'an API caller cannot ask who is an officer elsewhere', '42501');
  perform tests.throws(
    format('select app.subject_in_org(%L, ''deal'', %L)', tests.id('b'), tests.id('b.deal1')),
    'an API caller cannot ask whether a deal exists elsewhere', '42501');
  perform tests.throws(
    format('select app.latest_decision(%L, ''party'', %L)', tests.id('b'), tests.id('b.buyer1')),
    'an API caller cannot ask for a decision elsewhere', '42501');
  perform tests.logout();
end
$$;

-- 2. Samples and counts, taken as the superuser.
do $$
declare
  t text;
  o text;
  n bigint;
  body jsonb;
begin
  for t in select table_name from tests.public_tables loop
    foreach o in array array['a', 'b'] loop
      execute format('select count(*) from public.%I where %I = $1', t, tests.org_col(t)) into n using tests.id(o);
      perform tests.ok(n > 0, t || ': the fixture has rows for organisation ' || o);
      execute format('select to_jsonb(x) from public.%I x where %I = $1 limit 1', t, tests.org_col(t)) into body using tests.id(o);
      insert into tests.sample values (t, o, body);
      insert into tests.row_count values (t, o, n);
    end loop;
  end loop;
end
$$;

-- 3 and 4. Isolation in both directions, for every role.
do $$
declare
  t text;
  pair record;
  person text;
  col text;
  cols text;
  upd text;
  n bigint;
  body jsonb;
begin
  for pair in
    select * from (values
      ('a', 'b', array['a_owner', 'a_admin', 'a_officer', 'a_deputy', 'a_agent1', 'a_agent2', 'a_viewer',
                       'd_owner', 'd_member', 'm_officer1', 'm_officer3', 'nobody']),
      ('b', 'a', array['b_owner', 'b_admin', 'b_officer', 'b_deputy', 'b_agent1', 'b_agent2', 'b_viewer',
                       'd2_owner', 'm_officer2', 'nobody'])
    ) as v (mine, other, people)
  loop
    for t in select table_name from tests.public_tables loop
      col := tests.org_col(t);

      -- Columns the API role may insert, and one it may update.
      select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
      from information_schema.columns
      where table_schema = 'public' and table_name = t
        and has_column_privilege('authenticated', 'public.' || quote_ident(t), column_name, 'insert');
      select quote_ident(column_name) into upd
      from information_schema.columns
      where table_schema = 'public' and table_name = t
        and has_column_privilege('authenticated', 'public.' || quote_ident(t), column_name, 'update')
      order by ordinal_position limit 1;

      select s.body || jsonb_build_object('id', gen_random_uuid()) into body
      from tests.sample s where s.table_name = t and s.org = pair.other;

      foreach person in array pair.people loop
        perform tests.login(person);

        perform tests.ok(
          tests.rows(format('select 1 from public.%I where %I = %L', t, col, tests.id(pair.other))) = 0,
          format('%s: %s selects no rows of organisation %s', t, person, pair.other));

        if cols is not null then
          perform tests.throws(
            format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, %L::jsonb)', t, cols, cols, t, body),
            format('%s: %s cannot insert into organisation %s', t, person, pair.other),
            '42501,IL002,IL003,IL004');
        end if;

        if upd is not null then
          perform tests.ok(
            tests.affected(format('update public.%I set %s = %s where %I = %L', t, upd, upd, col, tests.id(pair.other))) = 0,
            format('%s: %s updates no rows of organisation %s', t, person, pair.other));
        end if;

        if has_table_privilege('authenticated', 'public.' || quote_ident(t), 'delete') then
          perform tests.ok(
            tests.affected(format('delete from public.%I where %I = %L', t, col, tests.id(pair.other))) = 0,
            format('%s: %s deletes no rows of organisation %s', t, person, pair.other));
        end if;

        perform tests.logout();
      end loop;

      -- Someone with no session at all.
      perform tests.become('anon');
      perform tests.throws(format('select 1 from public.%I limit 1', t), t || ': anon cannot select', '42501');
      perform tests.logout();

      -- The officer does see their own organisation.
      perform tests.login(pair.mine || '_officer');
      perform tests.ok(
        tests.rows(format('select 1 from public.%I where %I = %L', t, col, tests.id(pair.mine))) > 0,
        format('%s: the officer of %s sees its rows', t, pair.mine));
      perform tests.logout();

      -- Nothing changed underneath.
      execute format('select count(*) from public.%I where %I = $1', t, col) into n using tests.id(pair.other);
      perform tests.ok(
        n = (select rc.n from tests.row_count rc where rc.table_name = t and rc.org = pair.other),
        format('%s: organisation %s still has the same rows', t, pair.other));
    end loop;
  end loop;
end
$$;

-- A table with no row-level security must fail the suite. Prove the check
-- bites: create one, look for it the same way, and roll back.
do $$
declare
  found boolean;
begin
  -- Created by the migration role, so Supabase's default grants apply to it.
  perform tests.become('postgres');
  create table public.zz_forgotten (id uuid primary key, org_id uuid);
  perform tests.logout();
  select not c.relrowsecurity or not c.relforcerowsecurity into found
  from tests.public_tables pt
  join pg_class c on c.oid = ('public.' || quote_ident(pt.table_name))::regclass
  where pt.table_name = 'zz_forgotten';
  perform tests.ok(found, 'a new table without row-level security is found by the loop');
  perform tests.ok(
    not has_table_privilege('authenticated', 'public.zz_forgotten', 'select')
    and not has_table_privilege('anon', 'public.zz_forgotten', 'select'),
    'a new table starts with no privileges for anon and authenticated');
  drop table public.zz_forgotten;
end
$$;
