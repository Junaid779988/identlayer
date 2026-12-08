-- Test helpers. Tests only, never a migration.
--
-- Every test is a DO block that signs in as a test user, runs statements and
-- calls tests.ok() or tests.throws(). A failed assertion raises an exception,
-- which stops the run. Passed assertions are counted in a sequence, which
-- keeps its value whatever happens to the transaction.

create schema tests;
grant usage on schema tests to public;

create sequence tests.passed;
grant usage on sequence tests.passed to public;

-- Stable ids from readable names.
create function tests.id(p_name text) returns uuid
language sql immutable
as $$ select md5('identlayer-test:' || p_name)::uuid $$;

-- Sign in as a test user through the API role, as PostgREST would: role
-- authenticated plus the JWT claims Supabase Auth issues. Lasts until the end
-- of the transaction, or until tests.logout().
create function tests.login(p_user text, p_aal text default 'aal2') returns void
language plpgsql
as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', tests.id(p_user), 'role', 'authenticated', 'aal', p_aal)::text,
    true
  );
end
$$;

-- Become one of the database roles with no signed-in user: anon,
-- service_role, or postgres (the table owner).
create function tests.become(p_role text) returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', p_role, true);
end
$$;

-- Back to the superuser the test run connected as.
create function tests.logout() returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'none', true);
end
$$;

create function tests.ok(p_condition boolean, p_label text) returns void
language plpgsql
as $$
begin
  if p_condition is not true then
    raise exception 'FAILED: % (as %)', p_label, current_user;
  end if;
  perform nextval('tests.passed');
end
$$;

-- Number of rows a query returns for the current role.
create function tests.rows(p_sql text) returns bigint
language plpgsql
as $$
declare
  n bigint;
begin
  execute 'select count(*) from (' || p_sql || ') q' into n;
  return n;
end
$$;

-- Number of rows a statement changes for the current role.
create function tests.affected(p_sql text) returns bigint
language plpgsql
as $$
declare
  n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end
$$;

-- The statement must fail. p_expect, when given, is a list of acceptable
-- SQLSTATE codes separated by commas. Whatever the statement did is rolled
-- back.
create function tests.throws(p_sql text, p_label text, p_expect text default null) returns void
language plpgsql
as $$
declare
  failed boolean := false;
  state text;
  message text;
begin
  begin
    execute p_sql;
  exception when others then
    failed := true;
    get stacked diagnostics state = returned_sqlstate, message = message_text;
  end;
  if not failed then
    raise exception 'FAILED: % (as %): the statement succeeded', p_label, current_user;
  end if;
  if p_expect is not null and not (state = any (string_to_array(p_expect, ','))) then
    raise exception 'FAILED: % (as %): expected SQLSTATE %, got % (%)', p_label, current_user, p_expect, state, message;
  end if;
  perform nextval('tests.passed');
end
$$;

-- The statement must succeed.
create function tests.lives(p_sql text, p_label text) returns void
language plpgsql
as $$
declare
  state text;
  message text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics state = returned_sqlstate, message = message_text;
    raise exception 'FAILED: % (as %): % %', p_label, current_user, state, message;
  end;
  perform nextval('tests.passed');
end
$$;

grant execute on all functions in schema tests to public;
