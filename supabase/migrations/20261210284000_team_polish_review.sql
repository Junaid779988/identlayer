-- identlayer: review of the team polish pass (10 December 2026).
--
-- 1. An officer or deputy row stays an officer role for signed-in people.
--    20261210281000_team_invitations_polish.sql left the owner one direct
--    membership insert, an officer or deputy officer (onboarding), so that
--    admins, agents and viewers join only by invitation (open question 153).
--    But memberships_update still let the owner change that row's role, so
--    "insert as deputy, then update to agent" added a member with neither an
--    invitation nor a seat. Signed in, a row whose role is officer or
--    deputy_officer can now only move between those two; the server (service
--    role) is unchanged. The app never changes an officer's role from the
--    workspace (changeable() in apps/compliance/src/server/usecases/workspaceTeam.ts).
--
-- 2. An invitation is written only for a sender who may send it at that
--    moment. app.memberships_withdraw_invitations withdraws a sender's
--    waiting invitations when they leave or lose the right to invite, but an
--    invitation inserted in the same moment, by a request that read the
--    sender's role before the change, was not yet there to withdraw. The
--    insert now reads the sender's membership with a share lock: a role
--    change waits for the invitation to commit (and then withdraws it), or
--    the invitation waits for the change and is refused. The rule is the
--    memberships policies' (20261208100400_hardening.sql, section 3): the
--    owner sends any invitable role, an admin an agent or viewer only, since
--    only the owner appoints admins. A sender named `system:...` is the
--    server's own and is not checked.

-- ---------------------------------------------------------------------------
-- 1. Officer roles stay officer roles for signed-in people
-- ---------------------------------------------------------------------------

create function app.memberships_officer_role_kept() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and old.role in ('officer', 'deputy_officer')
     and new.role not in ('officer', 'deputy_officer') then
    raise exception 'An officer or deputy officer is not given another role here; people join as admin, agent or viewer by invitation' using errcode = 'IL001';
  end if;
  return new;
end
$$;

revoke execute on function app.memberships_officer_role_kept() from public, anon, authenticated;

create trigger memberships_officer_role_kept
  before update on public.memberships
  for each row execute function app.memberships_officer_role_kept();
alter table public.memberships enable always trigger memberships_officer_role_kept;

-- ---------------------------------------------------------------------------
-- 2. The sender may send it now
-- ---------------------------------------------------------------------------

create function app.invitations_sender_may_invite() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  sender_role public.membership_role;
begin
  if new.invited_by ~ '^system:' then
    return new;
  end if;
  select m.role into sender_role
    from public.memberships m
   where m.org_id = new.org_id and m.user_id = new.invited_by::uuid
     and m.role in ('owner', 'admin')
   for share;
  if sender_role is null or (sender_role = 'admin' and new.role not in ('agent', 'viewer')) then
    raise exception 'The sender may not send this invitation' using errcode = '42501';
  end if;
  return new;
end
$$;

revoke execute on function app.invitations_sender_may_invite() from public, anon, authenticated, service_role;

-- Named to run before invitations_seat_lock (triggers of one event fire in name order).
create trigger invitations_a_sender_may_invite
  before insert on app.invitations
  for each row execute function app.invitations_sender_may_invite();
alter table app.invitations enable always trigger invitations_a_sender_may_invite;
