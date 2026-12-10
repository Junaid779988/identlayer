-- Emergency access reads (supabase/migrations/20261209140000_emergency_access_reads.sql)
-- and one live grant per person per organisation
-- (supabase/migrations/20261210100000_one_live_emergency_grant.sql).
--
--   1. A read is logged under a grant only by its holder, from a platform
--      organisation they are owner or admin of, while the grant is live, for
--      every role, the service role included.
--   2. Nobody signed in writes an emergency_access.* event, or any event
--      about a grant: only the grant's own trigger does.
--   3. Reads under a grant are seen by the organisation's officer, deputy
--      officer, owner and named managed officer, and by the reader. Not by
--      its admin, agents or viewers, not by another brokerage, and not by
--      another platform admin, even one holding a live grant of their own.
--   4. A second grant overlapping a live one of the same person for the same
--      organisation is refused (23P01), for every role.
--
-- Uses the fixture's live grants a.emergency and b.emergency, held by
-- p_admin2 for an hour (02_fixture.sql). A grant counts from the statement
-- after its insert, so each grant made here is inserted in a statement of
-- its own, inside a transaction that is rolled back.

-- ---------------------------------------------------------------------------
-- 1. Who may log a read under a grant, and when
-- ---------------------------------------------------------------------------

do $$
declare
  a uuid := tests.id('a');
  b uuid := tests.id('b');
  p uuid := tests.id('p');
  ins text := 'insert into public.access_log (org_id, emergency_access_id, subject_type, subject_id, viewer_user_id, viewer_org_id) values (%L, %L, %L, %L, %L, %L)';
begin
  -- The holder, signed in past the second factor, logs their own read.
  perform tests.login('p_admin2', 'aal2');
  perform tests.lives(format(ins, a, tests.id('a.emergency'), 'report', tests.id('a.report1'), tests.id('p_admin2'), p),
    'the holder of a live grant logs a read under it');
  perform tests.throws(format(ins, a, tests.id('a.emergency'), 'report', tests.id('a.report1'), tests.id('p_admin'), p),
    'the holder cannot log a read in a colleague''s name', '42501');
  perform tests.throws(format(ins, b, tests.id('a.emergency'), 'report', tests.id('b.report1'), tests.id('p_admin2'), p),
    'nor log a read of another organisation under this grant', '42501,23503,IL002');
  perform tests.logout();

  perform tests.login('p_admin2', 'aal1');
  perform tests.throws(format(ins, a, tests.id('a.emergency'), 'report', tests.id('a.report1'), tests.id('p_admin2'), p),
    'the holder without their second factor logs nothing', '42501');
  perform tests.logout();

  -- A colleague with no grant, and people of the organisation, cannot log under it.
  perform tests.login('p_admin', 'aal2');
  perform tests.throws(format(ins, a, tests.id('a.emergency'), 'report', tests.id('a.report1'), tests.id('p_admin'), p),
    'another platform admin cannot log a read under a colleague''s grant', '42501,IL002');
  perform tests.logout();
  perform tests.login('a_officer', 'aal2');
  perform tests.throws(format(ins, a, tests.id('a.emergency'), 'report', tests.id('a.report1'), tests.id('a_officer'), a),
    'the organisation''s officer cannot log a read under emergency access', '42501');
  perform tests.logout();

  -- The service role is bound by the same rule (row-level security does not apply to it; the trigger does).
  perform tests.become('service_role');
  perform tests.lives(format(ins, a, tests.id('a.emergency'), 'event_list', null, tests.id('p_admin2'), p),
    'the service role logs a read for the holder of a live grant');
  perform tests.throws(format(ins, a, tests.id('a.emergency'), 'report', tests.id('a.report1'), tests.id('p_admin'), p),
    'the service role cannot log a read under a grant in someone else''s name', 'IL002');
  perform tests.throws(format(ins, a, tests.id('a.emergency'), 'report', tests.id('a.report1'), tests.id('p_admin2'), a),
    'nor in the name of an organisation that is not the platform', 'IL002');
  perform tests.throws(format(ins, b, tests.id('a.emergency'), 'report', tests.id('b.report1'), tests.id('p_admin2'), p),
    'nor of another organisation under this grant', '23503,IL002');
  perform tests.logout();
end
$$;

-- A grant that has ended logs nothing more, for any role. Its own statement,
-- then a wait past its end.
begin;
select tests.login('p_admin', 'aal2');
insert into public.emergency_access (id, org_id, platform_user_id, reason, expires_at)
values (tests.id('b.emergency.short'), tests.id('b'), tests.id('p_admin'), 'Demo owner asked us to check a stuck filing', now() + interval '1 second');
select tests.lives(
  format('insert into public.access_log (org_id, emergency_access_id, subject_type, subject_id, viewer_user_id, viewer_org_id) values (%L, %L, ''report_list'', null, %L, %L)',
    tests.id('b'), tests.id('b.emergency.short'), tests.id('p_admin'), tests.id('p')),
  'a read is logged while the short grant is live');
select pg_sleep(1.2);
select tests.throws(
  format('insert into public.access_log (org_id, emergency_access_id, subject_type, subject_id, viewer_user_id, viewer_org_id) values (%L, %L, ''report_list'', null, %L, %L)',
    tests.id('b'), tests.id('b.emergency.short'), tests.id('p_admin'), tests.id('p')),
  'the holder logs nothing under a grant that has ended', '42501,IL002');
select tests.become('service_role');
select tests.throws(
  format('insert into public.access_log (org_id, emergency_access_id, subject_type, subject_id, viewer_user_id, viewer_org_id) values (%L, %L, ''report_list'', null, %L, %L)',
    tests.id('b'), tests.id('b.emergency.short'), tests.id('p_admin'), tests.id('p')),
  'nor does the service role', 'IL002');
select tests.logout();
rollback;

-- ---------------------------------------------------------------------------
-- 2. Nobody signed in writes an event about emergency access
-- ---------------------------------------------------------------------------

do $$
declare
  a uuid := tests.id('a');
  who text;
  ins text := 'insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values (%L, %L, %L, %L, %L, ''Emergency access granted to a platform admin'', %L, true)';
begin
  foreach who in array array['a_officer', 'a_deputy', 'a_owner', 'a_admin', 'p_admin', 'p_admin2'] loop
    perform tests.login(who, 'aal2');
    perform tests.throws(format(ins, a, 'emergency_access', tests.id('a.emergency'), 'emergency_access.granted', tests.id(who), tests.hash('forged-' || who)),
      who || ' cannot write an emergency_access.granted event', '42501');
    perform tests.throws(format(ins, a, 'organisation', a, 'emergency_access.ended', tests.id(who), tests.hash('forged-kind-' || who)),
      who || ' cannot write any emergency_access.* event', '42501');
    perform tests.throws(format(ins, a, 'emergency_access', tests.id('a.emergency'), 'note.added', tests.id(who), tests.hash('forged-subject-' || who)),
      who || ' cannot write an event about a grant under another kind', '42501');
    perform tests.logout();
  end loop;
  -- The grant's own trigger wrote exactly one granted event for the fixture's grant.
  perform tests.ok(
    (select count(*) from public.events where org_id = a and kind = 'emergency_access.granted' and subject_id = tests.id('a.emergency')) = 1,
    'the fixture''s grant has its one granted event, written by the trigger');
end
$$;

-- ---------------------------------------------------------------------------
-- 3. Who sees the reads made under a grant
-- ---------------------------------------------------------------------------

do $$
declare
  a uuid := tests.id('a');
  who text;
  reads text := format('select 1 from public.access_log where org_id = %L and emergency_access_id = %L', tests.id('a'), tests.id('a.emergency'));
  total bigint;
begin
  select count(*) into total from public.access_log where org_id = a and emergency_access_id = tests.id('a.emergency');
  perform tests.ok(total >= 2, 'the reads logged above are on record');

  foreach who in array array['a_officer', 'a_deputy', 'a_owner', 'm_officer1', 'p_admin2'] loop
    perform tests.login(who, 'aal2');
    perform tests.ok(tests.rows(reads) = total, who || ' sees every read under the grant');
    perform tests.logout();
  end loop;

  foreach who in array array['a_admin', 'a_agent1', 'a_agent2', 'a_viewer', 'b_officer', 'b_owner', 'm_officer2', 'd_owner', 'p_admin', 'nobody'] loop
    perform tests.login(who, 'aal2');
    perform tests.ok(tests.rows(reads) = 0, who || ' sees no read under the grant');
    perform tests.logout();
  end loop;
end
$$;

-- Another platform admin holding a live grant of their own for the same
-- organisation still sees none of a colleague's reads there.
begin;
select tests.login('p_admin', 'aal2');
insert into public.emergency_access (id, org_id, platform_user_id, reason, expires_at)
values (tests.id('a.emergency.p_admin.own'), tests.id('a'), tests.id('p_admin'), 'Demo owner asked us to check a stuck filing', now() + interval '1 hour');
select tests.ok(tests.rows(format('select 1 from public.reports where org_id = %L', tests.id('a'))) > 0,
  'with their own live grant the other platform admin reads the organisation''s reports');
select tests.ok(tests.rows(format('select 1 from public.access_log where org_id = %L and emergency_access_id = %L', tests.id('a'), tests.id('a.emergency'))) = 0,
  'and still sees none of a colleague''s reads under the colleague''s grant');
select tests.logout();
rollback;

-- ---------------------------------------------------------------------------
-- 4. One live grant per person per organisation
-- ---------------------------------------------------------------------------

do $$
declare
  a uuid := tests.id('a');
  ins text := 'insert into public.emergency_access (org_id, platform_user_id, reason, expires_at) values (%L, %L, ''Demo owner asked us to check a stuck filing'', now() + interval %L)';
begin
  perform tests.ok(
    exists (select 1 from pg_constraint where conname = 'emergency_access_one_live_grant' and contype = 'x'),
    'emergency_access carries the exclusion constraint');

  perform tests.login('p_admin2', 'aal2');
  perform tests.throws(format(ins, a, tests.id('p_admin2'), '1 hour'),
    'the holder of a live grant cannot take a second one for the same organisation', '23P01');
  perform tests.throws(format(ins, a, tests.id('p_admin2'), '24 hours'),
    'not even a longer one', '23P01');
  perform tests.logout();

  perform tests.become('service_role');
  perform tests.throws(format(ins, a, tests.id('p_admin2'), '1 hour'),
    'the service role cannot write a second live grant for them either', '23P01');
  perform tests.logout();

  perform tests.throws(format(ins, a, tests.id('p_admin2'), '1 hour'),
    'nor can the superuser', '23P01');

  perform tests.ok(
    (select count(*) from public.emergency_access where org_id = a and platform_user_id = tests.id('p_admin2') and expires_at > now()) = 1,
    'the holder still has exactly one live grant for the organisation');
end
$$;

-- A colleague, and the same person for another organisation, are not held back.
begin;
select tests.login('p_admin2', 'aal2');
select tests.lives(
  format('insert into public.emergency_access (org_id, platform_user_id, reason, expires_at) values (%L, %L, ''Demo owner asked us to check a stuck filing'', now() + interval ''1 hour'')', tests.id('d'), tests.id('p_admin2')),
  'the same platform admin takes a grant for another organisation');
select tests.logout();
select tests.login('p_admin', 'aal2');
select tests.lives(
  format('insert into public.emergency_access (org_id, platform_user_id, reason, expires_at) values (%L, %L, ''Demo owner asked us to check a stuck filing'', now() + interval ''1 hour'')', tests.id('a'), tests.id('p_admin')),
  'a colleague takes a grant for the same organisation');
select tests.logout();
rollback;
