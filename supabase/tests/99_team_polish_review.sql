-- Review of the team polish pass (10 December 2026,
-- 20261210284000_team_polish_review.sql):
--  - an owner may name an officer or deputy through the Data API (onboarding),
--    but may not then turn that row into an admin, agent or viewer: that would
--    add a member with neither an invitation nor a seat (open question 153);
--  - an invitation is written only for a sender who may send it now: an owner,
--    or an admin for an agent or viewer (only the owner appoints admins, the
--    hardening migration's memberships policies). A sender demoted or removed
--    in the same moment can no longer leave a waiting invitation behind.
-- Rolled back at the end.

begin;

do $$
declare
  a uuid := tests.id('a');
  b uuid := tests.id('b');
begin
  -- An officer or deputy named directly cannot be turned into another role.
  perform tests.login('a_owner');
  perform tests.lives(
    format('insert into public.memberships (id, org_id, user_id, role, mfa_required) values (%L, %L, %L, %L, true)', tests.id('rev.dep.m'), a, tests.id('nobody'), 'deputy_officer'),
    'the owner names a deputy officer (onboarding)');
  perform tests.throws(
    format('update public.memberships set role = %L where id = %L', 'agent', tests.id('rev.dep.m')),
    'the owner cannot turn a named deputy into an agent', 'IL001');
  perform tests.throws(
    format('update public.memberships set role = %L where id = %L', 'admin', tests.id('rev.dep.m')),
    'the owner cannot turn a named deputy into an admin', 'IL001');
  perform tests.throws(
    format('update public.memberships set role = %L where id = %L', 'viewer', tests.id('a_officer.m')),
    'the owner cannot turn the officer into a viewer', 'IL001');
  perform tests.lives(
    format('update public.memberships set role = %L where id = %L', 'officer', tests.id('rev.dep.m')),
    'moving between officer and deputy still works');
  perform tests.lives(
    format('update public.memberships set role = %L, mfa_required = true where id = %L', 'admin', tests.id('a_agent1.m')),
    'the owner still changes an agent to admin');
  perform tests.logout();
  perform tests.ok((select role = 'officer' from public.memberships where id = tests.id('rev.dep.m')), 'the named row is still an officer role');

  -- Invitations: only a sender who may send it now.
  perform tests.become('service_role');
  perform tests.throws(
    format('insert into app.invitations (id, org_id, email_hash, role, token_hash, invited_by, expires_at) values (%L, %L, %L, %L, %L, %L, now() + interval ''7 days'')',
      tests.id('rev.inv.agent'), a, repeat('5', 64), 'agent', repeat('e', 64), tests.id('a_agent2')::text),
    'an agent''s invitation is refused', '42501');
  perform tests.throws(
    format('insert into app.invitations (id, org_id, email_hash, role, token_hash, invited_by, expires_at) values (%L, %L, %L, %L, %L, %L, now() + interval ''7 days'')',
      tests.id('rev.inv.other'), a, repeat('6', 64), 'agent', repeat('f', 64), tests.id('b_owner')::text),
    'the owner of another organisation cannot send one here', '42501');
  perform tests.throws(
    format('insert into app.invitations (id, org_id, email_hash, role, token_hash, invited_by, expires_at) values (%L, %L, %L, %L, %L, %L, now() + interval ''7 days'')',
      tests.id('rev.inv.adminadmin'), b, repeat('7', 64), 'admin', repeat('9', 64), tests.id('b_admin')::text),
    'an admin cannot invite an admin', '42501');
  perform tests.lives(
    format('insert into app.invitations (id, org_id, email_hash, role, token_hash, invited_by, expires_at) values (%L, %L, %L, %L, %L, %L, now() + interval ''7 days'')',
      tests.id('rev.inv.adminagent'), b, repeat('8', 64), 'agent', repeat('0', 64), tests.id('b_admin')::text),
    'an admin invites an agent');
  perform tests.lives(
    format('insert into app.invitations (id, org_id, email_hash, role, token_hash, invited_by, expires_at) values (%L, %L, %L, %L, %L, %L, now() + interval ''7 days'')',
      tests.id('rev.inv.owneradmin'), b, repeat('a', 64), 'admin', repeat('1', 63) || '2', tests.id('b_owner')::text),
    'the owner invites an admin');
  perform tests.lives(
    format('insert into app.invitations (id, org_id, email_hash, role, token_hash, invited_by, expires_at) values (%L, %L, %L, %L, %L, %L, now() + interval ''7 days'')',
      tests.id('rev.inv.system'), b, repeat('b', 64), 'viewer', repeat('1', 63) || '3', 'system:onboarding'),
    'the server may still send one in its own name');
  perform tests.logout();
end
$$;

select 'ok' as team_polish_review;

rollback;
