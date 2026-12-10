-- Team pass review: a read only organisation can still read, so a read is
-- still logged. getContext lets a read only organisation's people read files
-- and download the inspection pack, and the guarded store keeps access_log
-- open while read only (guardAccountRecords in
-- apps/compliance/src/server/account-store.ts). The database must agree:
-- a read's access_log row is taken while read only and refused while
-- suspended (nobody there reads). Rolled back at the end.

begin;

do $$
declare
  a uuid := tests.id('a');
begin
  perform tests.logout();
  perform app.write_event(a, 'organisation', a, 'organisation.read_only', 'system:platform', 'Demo state change', '{}', false);
  perform tests.login('a_officer');
  perform tests.lives(
    format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file3'), tests.id('a_officer'), a),
    'the officer of a read only organisation logs a read of its inspection pack');
  -- Writing anything else is still refused.
  perform tests.throws(format('update public.parties set display_name = %L where id = %L', 'Demo Changed', tests.id('a.buyer1')), 'the officer of a read only organisation changes a party', 'ILT02');
  perform tests.logout();

  perform app.write_event(a, 'organisation', a, 'organisation.suspended', 'system:platform', 'Demo state change', '{}', false);
  perform tests.login('a_officer');
  perform tests.throws(
    format('insert into public.access_log (org_id, file_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, tests.id('a.file3'), tests.id('a_officer'), a),
    'the officer of a suspended organisation logs a read', 'ILT02');
  perform tests.logout();
end
$$;

select 'ok' as team_review;

rollback;
