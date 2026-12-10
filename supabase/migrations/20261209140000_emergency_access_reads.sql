-- identlayer: emergency access for platform admins, the reads under a grant.
--
-- Brief, section 5: "Platform admins cannot read officer-only content except
-- through a time-limited emergency access flow. The flow requires a written
-- reason and writes to the audit log." The grant itself (emergency_access:
-- platform admin only, a reason, at most 24 hours, stamped start, append-only,
-- the officer-only emergency_access.granted event) is in the M2 migrations.
-- This closes what the app's flow found open:
--
--   1. A read under a grant could be logged after the grant had ended, or in
--      the name of someone other than its holder, by the service role (row-
--      level security only checks signed-in people). Now no role can write an
--      access_log row under emergency access unless the grant is live at that
--      moment and the row names its holder as the reader, from a platform
--      organisation they are owner or admin of.
--   2. A signed-in member of an organisation could append an event of the kind
--      emergency_access.* to their own chain, which would read in the audit as
--      a grant that never happened. Now no signed-in person may: only the
--      grant's own trigger writes it.
--   3. A platform admin with their own live grant for an organisation could
--      read the access log rows of a colleague's reads there, through
--      can_read_reports (which counts a live grant). Now rows written under
--      emergency access are read by the organisation's own officers, deputy
--      officers, owner and assigned managed officers, and by the person who
--      made the read, and by no other platform admin.
--
-- New error code: none. IL002 (not permitted by a rule) as before.

-- ---------------------------------------------------------------------------
-- 1. A read is logged under a grant only by its holder while it is live
-- ---------------------------------------------------------------------------

create function app.access_log_emergency_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.emergency_access_id is null then
    return null;
  end if;
  if not exists (
    select 1
    from public.emergency_access e
    join public.memberships m on m.user_id = e.platform_user_id and m.org_id = new.viewer_org_id
    join public.organisations o on o.id = m.org_id
    where e.id = new.emergency_access_id
      and e.org_id = new.org_id
      and e.platform_user_id = new.viewer_user_id
      and o.type = 'platform'
      and m.role in ('owner', 'admin')
      and e.granted_at <= statement_timestamp()
      and e.expires_at > statement_timestamp()
  ) then
    raise exception 'A read is logged under emergency access only by its holder while it lasts' using errcode = 'IL002';
  end if;
  return null;
end
$$;

create trigger access_log_emergency_guard after insert on public.access_log
  for each row execute function app.access_log_emergency_guard();
alter table public.access_log enable always trigger access_log_emergency_guard;

revoke all on function app.access_log_emergency_guard() from public;

-- ---------------------------------------------------------------------------
-- 2. Nobody signed in writes an emergency access event
-- ---------------------------------------------------------------------------

drop policy events_insert on public.events;
create policy events_insert on public.events
  for insert to authenticated
  with check (
    actor = (select auth.uid())::text
    and kind not in ('officer_approval.approved', 'organisation.suspended', 'organisation.read_only', 'organisation.reinstated')
    and kind not like 'officer\_approval.returned.%'
    and kind not like 'second\_factor.%'
    and kind not like 'emergency\_access.%'
    and subject_type <> 'emergency_access'
    and (
      app.is_officer(org_id)
      or app.has_brokerage_role(org_id, array['owner']::public.membership_role[])
      or (
        not officer_only
        and (
          app.has_org_role(org_id, array['owner', 'admin']::public.membership_role[])
          or app.agent_sees_subject(org_id, subject_type, subject_id)
        )
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Emergency reads are the organisation's to see, not other platform admins'
-- ---------------------------------------------------------------------------

drop policy access_log_select on public.access_log;

create policy access_log_select on public.access_log
  for select to authenticated
  using (
    case
      when emergency_access_id is null and subject_type is null and subject_id is null then
        app.can_read_org(org_id)
        or (viewer_user_id = (select auth.uid()) and app.is_member(viewer_org_id))
        or app.has_org_role(viewer_org_id, array['owner', 'admin']::public.membership_role[])
      else
        app.has_brokerage_role(org_id, array['officer', 'deputy_officer', 'owner']::public.membership_role[])
        or app.is_managed_officer(org_id)
        or (viewer_user_id = (select auth.uid()) and app.is_member(viewer_org_id))
    end
  );
