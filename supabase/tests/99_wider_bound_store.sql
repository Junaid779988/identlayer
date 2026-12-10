-- Bound store coverage (9 December 2026)
-- (supabase/migrations/20261209150000_inspection_pack_zip_kind.sql,
--  20261209150100_bound_store_coverage.sql):
--   1. an inspection pack's ZIP is about a pack of the same organisation and
--      is read only by those who read reports;
--   2. a buyer file's PDF and a pack's ZIP cannot name a file of the other kind;
--   3. nobody signed in writes a screening row or the plan, as before.

-- 1. The ZIP of a pack --------------------------------------------------------

do $$
declare
  a uuid := tests.id('a');
  pack uuid := tests.id('a.file3');
  zip_sql text := format(
    'insert into public.files (id, org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, %L, ''inspection_pack_zip'', ''file'', %L, ''{"version":1}'', %L, ''zips/a/1'', %L)',
    tests.id('a.zip1'), a, pack, tests.hash('zip1'), tests.id('a_officer'));
  who text;
begin
  -- Everyone but an officer or the owner here (the owner since
  -- 20261210270000_owner_inspection_pack.sql, tested in
  -- 99_owner_inspection_pack.sql), and an officer before the second factor,
  -- is refused.
  foreach who in array array['a_admin', 'a_agent1', 'a_viewer', 'b_officer', 'd_owner', 'p_admin'] loop
    perform tests.login(who, 'aal2');
    perform tests.throws(replace(zip_sql, tests.id('a_officer')::text, tests.id(who)::text), who || ' cannot write a pack ZIP', '42501');
  end loop;
  perform tests.login('a_officer', 'aal1');
  perform tests.throws(zip_sql, 'an officer at aal1 cannot write a pack ZIP', '42501');

  perform tests.login('a_officer', 'aal2');
  perform tests.lives(zip_sql, 'the officer writes the ZIP of a pack');

  -- Read by those who read reports, by nobody else.
  foreach who in array array['a_officer', 'a_deputy', 'a_owner'] loop
    perform tests.login(who, 'aal2');
    perform tests.ok(tests.rows(format('select 1 from public.files where id = %L', tests.id('a.zip1'))) = 1, who || ' reads the pack ZIP');
  end loop;
  foreach who in array array['a_admin', 'a_agent1', 'a_viewer', 'b_officer', 'd_owner', 'd_member', 'p_admin'] loop
    perform tests.login(who, 'aal2');
    perform tests.ok(tests.rows(format('select 1 from public.files where id = %L', tests.id('a.zip1'))) = 0, who || ' does not read the pack ZIP');
  end loop;
  perform tests.login('a_officer', 'aal1');
  perform tests.ok(tests.rows(format('select 1 from public.files where id = %L', tests.id('a.zip1'))) = 0, 'an officer at aal1 does not read the pack ZIP');

  -- Append-only like every issued file.
  perform tests.become('service_role');
  perform tests.throws(format('delete from public.files where id = %L', tests.id('a.zip1')), 'the service role cannot delete a pack ZIP');
  perform tests.throws(format('update public.files set storage_path = ''x'' where id = %L', tests.id('a.zip1')), 'the service role cannot change a pack ZIP');
  perform tests.logout();
end
$$;

-- 2. A rendition names a file of the kind it renders ---------------------------

do $$
declare
  a uuid := tests.id('a');
  insert_sql text := 'insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, %L, %L, %L, ''{"version":1}'', %L, ''x/1'', %L)';
begin
  perform tests.login('a_officer', 'aal2');
  perform tests.throws(format(insert_sql, a, 'buyer_file_pdf', 'file', tests.id('a.file3'), tests.hash('r1'), tests.id('a_officer')), 'a buyer file PDF cannot be about a pack', 'IL004');
  perform tests.throws(format(insert_sql, a, 'inspection_pack_zip', 'file', tests.id('a.file1'), tests.hash('r2'), tests.id('a_officer')), 'a pack ZIP cannot be about a buyer file', 'IL004');
  perform tests.throws(format(insert_sql, a, 'inspection_pack_zip', 'file', tests.id('b.file3'), tests.hash('r3'), tests.id('a_officer')), 'a pack ZIP cannot be about another organisation''s pack', 'IL004');
  perform tests.throws(format(insert_sql, a, 'inspection_pack_zip', 'organisation', a, tests.hash('r4'), tests.id('a_officer')), 'a pack ZIP is about a file', '23514');
  perform tests.throws(format(insert_sql, a, 'buyer_file', 'file', tests.id('a.file1'), tests.hash('r5'), tests.id('a_officer')), 'a buyer file is not about a file', '23514');
  perform tests.lives(format(insert_sql, a, 'buyer_file_pdf', 'file', tests.id('a.file1'), tests.hash('r6'), tests.id('a_officer')), 'a buyer file PDF about a buyer file still works');
  -- The service role is held to the same rule.
  perform tests.become('service_role');
  perform tests.throws(format(insert_sql, a, 'inspection_pack_zip', 'file', tests.id('a.file1'), tests.hash('r7'), tests.id('a_officer')), 'the service role cannot point a pack ZIP at a buyer file', 'IL004');
  perform tests.logout();
end
$$;

-- 3. Unchanged: screenings and the plan are the server's -----------------------

do $$
declare
  who text;
begin
  foreach who in array array['a_officer', 'a_deputy', 'a_owner', 'a_agent1', 'm_officer1'] loop
    perform tests.login(who, 'aal2');
    perform tests.throws(
      format('insert into public.screenings (org_id, party_id, list_id, list_version_hash, result) values (%L, %L, ''demo'', %L, ''clear'')', tests.id('a'), tests.id('a.buyer1'), tests.hash('s1')),
      who || ' cannot write a screening', '42501');
    perform tests.throws(format('update public.organisations set plan = ''brokerage'' where id = %L', tests.id('a')), who || ' cannot set the plan', '42501');
  end loop;
  perform tests.logout();
end
$$;
