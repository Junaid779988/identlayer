-- identlayer: deals the public API starts (bound store coverage of the API,
-- 10 December 2026).
--
-- The API (M14, docs/API.md) acts as one agent-level client of a brokerage,
-- `system:api` (API_CLIENT_USER_ID in packages/core/src/platform/api-keys.ts):
-- a deal it starts carries it as its agent, so the API reads its own deals
-- and an agent's deals stay closed to it, and the other way round. Nobody
-- signs in as it, so it has no row in auth.users and no membership. On
-- Postgres every deal the API started failed: agent_user_id is a uuid that
-- must name a working member (deals_agent_guard, IL004). Found by running the
-- API on the Postgres store
-- (apps/compliance/src/server/auth/bound-api-reuse.postgres.test.ts).
--
-- Such a deal now has no agent row and is marked as the API client's:
--  - `api_client` is true exactly when agent_user_id is null, for every role
--    (a check), so no deal is left without an agent by mistake, and a deal
--    the API started cannot be handed to a person or the other way round;
--  - nobody signed in may set it: `authenticated` holds insert and update
--    rights on named columns only (20261208100300_row_level_security.sql),
--    and this column is not one of them. Only the server, through the API's
--    own context, writes one;
--  - the agent policies compare agent_user_id with the person, so no agent
--    reads a deal the API started. Officers read it as any other deal.
-- The Postgres store reads such a deal's agent as `system:api`.

alter table public.deals add column api_client boolean not null default false;
alter table public.deals alter column agent_user_id drop not null;
alter table public.deals add constraint deals_agent_or_api_client
  check ((agent_user_id is null) = api_client);

-- The agent on a deal is a working member of the organisation, unless the
-- deal is the API client's (the check above).
create or replace function app.deals_agent_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.agent_user_id is null then
    return new;
  end if;
  if not exists (
    select 1 from public.memberships m
    where m.org_id = new.org_id and m.user_id = new.agent_user_id and m.role <> 'viewer'
  ) and not app.is_officer_user(new.org_id, new.agent_user_id, false) then
    raise exception 'The agent on a deal must be a member of the organisation' using errcode = 'IL004';
  end if;
  return new;
end
$$;
