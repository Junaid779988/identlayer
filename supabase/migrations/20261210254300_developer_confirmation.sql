-- Hardening (10 December 2026): a developer that signed itself up is not
-- offered a buyer file until the platform team confirms it (open question
-- 144), now refused by the database too.
--
-- Anyone can sign up as a developer under any name, a real developer's
-- included, and a buyer file holds the buyer's identity. Since the workspace
-- review the app neither offers nor accepts a share to a developer whose
-- organisation was made by sign-up (its `organisation.created` event has the
-- actor `system:sign_up`, SIGN_UP_ACTOR in apps/compliance/src/server/
-- system-account.ts). A share written straight through the Data API by a
-- brokerage officer was still accepted. Now:
--
--   - the platform team confirms such a developer from /admin/developers:
--     the server appends `organisation.developer_confirmed` on the
--     developer's own chain, its actor the platform owner or admin who
--     confirmed it, with `platform.developer_confirmed` on the platform's
--     chain, in one transaction (confirmDeveloper in the system port);
--   - one confirmation per developer (a unique index, so two at the same
--     moment give one);
--   - a share to a developer made by sign-up is refused (IL002) unless its
--     chain holds a confirmation whose actor is an owner or admin of a
--     platform organisation. A developer's own owner can append events to
--     its chain as themselves (events_insert), so an event they wrote
--     themselves never counts as a confirmation, and is refused anyway:
--     the actor of a confirmation must be a platform owner or admin.

-- (actor_user_id is a generated column, not yet set in a before trigger.)
-- Only a platform owner or admin can be the actor of a confirmation, whoever
-- writes the row, so a developer's own owner cannot write one ahead of the
-- platform team and take the one place the unique index leaves.
create function app.developer_confirmation_by_platform() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.kind = 'organisation.developer_confirmed' and not exists (
    select 1 from public.memberships m
    join public.organisations p on p.id = m.org_id and p.type = 'platform'
    where m.user_id::text = new.actor and m.role in ('owner', 'admin')
  ) then
    raise exception 'Only the platform team confirms a developer' using errcode = 'IL002';
  end if;
  return new;
end
$$;
revoke execute on function app.developer_confirmation_by_platform() from public, anon, authenticated, service_role;

create trigger events_developer_confirmation_by_platform before insert on public.events
  for each row when (new.kind = 'organisation.developer_confirmed')
  execute function app.developer_confirmation_by_platform();
alter table public.events enable always trigger events_developer_confirmation_by_platform;

create unique index events_developer_confirmed_once on public.events (org_id)
  where kind = 'organisation.developer_confirmed';

create function app.developer_confirmed(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select
    not exists (
      select 1 from public.events e
      where e.org_id = p_org and e.kind = 'organisation.created' and e.actor = 'system:sign_up'
    )
    or exists (
      select 1
      from public.events e
      join public.memberships m on m.user_id = e.actor_user_id and m.role in ('owner', 'admin')
      join public.organisations p on p.id = m.org_id and p.type = 'platform'
      where e.org_id = p_org and e.kind = 'organisation.developer_confirmed'
    )
$$;
-- Only the share trigger below (security definer) and the server ask. A
-- signed-in caller has no reason to ask whether any organisation, theirs or
-- another, was confirmed, so the API cannot call it (97_attack_catalogue).
revoke execute on function app.developer_confirmed(uuid) from public, anon, authenticated;
grant execute on function app.developer_confirmed(uuid) to service_role;

create function app.shares_developer_confirmed() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select o.type from public.organisations o where o.id = new.to_org_id) = 'developer'
     and not app.developer_confirmed(new.to_org_id) then
    raise exception 'This developer has not been confirmed by the platform team' using errcode = 'IL002';
  end if;
  return null;
end
$$;
revoke execute on function app.shares_developer_confirmed() from public, anon, authenticated, service_role;

-- An after trigger, like the other share guards (20261209100000_store_alignment.sql).
create trigger shares_developer_confirmed after insert on public.shares
  for each row execute function app.shares_developer_confirmed();
alter table public.shares enable always trigger shares_developer_confirmed;
