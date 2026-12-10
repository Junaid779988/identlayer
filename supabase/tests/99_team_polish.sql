-- Team polish pass (20261210281000_team_invitations_polish.sql):
--  - an invitation is withdrawn, with an event, when its sender leaves the
--    organisation or is no longer an owner or admin there; others wait on;
--  - nobody signed in adds an admin, agent or viewer membership through the
--    Data API (open question 153): they join by invitation; the owner still
--    names an officer or deputy (onboarding);
--  - expected payment methods are refused a change by everyone, the server too.
-- Rolled back at the end.

begin;

do $$
declare
  a uuid := tests.id('a');
  b uuid := tests.id('b');
  inv text;
begin
  perform tests.logout();
  insert into app.invitations (id, org_id, email_hash, role, token_hash, invited_by, expires_at) values
    (tests.id('inv.admin1'), a, repeat('1', 64), 'agent', repeat('a', 64), tests.id('a_admin')::text, now() + interval '7 days'),
    (tests.id('inv.admin2'), a, repeat('2', 64), 'viewer', repeat('b', 64), tests.id('a_admin')::text, now() + interval '7 days'),
    (tests.id('inv.owner'), a, repeat('3', 64), 'agent', repeat('c', 64), tests.id('a_owner')::text, now() + interval '7 days'),
    (tests.id('inv.b_admin'), b, repeat('4', 64), 'agent', repeat('d', 64), tests.id('b_admin')::text, now() + interval '7 days');

  -- The owner moves the admin to agent: the admin's invitations are withdrawn.
  perform tests.login('a_owner');
  perform tests.lives(format('update public.memberships set role = %L where id = %L', 'agent', tests.id('a_admin.m')), 'the owner makes the admin an agent');
  perform tests.logout();
  foreach inv in array array['inv.admin1', 'inv.admin2'] loop
    perform tests.ok(
      (select status = 'withdrawn' and closed_by = 'system:database' from app.invitations where id = tests.id(inv)),
      inv || ' is withdrawn when its sender loses the right to invite');
    perform tests.ok(
      (select count(*) from public.events where org_id = a and subject_type = 'invitation' and subject_id = tests.id(inv)
         and kind = 'member.invitation_withdrawn' and actor = 'system:database') = 1,
      inv || ' has one withdrawal event');
  end loop;
  perform tests.ok((select status = 'pending' from app.invitations where id = tests.id('inv.owner')), 'the owner''s own invitation still waits');

  -- A change that keeps the right to invite withdraws nothing.
  perform tests.login('a_owner');
  perform tests.lives(format('update public.memberships set mfa_required = true where id = %L', tests.id('a_agent2.m')), 'an unrelated change');
  perform tests.logout();
  perform tests.ok((select status = 'pending' from app.invitations where id = tests.id('inv.owner')), 'still waiting after an unrelated change');

  -- The admin of b leaves (removed by the server): their invitation goes too.
  perform tests.become('service_role');
  perform tests.lives(format('delete from public.memberships where id = %L', tests.id('b_admin.m')), 'the server removes the admin of b');
  perform tests.logout();
  perform tests.ok((select status = 'withdrawn' from app.invitations where id = tests.id('inv.b_admin')), 'an invitation is withdrawn when its sender leaves');
  perform tests.ok(
    (select count(*) from public.events where org_id = b and subject_id = tests.id('inv.b_admin') and kind = 'member.invitation_withdrawn') = 1,
    'with its event on the organisation''s chain');
  perform tests.ok(public.verify_event_chain(a) is null and public.verify_event_chain(b) is null, 'the chains still verify');

  -- Direct membership inserts (question 153).
  perform tests.login('a_owner');
  perform tests.throws(
    format('insert into public.memberships (org_id, user_id, role, mfa_required) values (%L, %L, %L, false)', a, tests.id('nobody'), 'viewer'),
    'the owner cannot add a viewer through the Data API', '42501');
  perform tests.throws(
    format('insert into public.memberships (org_id, user_id, role, mfa_required) values (%L, %L, %L, true)', a, tests.id('nobody'), 'admin'),
    'the owner cannot add an admin through the Data API', '42501');
  perform tests.lives(
    format('insert into public.memberships (org_id, user_id, role, mfa_required) values (%L, %L, %L, true)', a, tests.id('nobody'), 'officer'),
    'the owner still names an officer (onboarding)');
  perform tests.logout();
  perform tests.login('b_owner');
  perform tests.throws(
    format('insert into public.memberships (org_id, user_id, role, mfa_required) values (%L, %L, %L, false)', b, tests.id('nobody'), 'agent'),
    'the owner of b cannot add an agent through the Data API', '42501');
  perform tests.logout();

  -- Expected payment methods: written once, for everyone.
  perform tests.become('service_role');
  perform tests.throws(
    format('update public.deals set expected_payment_methods = %L::text[] where id = %L', '{cash,bank_transfer}', tests.id('a.deal1')),
    'not even the server rewrites the expected payment methods', 'IL001');
  perform tests.lives(format('update public.deals set unit = %L where id = %L', '12', tests.id('a.deal1')), 'the server still changes the deal''s other facts');
  perform tests.logout();
end
$$;

select 'ok' as team_polish;

rollback;
