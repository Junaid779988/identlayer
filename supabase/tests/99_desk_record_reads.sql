-- The managed desk reads its own record (20261210180000_desk_record_reads.sql).
-- A desk line is an officer-only event on the managed service's chain. Its
-- officers, deputy officers and owner read it, as callerSeesOfficerOnly in
-- packages/core says; nobody outside the managed service does, and a desk
-- officer still reads no officer-only event of a client they are not
-- assigned to.

do $$
declare
  m uuid := tests.id('m');
  a uuid := tests.id('a');
  line uuid := tests.id('m.desk_line');
  p text;
begin
  perform tests.become('service_role');
  insert into public.events (id, org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only)
  values (line, m, 'client', a, 'desk.course_saved', tests.id('m_officer1')::text, 'Training course saved through the desk', repeat('0', 64), true);
  perform tests.logout();

  foreach p in array array['m_officer1', 'm_officer2', 'm_officer3', 'm_owner'] loop
    perform tests.login(p);
    perform tests.ok(tests.rows(format('select 1 from public.events where id = %L', line)) = 1,
      p || ' reads the desk line on the managed service''s own record');
    perform tests.logout();
  end loop;

  perform tests.login('m_officer1', 'aal1');
  perform tests.ok(tests.rows(format('select 1 from public.events where id = %L', line)) = 0,
    'a desk officer without a second factor reads no desk line');
  perform tests.logout();

  foreach p in array array['a_owner', 'a_officer', 'a_agent1', 'a_admin', 'b_officer', 'd_owner', 'p_admin', 'nobody'] loop
    perform tests.login(p);
    perform tests.ok(tests.rows(format('select 1 from public.events where org_id = %L', m)) = 0,
      p || ' reads no event of the managed service');
    perform tests.ok(tests.rows(format('select 1 from public.event_timeline(%L)', m)) = 0,
      p || ' and no line of its timeline');
    perform tests.logout();
  end loop;

  -- The wider read is of the desk's own record only: m_officer2 is assigned to b, not to a.
  perform tests.login('m_officer2');
  perform tests.ok(tests.rows(format('select 1 from public.events where org_id = %L', a)) = 0,
    'a desk officer reads no event of a client they are not assigned to');
  perform tests.logout();
end
$$;
