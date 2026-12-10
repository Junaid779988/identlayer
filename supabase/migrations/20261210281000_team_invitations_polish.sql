-- identlayer: team invitations polish and expected payment methods written
-- once for everyone (team polish pass, 10 December 2026).
--
-- 1. Memberships through the Data API (open question 153). Until now an owner
--    could insert an admin, agent or viewer membership straight through the
--    Data API, and an admin an agent or viewer one. That skipped both the
--    invitation (the hashed address and single-use token, app.invitations)
--    and the seat count that app.invitations_seat_lock holds. Question 153's
--    review named two ways to close it; this takes the first: a signed-in
--    person may insert a membership only as the owner naming an officer or
--    deputy officer (onboarding names the officer this way, the bound
--    store's insert in src/server/usecases/onboarding.ts). Everyone else joins
--    by accepting an invitation, which the server writes as the service role
--    (acceptInvitation in apps/compliance/src/server/system-account.ts).
--    Updates and deletes keep their policies.
--
-- 2. An invitation is withdrawn when the person who sent it leaves the
--    organisation or loses the right to invite (owner or admin; requireInviter
--    in apps/compliance/src/server/usecases/invitations.ts). A trigger on
--    memberships closes their pending invitations as withdrawn by
--    system:database and writes member.invitation_withdrawn for each, in the
--    same transaction as the membership change, whoever made it (the app, the
--    Data API, the service role). The local store does the same
--    (packages/core/src/platform/local-store.ts). Invitations already waiting
--    from someone who is no longer an owner or admin are withdrawn once here.
--
-- 3. Expected payment methods (20261210261600_expected_payment_methods.sql)
--    were written once for signed-in people by the column grant, but the
--    service role could still rewrite them. The baseline RE-076 compares
--    against is now refused a change by everyone, as the local store does.

-- ---------------------------------------------------------------------------
-- 1. Membership inserts through the Data API
-- ---------------------------------------------------------------------------

drop policy memberships_insert on public.memberships;

create policy memberships_insert on public.memberships
  for insert to authenticated
  with check (
    app.has_org_role(org_id, array['owner']::public.membership_role[])
    and role in ('officer', 'deputy_officer')
  );

-- ---------------------------------------------------------------------------
-- 2. Invitations of a sender who leaves or loses the right to invite
-- ---------------------------------------------------------------------------

-- Withdraws every pending invitation `p_user` sent in `p_org` that has not run
-- out, with one event each. `p_reason` is 'sender_left' or 'sender_role_changed'.
create function app.withdraw_invitations_of_sender(p_org uuid, p_user uuid, p_reason text) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    update app.invitations
       set status = 'withdrawn', closed_by = 'system:database'
     where org_id = p_org and invited_by = p_user::text and status = 'pending' and expires_at > clock_timestamp()
    returning id, role
  loop
    perform app.write_event(
      p_org, 'invitation', r.id, 'member.invitation_withdrawn', 'system:database',
      'Invitation withdrawn: ' || r.role::text,
      '{"reason":"' || p_reason || '","role":"' || r.role::text || '"}',
      false
    );
    n := n + 1;
  end loop;
  return n;
end
$$;

revoke execute on function app.withdraw_invitations_of_sender(uuid, uuid, text) from public, anon, authenticated, service_role;

create function app.memberships_withdraw_invitations() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.role not in ('owner', 'admin') then
    return null;
  end if;
  if tg_op = 'DELETE' then
    perform app.withdraw_invitations_of_sender(old.org_id, old.user_id, 'sender_left');
  elsif new.org_id is distinct from old.org_id or new.user_id is distinct from old.user_id then
    perform app.withdraw_invitations_of_sender(old.org_id, old.user_id, 'sender_left');
  elsif new.role not in ('owner', 'admin') then
    perform app.withdraw_invitations_of_sender(old.org_id, old.user_id, 'sender_role_changed');
  end if;
  return null;
end
$$;

revoke execute on function app.memberships_withdraw_invitations() from public, anon, authenticated;

create trigger memberships_withdraw_invitations
  after update or delete on public.memberships
  for each row execute function app.memberships_withdraw_invitations();
alter table public.memberships enable always trigger memberships_withdraw_invitations;

-- Once, for invitations already waiting from someone who has left or is no
-- longer an owner or admin there.
do $$
declare
  s record;
begin
  for s in
    select distinct i.org_id, i.invited_by
      from app.invitations i
     where i.status = 'pending'
       and i.expires_at > clock_timestamp()
       and i.invited_by ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  loop
    if not exists (select 1 from public.memberships m where m.org_id = s.org_id and m.user_id = s.invited_by::uuid) then
      perform app.withdraw_invitations_of_sender(s.org_id, s.invited_by::uuid, 'sender_left');
    elsif not exists (select 1 from public.memberships m where m.org_id = s.org_id and m.user_id = s.invited_by::uuid and m.role in ('owner', 'admin')) then
      perform app.withdraw_invitations_of_sender(s.org_id, s.invited_by::uuid, 'sender_role_changed');
    end if;
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- 3. Expected payment methods: written once, for everyone
-- ---------------------------------------------------------------------------

create function app.deals_expected_payment_methods_once() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.expected_payment_methods is distinct from old.expected_payment_methods then
    raise exception 'Expected payment methods are written once, when the deal starts' using errcode = 'IL001';
  end if;
  return new;
end
$$;

revoke execute on function app.deals_expected_payment_methods_once() from public, anon, authenticated;

create trigger deals_expected_payment_methods_once
  before update on public.deals
  for each row execute function app.deals_expected_payment_methods_once();
alter table public.deals enable always trigger deals_expected_payment_methods_once;
