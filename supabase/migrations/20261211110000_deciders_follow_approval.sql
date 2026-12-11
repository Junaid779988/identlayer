-- identlayer: the database follows the decider rule (dbrule pass, 11 December
-- 2026). CLAUDE.md rule 1, "a named officer decides", enforced in the data
-- layer.
--
-- The app reads who may decide for an organisation through one rule, core
-- decidersOf (packages/core/src/platform/deciders.ts, where the rule and its
-- sources are written out: brief section 5; ER-087, ER-093, DG-083 and
-- DG-085 in ae.real_estate; questions 58, 282 and 283). The database did not:
-- app.can_decide (20261208100100_access_helpers.sql) and
-- app.is_officer_user (20261208100200_integrity.sql, redefined callers in
-- 20261208100400_hardening.sql, 20261209100000_store_alignment.sql and
-- 20261210140100_api_client_deals.sql) read memberships and desk assignments
-- only. A former officer, an officer whose newer upload waits for the
-- platform's check, or a desk officer the desk names but no accepted approval
-- names, could write a decision with their own access token through the Data
-- API, though the app refuses each of them (requireNamedOfficer).
--
-- Now both read the rule, stated as decidersOf states it:
--   1. only a brokerage has people who decide;
--   2. nobody decides unless the latest officer approval row (kind officer)
--      is accepted: approved_at is set (officerApprovalState and
--      officerMayDecide in packages/core/src/platform/account.ts). Before
--      the first acceptance, and while a newer upload waits or was
--      returned, the answer is nobody;
--   3. the person that accepted row names decides when they are an officer
--      (role officer) of the brokerage itself, or an officer (role officer)
--      at a managed service desk that names them as the client's officer;
--   4. every deputy officer (role deputy_officer) of the brokerage itself
--      decides, never without an accepted approval. A desk deputy never
--      decides for a client.
--
-- "Latest" is read as the app reads it (officerRowsInOrder in account.ts, on
-- the rows the Postgres store lists by created_at and then id): the row with
-- the latest created_at, read to the millisecond as the store reads it; on a
-- tie the platform's acceptance goes after the upload it accepts (its id is
-- app.officer_acceptance_id of the upload,
-- 20261210170000_one_waiting_officer_approval.sql), then the later
-- created_at, then the larger id.
--
-- Where the helpers are used, after this migration:
--   app.can_decide (the session's own person, with a second factor):
--     decisions_insert and match_decisions_insert
--       (20261208100300_row_level_security.sql), report_filings_insert
--       (20261209100000_store_alignment.sql), the rated programme record in
--       risk_assessments_insert (20261209130100_officer_records_and_recovery.sql),
--       and placing, lifting and exiting through a hold
--       (app.keep_hold_off_status, 20261210200000_hold_kept_from_status.sql).
--   app.is_officer_user(org, person, true) (whatever session writes, the
--     service role included): decisions_guard, match_decisions_guard and
--     report_filings_guard (IL002).
--   app.is_officer_user(org, person, false) is not a question about
--     deciding: deals_agent_guard asks whether the agent named on a deal
--     works for the organisation (a member, or an officer or desk officer
--     assigned to it). That reading is kept as it was, under its own name,
--     app.works_as_officer.
--
-- Nothing here changes who reads what. No table is added, and the evidence
-- tables stay append-only.

-- The person the latest officer approval row names, when that row is
-- accepted. Null when there is no row, or the latest is an upload that waits
-- for the platform's check or was returned (rule 2).
create function app.approved_officer(p_org uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select case when latest.approved_at is not null then latest.user_id end
  from (
    select r.user_id, r.approved_at
    from public.officer_approvals r
    where r.org_id = p_org
      and r.kind = 'officer'
    -- The app reads created_at to the millisecond (selectExpression in
    -- packages/db/src/tables.ts), so "the same time" is the same
    -- millisecond here too; within it the order the store lists rows in
    -- (created_at, then id) decides, as the index does in officerRowsInOrder.
    order by
      date_trunc('milliseconds', r.created_at) desc,
      -- An upload goes before its acceptance written at the same time.
      exists (
        select 1 from public.officer_approvals s
        where r.approved_at is null
          and s.org_id = r.org_id
          and s.kind = 'officer'
          and date_trunc('milliseconds', s.created_at) = date_trunc('milliseconds', r.created_at)
          and s.approved_at is not null
          and s.id = app.officer_acceptance_id(r.id)
      ),
      r.created_at desc,
      r.id desc
    limit 1
  ) latest
$$;

comment on function app.approved_officer(uuid) is
  'The person the latest officer approval names when it is accepted, else null (officerApprovalState in packages/core/src/platform/account.ts).';

-- Whether a person may decide for the organisation now, whatever session is
-- asking: core decidersOf (packages/core/src/platform/deciders.ts), rules 1
-- to 4 above.
create function app.decides_for(p_org uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  with approved as (select app.approved_officer(p_org) as user_id)
  select coalesce(p_user is not null
    and app.org_type(p_org) = 'brokerage'
    and approved.user_id is not null
    and (
      -- Rule 4: a deputy officer of the brokerage itself.
      exists (
        select 1 from public.memberships m
        where m.org_id = p_org and m.user_id = p_user and m.role = 'deputy_officer'
      )
      -- Rule 3: the person the accepted approval names, as an officer of the
      -- brokerage itself ...
      or (
        approved.user_id = p_user
        and exists (
          select 1 from public.memberships m
          where m.org_id = p_org and m.user_id = p_user and m.role = 'officer'
        )
      )
      -- ... or as an officer at a managed service desk that names them as
      -- the client's officer.
      or (
        approved.user_id = p_user
        and exists (
          select 1
          from public.managed_assignments a
          join public.organisations desk on desk.id = a.managed_org_id
          join public.memberships dm on dm.org_id = a.managed_org_id and dm.user_id = a.user_id
          where a.client_org_id = p_org
            and a.user_id = p_user
            and a.named_as_officer
            and desk.type = 'managed_service'
            and dm.role = 'officer'
        )
      )
    ), false)
  from approved
$$;

comment on function app.decides_for(uuid, uuid) is
  'Whether a person may decide for the organisation now: core decidersOf (packages/core/src/platform/deciders.ts).';

-- The old reading of is_officer_user without p_named_only, kept for
-- deals_agent_guard: an officer or deputy officer of the brokerage, or an
-- officer or deputy at a desk assigned to it. Not a question about deciding.
create function app.works_as_officer(p_org uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.organisations o on o.id = m.org_id
    where m.org_id = p_org
      and m.user_id = p_user
      and m.role in ('officer', 'deputy_officer')
      and o.type = 'brokerage'
  ) or exists (
    select 1
    from public.managed_assignments a
    join public.organisations managed on managed.id = a.managed_org_id
    join public.organisations client on client.id = a.client_org_id
    join public.memberships m on m.org_id = a.managed_org_id and m.user_id = a.user_id
    where a.client_org_id = p_org
      and a.user_id = p_user
      and managed.type = 'managed_service'
      and client.type = 'brokerage'
      and m.role in ('officer', 'deputy_officer')
  )
$$;

-- With p_named_only (every decision, match decision and filing guard): the
-- decider rule. Without it (deals_agent_guard only): the old reading.
create or replace function app.is_officer_user(p_org uuid, p_user uuid, p_named_only boolean) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case when p_named_only then app.decides_for(p_org, p_user) else app.works_as_officer(p_org, p_user) end
$$;

-- The session's own person may decide now, and the session has passed a
-- second factor: every membership that can decide (officer, deputy officer)
-- requires one (memberships_privileged_roles_need_mfa in 20261208100000_schema.sql), and a
-- desk officer always needs one (app.is_managed_officer).
create or replace function app.can_decide(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select app.is_aal2()) and app.decides_for(p_org, (select auth.uid()))
$$;

-- The deal agent guard asks its own question by name.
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
  ) and not app.works_as_officer(new.org_id, new.agent_user_id) then
    raise exception 'The agent on a deal must be a member of the organisation' using errcode = 'IL004';
  end if;
  return new;
end
$$;

-- The helpers are for policies and triggers. As with is_officer_user
-- (20261208100200_integrity.sql), the ones that take any person are not
-- callable from the API: a caller could otherwise ask who decides elsewhere.
revoke execute on function app.approved_officer(uuid), app.decides_for(uuid, uuid), app.works_as_officer(uuid, uuid)
  from public, anon, authenticated, service_role;
