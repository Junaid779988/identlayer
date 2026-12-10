-- Team pass (20261210260000_team_invitations_and_org_states.sql):
--  - a suspended or read only organisation refuses writes by its own members
--    and assigned managed officers through the Data API, on every table but the append-only events, and
--    takes them again once reinstated; the server is not refused;
--  - nobody signed in writes the state events;
--  - an organisation row written by a signed-in person leaves an event;
--  - app.invitations: closed to everyone signed in, a seat lock, one change
--    per row, never deleted.
-- Rolled back at the end.

begin;

do $$
declare
  a uuid := tests.id('a');
  b uuid := tests.id('b');
  st text;
  p text;
  before_count bigint;
begin
  foreach st in array array['organisation.read_only', 'organisation.suspended'] loop
    perform tests.logout();
    perform app.write_event(a, 'organisation', a, st, 'system:platform', 'Demo state change', '{}', false);

    -- Members of a, whatever their role, cannot write.
    perform tests.login('a_owner');
    perform tests.throws(format('update public.organisations set name = %L where id = %L', 'Demo Realty Renamed', a), 'the owner renames a held organisation (' || st || ')', 'ILT02');
    perform tests.throws(format('update public.organisations set settings = %L::jsonb where id = %L', '{"linkLifetimeHours":48}', a), 'the owner changes settings of a held organisation (' || st || ')', 'ILT02');
    perform tests.throws(format('delete from public.memberships where id = %L', tests.id('a_viewer.m')), 'the owner removes a member of a held organisation (' || st || ')', 'ILT02');
    perform tests.logout();
    perform tests.login('a_agent1');
    perform tests.throws(
      format('insert into public.parties (id, org_id, kind, display_name, created_by) values (%L, %L, %L, %L, %L)', tests.id('a.held-party'), a, 'individual', 'Demo Held Party', tests.id('a_agent1')),
      'an agent adds a party to a held organisation (' || st || ')', 'ILT02');
    perform tests.throws(format('update public.deals set price_aed = 1 where id = %L', tests.id('a.deal1')), 'an agent changes their deal in a held organisation (' || st || ')', 'ILT02');
    perform tests.logout();
    perform tests.login('a_officer');
    perform tests.throws(format('update public.parties set display_name = %L where id = %L', 'Demo Changed', tests.id('a.buyer1')), 'the officer changes a party of a held organisation (' || st || ')', 'ILT02');
    -- The evidence chain stays open: a view of a held organisation's file is still recorded.
    perform tests.lives(
      format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, %L, %L, %L, %L, %L, %L)',
        a, 'organisation', a, 'organisation.details_viewed', tests.id('a_officer'), 'Demo view', repeat('a', 64)),
      'the officer still appends an ordinary event in a held organisation (' || st || ')');
    perform tests.logout();
    -- The managed officer assigned to a is refused too.
    perform tests.login('m_officer1');
    perform tests.throws(format('update public.parties set display_name = %L where id = %L', 'Demo Changed', tests.id('a.buyer1')), 'the managed officer changes a party of a held client (' || st || ')', 'ILT02,42501');
    perform tests.logout();

    -- The other brokerage is untouched.
    perform tests.login('b_owner');
    perform tests.lives(format('update public.organisations set licensing_authority = %L where id = %L', 'Demo authority two', b), 'the owner of b still writes (' || st || ')');
    perform tests.logout();

    -- The server is not refused (buyer links, the platform's own records).
    perform tests.become('service_role');
    perform tests.lives(format('update public.parties set display_name = %L where id = %L', 'Demo Buyer One', tests.id('a.buyer1')), 'the server writes a party of a held organisation (' || st || ')');
    perform tests.logout();

    -- Reinstated: writes again.
    perform app.write_event(a, 'organisation', a, 'organisation.reinstated', 'system:platform', 'Demo state change', '{}', false);
    perform tests.login('a_agent1');
    perform tests.lives(format('update public.deals set price_aed = 2500001 where id = %L', tests.id('a.deal1')), 'an agent changes their deal once reinstated (' || st || ')');
    perform tests.logout();
  end loop;

  -- Nobody signed in writes a state event, not even the owner of an active organisation.
  foreach p in array array['a_owner', 'a_officer', 'b_owner'] loop
    perform tests.login(p);
    perform tests.throws(
      format('insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash) values (%L, %L, %L, %L, %L, %L, %L)',
        case when p = 'b_owner' then b else a end, 'organisation', case when p = 'b_owner' then b else a end, 'organisation.reinstated', tests.id(p), 'Demo reinstate', repeat('a', 64)),
      p || ' writes organisation.reinstated', '42501');
    perform tests.logout();
  end loop;

  -- A settings change through the Data API leaves an event made by the database.
  select count(*) into before_count from public.events where org_id = a and kind = 'organisation.record_written';
  perform tests.login('a_owner');
  perform tests.lives(format('update public.organisations set settings = %L::jsonb where id = %L', '{"linkLifetimeHours":72}', a), 'the owner changes settings through the Data API');
  perform tests.logout();
  perform tests.ok((select count(*) from public.events where org_id = a and kind = 'organisation.record_written') = before_count + 1, 'the settings change left one event');
  perform tests.ok((select summary from public.events where org_id = a and kind = 'organisation.record_written' order by seq desc limit 1) = 'Organisation record changed: settings', 'naming the column');
  perform tests.ok((select actor from public.events where org_id = a and kind = 'organisation.record_written' order by seq desc limit 1) = tests.id('a_owner')::text, 'and the person');
  perform tests.login('a_admin');
  perform tests.lives(format('update public.organisations set branding = %L::jsonb, name = %L where id = %L', '{"accentColour":"#0A6B5E"}', 'Demo Realty', a), 'the admin changes branding through the Data API');
  perform tests.logout();
  perform tests.ok((select summary from public.events where org_id = a and kind = 'organisation.record_written' order by seq desc limit 1) = 'Organisation record changed: branding', 'an unchanged name is not named');
  -- The server's own writes leave none.
  select count(*) into before_count from public.events where org_id = a and kind = 'organisation.record_written';
  perform tests.become('service_role');
  perform tests.lives(format('update public.organisations set settings = %L::jsonb where id = %L', '{}', a), 'the server changes settings');
  perform tests.logout();
  perform tests.ok((select count(*) from public.events where org_id = a and kind = 'organisation.record_written') = before_count, 'the server''s write leaves no record_written event');
end
$$;

-- Invitations.
do $$
declare
  a uuid := tests.id('a');
  p text;
  members bigint;
begin
  foreach p in array array['a_owner', 'a_admin', 'b_owner', 'p_admin', 'nobody'] loop
    perform tests.login(p);
    perform tests.throws('select 1 from app.invitations', p || ' reads app.invitations', '42501');
    perform tests.throws(
      format('insert into app.invitations (id, org_id, email_hash, role, token_hash, invited_by, expires_at) values (%L, %L, %L, %L, %L, %L, now() + interval %L)',
        gen_random_uuid(), a, repeat('b', 64), 'agent', repeat('c', 64), tests.id(p), '1 day'),
      p || ' writes an invitation', '42501');
    perform tests.logout();
  end loop;

  select count(*) into members from public.memberships where org_id = a;
  perform tests.become('service_role');
  -- One seat left: the first takes it, the second is refused.
  perform tests.lives(format('insert into app.invitations (id, org_id, email_hash, role, token_hash, invited_by, seat_limit, expires_at) values (%L, %L, %L, %L, %L, %L, %s, now() + interval %L)',
    tests.id('inv1'), a, repeat('1', 64), 'agent', repeat('a', 64), tests.id('a_owner'), members + 1, '14 days'), 'the server invites into the last seat');
  perform tests.throws(format('insert into app.invitations (id, org_id, email_hash, role, token_hash, invited_by, seat_limit, expires_at) values (%L, %L, %L, %L, %L, %L, %s, now() + interval %L)',
    tests.id('inv2'), a, repeat('2', 64), 'agent', repeat('b', 64), tests.id('a_owner'), members + 1, '14 days'), 'a second invitation for the same seat', 'ILT01');
  -- One pending invitation per address.
  perform tests.throws(format('insert into app.invitations (id, org_id, email_hash, role, token_hash, invited_by, expires_at) values (%L, %L, %L, %L, %L, %L, now() + interval %L)',
    tests.id('inv3'), a, repeat('1', 64), 'viewer', repeat('d', 64), tests.id('a_owner'), '14 days'), 'a second pending invitation to the same address', '23505');
  -- Officer roles are never invited.
  perform tests.throws(format('insert into app.invitations (id, org_id, email_hash, role, token_hash, invited_by, expires_at) values (%L, %L, %L, %L, %L, %L, now() + interval %L)',
    tests.id('inv4'), a, repeat('4', 64), 'officer', repeat('e', 64), tests.id('a_owner'), '14 days'), 'an invitation as officer', '23514');
  -- Withdrawn: the seat is free again.
  perform tests.lives(format('update app.invitations set status = %L, closed_by = %L where id = %L', 'withdrawn', tests.id('a_owner'), tests.id('inv1')), 'the invitation is withdrawn');
  perform tests.ok((select closed_at is not null from app.invitations where id = tests.id('inv1')), 'its close is stamped');
  perform tests.lives(format('insert into app.invitations (id, org_id, email_hash, role, token_hash, invited_by, seat_limit, expires_at) values (%L, %L, %L, %L, %L, %L, %s, now() + interval %L)',
    tests.id('inv2'), a, repeat('2', 64), 'agent', repeat('b', 64), tests.id('a_owner'), members + 1, '14 days'), 'the freed seat is taken by another');
  -- One change only, and nothing else changes.
  perform tests.throws(format('update app.invitations set status = %L where id = %L', 'accepted', tests.id('inv1')), 'a withdrawn invitation accepted', 'IL001');
  perform tests.throws(format('update app.invitations set role = %L where id = %L', 'admin', tests.id('inv2')), 'the role of an invitation changed', 'IL001');
  perform tests.throws(format('update app.invitations set expires_at = now() + interval %L where id = %L', '30 days', tests.id('inv2')), 'an invitation made to last longer', 'IL001');
  perform tests.throws(format('update app.invitations set status = %L where id = %L', 'expired', tests.id('inv2')), 'an invitation marked expired before its time', 'IL001');
  perform tests.throws(format('delete from app.invitations where id = %L', tests.id('inv2')), 'an invitation deleted', 'IL001,42501');
  perform tests.lives(format('update app.invitations set status = %L, closed_by = %L where id = %L', 'accepted', tests.id('a_agent1'), tests.id('inv2')), 'the invitation is accepted');
  perform tests.throws(format('update app.invitations set status = %L where id = %L', 'withdrawn', tests.id('inv2')), 'an accepted invitation withdrawn', 'IL001');
  perform tests.logout();
end
$$;

select 'ok' as team_invitations_and_states;

rollback;
