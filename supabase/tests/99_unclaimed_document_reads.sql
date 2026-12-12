-- The platform's reads of an unclaimed officer approval document in the
-- access log (leftovers pass, 11 December 2026;
-- supabase/migrations/20261211281500_unclaimed_document_reads.sql). Only the
-- server writes one, only for a platform owner or admin reading from the
-- platform organisation, only a path of the organisation's own officer
-- document folder, with nothing else named. The row is append-only like every
-- access log row.

do $$
declare
  a uuid := tests.id('a');
  b uuid := tests.id('b');
  p uuid := tests.id('p');
  letter text := 'uploads/' || tests.id('a')::text || '/officer/' || repeat('ab', 32) || '.pdf';
begin
  perform tests.login('p_admin', 'aal2');
  perform tests.throws(
    format('insert into public.access_log (org_id, stored_path, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, letter, tests.id('p_admin'), p),
    'a platform admin signed in may not log the read themselves', '42501');
  perform tests.logout();

  perform tests.login('a_officer', 'aal2');
  perform tests.throws(
    format('insert into public.access_log (org_id, stored_path, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, letter, tests.id('a_officer'), a),
    'an officer of the organisation may not log one either', '42501');
  perform tests.logout();

  perform tests.become('service_role');
  perform tests.lives(
    format('insert into public.access_log (org_id, stored_path, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, letter, tests.id('p_admin'), p),
    'the server logs a platform admin opening an unclaimed letter');
  perform tests.ok(tests.rows(format('select 1 from public.access_log where org_id = %L and stored_path = %L and file_id is null', a, letter)) = 1, 'the row names the path read');
  perform tests.throws(
    format('insert into public.access_log (org_id, stored_path, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, letter, tests.id('a_officer'), a),
    'not for a reader outside the platform team, even from the server', 'IL002');
  perform tests.throws(
    format('insert into public.access_log (org_id, stored_path, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', b, letter, tests.id('p_admin'), p),
    'not a path of another organisation''s folder', '23514');
  perform tests.throws(
    format('insert into public.access_log (org_id, stored_path, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L)', a, 'uploads/' || a::text || '/party/' || repeat('ab', 32) || '.pdf', tests.id('p_admin'), p),
    'not a path outside the officer document folder', '23514');
  perform tests.throws(
    format('insert into public.access_log (org_id, stored_path, subject_type, viewer_user_id, viewer_org_id) values (%L, %L, ''report'', %L, %L)', a, letter, tests.id('p_admin'), p),
    'a stored path stands alone', '23514');
  perform tests.throws(
    format('insert into public.access_log (org_id, viewer_user_id, viewer_org_id) values (%L, %L, %L)', a, tests.id('p_admin'), p),
    'a row still names what was read', '23514');
  perform tests.throws(
    format('update public.access_log set stored_path = null where stored_path = %L', letter),
    'the read is never rewritten', 'IL001');
  perform tests.throws(
    format('delete from public.access_log where stored_path = %L', letter),
    'nor removed', 'IL001');
  perform tests.logout();
end
$$;
