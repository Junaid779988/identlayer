-- identlayer M2: the functions that row-level security policies call.
--
-- Every answer about who the caller is comes from the memberships,
-- managed_assignments and emergency_access tables, looked up by auth.uid().
-- Nothing is read from a client-supplied claim except:
--   * sub, through auth.uid(), which Supabase Auth signs, and
--   * aal, through auth.jwt() ->> 'aal', which Supabase Auth sets to aal2 only
--     after a second factor has been verified in this session.
--
-- All functions are SECURITY DEFINER with an empty search_path, so every name
-- inside is schema-qualified and cannot be redirected. They live in schema
-- app, which is not exposed through the API.
--
-- Multi-factor rule: a membership with mfa_required (always true for owner,
-- admin, officer and deputy_officer) only counts in an aal2 session. Managed
-- officers and platform admins always need aal2.

create schema if not exists app;

-- True when the session has passed a second factor.
create function app.is_aal2() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

create function app.org_type(p_org uuid) returns public.org_type
language sql stable security definer set search_path = ''
as $$
  select o.type from public.organisations o where o.id = p_org
$$;

-- The caller holds one of these roles in the organisation, and the session
-- meets that membership's multi-factor requirement.
create function app.has_org_role(p_org uuid, p_roles public.membership_role[]) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    where m.org_id = p_org
      and m.user_id = (select auth.uid())
      and m.role = any (p_roles)
      and (not m.mfa_required or (select app.is_aal2()))
  )
$$;

-- Any role at all in the organisation.
create function app.is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.has_org_role(
    p_org,
    array['owner', 'admin', 'officer', 'deputy_officer', 'agent', 'viewer']::public.membership_role[]
  )
$$;

-- The same, for a brokerage only. Customer data policies use this, so a role
-- held in a developer, managed service or platform organisation never opens
-- customer data by itself.
create function app.has_brokerage_role(p_org uuid, p_roles public.membership_role[]) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.org_type(p_org) = 'brokerage' and app.has_org_role(p_org, p_roles)
$$;

-- One of our own officers, assigned to this client organisation.
-- With p_named_only, only the person named as the client's officer.
create function app.is_managed_officer(p_org uuid, p_named_only boolean default false) returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select app.is_aal2()) and exists (
    select 1
    from public.managed_assignments a
    join public.organisations managed on managed.id = a.managed_org_id
    join public.organisations client on client.id = a.client_org_id
    join public.memberships m on m.org_id = a.managed_org_id and m.user_id = a.user_id
    where a.client_org_id = p_org
      and a.user_id = (select auth.uid())
      and managed.type = 'managed_service'
      and client.type = 'brokerage'
      and m.role in ('officer', 'deputy_officer')
      and (a.named_as_officer or not p_named_only)
  )
$$;

-- Owner or admin of a platform organisation.
create function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select app.is_aal2()) and exists (
    select 1
    from public.memberships m
    join public.organisations o on o.id = m.org_id
    where m.user_id = (select auth.uid())
      and o.type = 'platform'
      and m.role in ('owner', 'admin')
  )
$$;

-- A platform admin with a live emergency access row for this organisation.
-- statement_timestamp() and not now(), so a long transaction cannot outlive
-- the expiry.
create function app.has_emergency_access(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.is_platform_admin() and exists (
    select 1
    from public.emergency_access e
    where e.org_id = p_org
      and e.platform_user_id = (select auth.uid())
      and e.granted_at <= statement_timestamp()
      and e.expires_at > statement_timestamp()
  )
$$;

-- ---------------------------------------------------------------------------
-- What the caller may do in an organisation (brief, section 5)
-- ---------------------------------------------------------------------------

-- Reads all parties, deals and checks in the organisation. Not reports.
create function app.can_read_org(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.has_brokerage_role(
           p_org,
           array['owner', 'admin', 'officer', 'deputy_officer', 'viewer']::public.membership_role[]
         )
      or app.is_managed_officer(p_org)
      or app.has_emergency_access(p_org)
$$;

-- Manages records for the whole organisation: everyone who reads it all,
-- except viewers (read-only) and emergency access (read-only).
create function app.can_manage_org(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.has_brokerage_role(
           p_org,
           array['owner', 'admin', 'officer', 'deputy_officer']::public.membership_role[]
         )
      or app.is_managed_officer(p_org)
$$;

create function app.is_agent(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.has_brokerage_role(p_org, array['agent']::public.membership_role[])
$$;

-- Officer or deputy officer of the organisation, or an assigned managed officer.
create function app.is_officer(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.has_brokerage_role(p_org, array['officer', 'deputy_officer']::public.membership_role[])
      or app.is_managed_officer(p_org)
$$;

-- May record a decision or a match decision: officer, deputy officer, or the
-- managed officer named for the organisation. Never the owner.
create function app.can_decide(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.has_brokerage_role(p_org, array['officer', 'deputy_officer']::public.membership_role[])
      or app.is_managed_officer(p_org, true)
$$;

-- Officer-only content: reports, filings, legal holds, officer-only events,
-- inspection packs. Agents, viewers, admins and developers never pass.
create function app.can_read_reports(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.has_brokerage_role(p_org, array['officer', 'deputy_officer', 'owner']::public.membership_role[])
      or app.is_managed_officer(p_org)
      or app.has_emergency_access(p_org)
$$;

create function app.can_write_reports(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.is_officer(p_org)
$$;

-- ---------------------------------------------------------------------------
-- An agent's own deals
-- ---------------------------------------------------------------------------

-- The deal is the caller's own, in an organisation where they are an agent.
create function app.agent_sees_deal(p_deal uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.deals d
    where d.id = p_deal
      and d.agent_user_id = (select auth.uid())
      and app.is_agent(d.org_id)
  )
$$;

-- The party is on one of the caller's own deals, or is reached from such a
-- party through ownership links (the owners of a company buyer). A party the
-- caller created that is not yet on any deal, and the owners linked under it,
-- are also visible to them, so the file can be built before it is attached.
-- Once a party is on a deal, only that deal's agent sees it.
-- p_created_by is passed in because a row being inserted is not yet visible
-- to a query inside the same statement.
create function app.agent_sees_party(p_party uuid, p_created_by uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  with recursive mine as (
    select dp.party_id
    from public.deal_parties dp
    join public.deals d on d.id = dp.deal_id
    where d.agent_user_id = (select auth.uid())
      and app.is_agent(d.org_id)
    union
    select p.id
    from public.parties p
    where p.created_by = (select auth.uid())
      and app.is_agent(p.org_id)
      and not exists (select 1 from public.deal_parties dp where dp.party_id = p.id)
      and not exists (select 1 from public.party_links pl where pl.child_party_id = p.id)
    union
    select pl.child_party_id
    from public.party_links pl
    join mine on mine.party_id = pl.parent_party_id
  )
  select exists (select 1 from mine where mine.party_id = p_party)
      or (
        p_created_by is not null
        and p_created_by = (select auth.uid())
        and not exists (select 1 from public.deal_parties dp where dp.party_id = p_party)
        and not exists (select 1 from public.party_links pl where pl.child_party_id = p_party)
      )
$$;

create function app.agent_sees_party(p_party uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.agent_sees_party(p_party, (select p.created_by from public.parties p where p.id = p_party))
$$;

-- A deal or party the agent may see. Anything else: no.
create function app.agent_sees_subject(p_org uuid, p_subject_type text, p_subject_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.is_agent(p_org) and case p_subject_type
    when 'deal' then app.agent_sees_deal(p_subject_id)
    when 'party' then app.agent_sees_party(p_subject_id)
    else false
  end
$$;

-- The file has been shared with an organisation the caller belongs to.
create function app.file_shared_with_me(p_file uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.shares s
    where s.file_id = p_file
      and app.is_member(s.to_org_id)
  )
$$;

-- The file has been shared with this organisation.
create function app.file_shared_with_org(p_file uuid, p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.shares s where s.file_id = p_file and s.to_org_id = p_org
  )
$$;

-- Whether the caller may read a files row. Used by the files policy, and by
-- the access_log policy so that a read and its log entry follow one rule.
create function app.can_read_file(
  p_org uuid,
  p_file uuid,
  p_kind public.file_kind,
  p_subject_type public.file_subject_kind,
  p_subject_id uuid
) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_kind
    -- An inspection pack holds reports. Officer-only, and never shared.
    when 'inspection_pack' then app.can_read_reports(p_org)
    else app.can_read_org(p_org)
      or app.agent_sees_subject(p_org, p_subject_type::text, p_subject_id)
      or app.file_shared_with_me(p_file)
  end
$$;

create function app.can_read_file(p_file uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select app.can_read_file(f.org_id, f.id, f.kind, f.subject_type, f.subject_id)
     from public.files f where f.id = p_file),
    false
  )
$$;

-- Emergency access row that is live and belongs to the caller.
create function app.is_my_live_emergency_access(p_id uuid, p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select app.is_platform_admin() and exists (
    select 1
    from public.emergency_access e
    where e.id = p_id
      and e.org_id = p_org
      and e.platform_user_id = (select auth.uid())
      and e.granted_at <= statement_timestamp()
      and e.expires_at > statement_timestamp()
  )
$$;

-- The API roles may call the helpers (policies run as the caller). anon gets
-- nothing.
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;
revoke execute on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated, service_role;
