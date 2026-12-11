-- The owner's ZIP is for the owner's own pack, for every role (shares
-- leftovers pass, 11 December 2026;
-- supabase/migrations/20261211241000_owner_zip_own_pack_every_role.sql).
-- Before, row-level security (files_insert, app.is_own_pack) held the owner's
-- own session to it, but the service role writing in the owner's name
-- (created_by) and a database administrator's session were let through by
-- app.files_pack_by_decider. A person who decides now is not changed.
--
-- Fixture brokerage a (02_fixture.sql): a_owner, its owner, who does not
-- decide; a_officer, the officer the accepted approval names.
-- Rolled back at the end.

begin;

do $$
declare
  a uuid := tests.id('a');
  insert_sql text := 'insert into public.files (id, org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values (%L, %L, %L, %L, %L, ''{"version":1}'', %L, ''x/1'', %L)';
begin
  perform tests.ok(not app.decides_for(a, tests.id('a_owner')), 'the owner of a does not decide for it');
  perform tests.ok(app.decides_for(a, tests.id('a_officer')), 'the officer of a decides for it');

  -- Packs: two by the officer, two by the owner, in their own sessions.
  perform tests.login('a_officer', 'aal2');
  perform tests.lives(format(insert_sql, tests.id('oz.officerpack1'), a, 'inspection_pack', 'organisation', a, tests.hash('oz.op1'), tests.id('a_officer')), 'the officer writes a pack');
  perform tests.lives(format(insert_sql, tests.id('oz.officerpack2'), a, 'inspection_pack', 'organisation', a, tests.hash('oz.op2'), tests.id('a_officer')), 'and another');
  perform tests.login('a_owner', 'aal2');
  perform tests.lives(format(insert_sql, tests.id('oz.ownerpack1'), a, 'inspection_pack', 'organisation', a, tests.hash('oz.wp1'), tests.id('a_owner')), 'the owner writes a pack');
  perform tests.lives(format(insert_sql, tests.id('oz.ownerpack2'), a, 'inspection_pack', 'organisation', a, tests.hash('oz.wp2'), tests.id('a_owner')), 'and another');
  perform tests.logout();

  -- The service role, in the owner's name.
  perform tests.become('service_role');
  perform tests.throws(format(insert_sql, tests.id('oz.z1'), a, 'inspection_pack_zip', 'file', tests.id('oz.officerpack1'), tests.hash('oz.z1'), tests.id('a_owner')),
    'the service role cannot write the owner''s ZIP of an officer''s pack', 'IL002');
  perform tests.lives(format(insert_sql, tests.id('oz.z2'), a, 'inspection_pack_zip', 'file', tests.id('oz.ownerpack1'), tests.hash('oz.z2'), tests.id('a_owner')),
    'the service role writes the owner''s ZIP of the owner''s own pack');
  -- In the officer's name, any pack, the owner's included.
  perform tests.lives(format(insert_sql, tests.id('oz.z3'), a, 'inspection_pack_zip', 'file', tests.id('oz.ownerpack2'), tests.hash('oz.z3'), tests.id('a_officer')),
    'the service role writes the officer''s ZIP of the owner''s pack');
  perform tests.logout();

  -- A database administrator's session (no signed-in person): the trigger
  -- reads created_by, so the same rule holds.
  perform tests.throws(format(insert_sql, tests.id('oz.z4'), a, 'inspection_pack_zip', 'file', tests.id('oz.officerpack2'), tests.hash('oz.z4'), tests.id('a_owner')),
    'nor in a database administrator''s session', 'IL002');

  -- The owner's own session is still refused by the policy, as before.
  perform tests.login('a_owner', 'aal2');
  perform tests.throws(format(insert_sql, tests.id('oz.z5'), a, 'inspection_pack_zip', 'file', tests.id('oz.officerpack2'), tests.hash('oz.z5'), tests.id('a_owner')),
    'the owner''s own session cannot either', '42501');
  perform tests.logout();

  perform tests.ok((select count(*) from public.files where org_id = a and kind = 'inspection_pack_zip' and id in (tests.id('oz.z1'), tests.id('oz.z4'), tests.id('oz.z5'))) = 0,
    'no refused ZIP is on record');
  perform tests.ok((select count(*) from public.files where org_id = a and kind = 'inspection_pack_zip' and subject_id = tests.id('oz.officerpack2')) = 0,
    'the officer''s pack has no ZIP, so its download is not taken away');
end
$$;

rollback;
