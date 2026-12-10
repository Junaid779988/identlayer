-- Private storage (20261210201100_private_storage.sql) and the API's own
-- records (20261210201000_api_records.sql), as a signed-in person would reach
-- them with their own access token. Rolled back at the end.

begin;

do $$
declare
  a uuid := tests.id('a');
  b uuid := tests.id('b');
  officer_file text := 'uploads/' || tests.id('a') || '/' || tests.id('a.buyer1') || '/' || repeat('1', 64) || '.pdf';
  pack_file text := 'inspection-zips/' || tests.id('a') || '/' || repeat('2', 64) || '/inspection.zip';
  record_file text := 'files/' || tests.id('a') || '/' || repeat('3', 64) || '/deal.json';
  p text;
begin
  perform tests.ok((select bool_and(not public) from storage.buckets where id in ('identlayer-officer', 'identlayer-records')), 'both buckets are private');
  perform tests.ok((select count(*) from storage.buckets where id in ('identlayer-officer', 'identlayer-records')) = 2, 'both buckets exist');

  insert into storage.objects (bucket_id, name) values
    ('identlayer-officer', officer_file),
    ('identlayer-officer', pack_file),
    ('identlayer-records', record_file),
    ('identlayer-officer', 'uploads/not-an-org/x.pdf');

  -- Officer material: officers, deputy officers and the named managed officer of a.
  foreach p in array array['a_officer', 'a_deputy', 'm_officer1'] loop
    perform tests.login(p);
    perform tests.ok(tests.rows(format('select 1 from storage.objects where name in (%L, %L)', officer_file, pack_file)) = 2, p || ' reads the officer material of a');
    perform tests.ok(tests.rows(format('select 1 from storage.objects where name = %L', record_file)) = 1, p || ' reads the records of a');
    perform tests.logout();
  end loop;
  -- The owner reads the records, never officer material.
  perform tests.login('a_owner');
  perform tests.ok(tests.rows(format('select 1 from storage.objects where name = %L', record_file)) = 1, 'the owner reads the records of a');
  perform tests.ok(tests.rows(format('select 1 from storage.objects where bucket_id = %L', 'identlayer-officer')) = 0, 'and no officer material');
  perform tests.logout();
  -- Nobody else reads anything of a.
  foreach p in array array['a_admin', 'a_agent1', 'a_agent2', 'a_viewer', 'b_officer', 'b_owner', 'd_owner', 'd_member', 'p_admin', 'nobody'] loop
    perform tests.login(p);
    perform tests.ok(tests.rows(format('select 1 from storage.objects where name like %L', '%' || a || '%')) = 0, p || ' reads no file of a');
    perform tests.logout();
  end loop;
  -- Before the second factor, the officer reads nothing.
  perform tests.login('a_officer', 'aal1');
  perform tests.ok(tests.rows('select 1 from storage.objects') = 0, 'an officer without the second factor reads no file');
  perform tests.logout();
  -- A path without an organisation is nobody's.
  perform tests.login('a_officer');
  perform tests.ok(tests.rows('select 1 from storage.objects where name like ''uploads/not-an-org/%''') = 0, 'a path with no organisation is read by nobody');
  perform tests.logout();
  perform tests.become('anon');
  perform tests.ok(tests.rows('select 1 from storage.objects') = 0, 'anon reads no file');
  perform tests.logout();

  -- Nobody signed in writes a file, changes one or removes one.
  foreach p in array array['a_officer', 'a_owner', 'a_agent1'] loop
    perform tests.login(p);
    perform tests.throws(
      format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'identlayer-officer', 'uploads/' || a || '/planted.pdf'),
      p || ' cannot upload', '42501');
    perform tests.ok(tests.affected(format('update storage.objects set name = name || %L where name = %L', '.x', officer_file)) = 0, p || ' changes no file');
    perform tests.ok(tests.affected(format('delete from storage.objects where name = %L', record_file)) = 0, p || ' removes no file');
    perform tests.logout();
  end loop;
  perform tests.ok((select count(*) from storage.objects where name in (officer_file, pack_file, record_file)) = 3, 'every file is still there');

  -- The ledger of checksums: closed to everyone signed in, append-only for every role.
  insert into private_files.objects (bucket, path, sha256, size) values ('identlayer-officer', officer_file, repeat('1', 64), 10);
  foreach p in array array['a_officer', 'a_owner'] loop
    perform tests.login(p);
    perform tests.throws('select 1 from private_files.objects', p || ' cannot read the ledger', '42501');
    perform tests.logout();
  end loop;
  perform tests.become('service_role');
  perform tests.ok(tests.rows('select 1 from private_files.objects') = 1, 'the server reads the ledger');
  perform tests.throws(format('update private_files.objects set sha256 = %L', repeat('9', 64)), 'the server cannot change a checksum', '42501,IL001');
  perform tests.throws(format('insert into private_files.objects (bucket, path, sha256, size) values (%L, %L, %L, 1)', 'identlayer-officer', officer_file, repeat('9', 64)),
    'nor record a second checksum for the same file', '23505');
  perform tests.throws(format('insert into private_files.objects (bucket, path, sha256, size) values (%L, %L, %L, 1)', 'identlayer-officer', '../x', repeat('9', 64)),
    'nor a path that climbs out', '23514');
  perform tests.logout();
  perform tests.become('postgres');
  perform tests.throws('delete from private_files.objects', 'not even the owner removes a checksum', 'IL001');
  perform tests.throws(format('update private_files.objects set size = 11'), 'or changes one', 'IL001');
  perform tests.logout();

  -- The API's own records: closed to everyone signed in and to anon.
  foreach p in array array['a_owner', 'a_admin', 'a_officer', 'a_agent1'] loop
    perform tests.login(p);
    perform tests.throws('select 1 from api_records.keys', p || ' cannot read API keys', '42501');
    perform tests.throws('select 1 from api_records.webhook_endpoints', p || ' cannot read webhook secrets', '42501');
    perform tests.throws('select 1 from api_records.requests', p || ' cannot read the request log', '42501');
    perform tests.logout();
  end loop;
  perform tests.become('anon');
  perform tests.throws('select 1 from api_records.keys', 'anon cannot read API keys', '42501');
  perform tests.logout();
  perform tests.ok(not has_schema_privilege('authenticated', 'api_records', 'usage') and not has_schema_privilege('anon', 'api_records', 'usage'),
    'no signed-in or anonymous role may use the API schema');
  perform tests.ok(not has_schema_privilege('authenticated', 'private_files', 'usage') and not has_schema_privilege('anon', 'private_files', 'usage'),
    'nor the ledger''s schema');
  perform tests.ok(
    (select bool_and(c.relrowsecurity and c.relforcerowsecurity) from pg_class c where c.relnamespace in ('api_records'::regnamespace, 'private_files'::regnamespace) and c.relkind = 'r'),
    'every table of both schemas has row-level security on and forced');

  -- A request log line stays as written, for the service role and the owner.
  insert into api_records.keys (id, org_id, name, prefix, hash, scopes, mode, created_by)
  values (tests.id('a.key1'), a, 'Demo CRM', 'il_test_demo', repeat('a', 64), '{deals:read}', 'test', tests.id('a_owner')::text);
  insert into api_records.requests (org_id, key_id, key_prefix, method, route, status, request_id)
  values (a, tests.id('a.key1'), 'il_test_demo', 'GET', '/v1/deals', 200, 'req_demo');
  perform tests.become('postgres');
  perform tests.throws('update api_records.requests set status = 500', 'the owner cannot change the request log', 'IL001');
  perform tests.throws('delete from api_records.requests', 'or remove a line', 'IL001');
  perform tests.throws(format('update api_records.keys set org_id = %L', b), 'a key cannot move to another organisation', 'IL004');
  perform tests.logout();
end
$$;

rollback;
