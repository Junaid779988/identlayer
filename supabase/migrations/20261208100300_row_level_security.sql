-- identlayer M2: grants and row-level security (brief, section 5).
--
-- How to read this file:
--   * Row-level security is ENABLED and FORCED on every table in public.
--   * anon has no privileges at all. Buyer and seller links are served by the
--     server with the service role, after it has checked the link token.
--   * Every policy is for the authenticated role and calls a helper in schema
--     app. The helpers answer from memberships, managed_assignments and
--     emergency_access, and apply the multi-factor rule.
--   * A table lists only the policies it has. No policy for a command means
--     nobody but the service role can run it. No policy mentions agents,
--     viewers or developers on reports and report_filings, so for them a
--     select returns no rows, an insert fails and an update changes nothing.
--   * Column grants narrow what an update may touch. Columns that are set by
--     the server or by a trigger are not granted.
--   * service_role bypasses policies (as on every Supabase project) but not
--     the triggers in the integrity migration.

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from public, anon, authenticated, service_role;
revoke all on all sequences in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from public, anon, authenticated;
alter default privileges in schema public revoke all on sequences from public, anon, authenticated;

-- No TRUNCATE, TRIGGER or REFERENCES for the service role.
grant select, insert, update, delete on all tables in schema public to service_role;

do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end
$$;

grant update (name, trade_licence_number, licensing_authority, jurisdiction_kind, goaml_org_reference, branding)
  on public.organisations to authenticated;

grant insert (id, org_id, user_id, role, mfa_required), update (role, mfa_required), delete
  on public.memberships to authenticated;

grant insert (id, org_id, user_id, kind, outsourced, moet_approval_reference, document_path, approved_at, created_by)
  on public.officer_approvals to authenticated;

grant insert (id, org_id, platform_user_id, reason, expires_at)
  on public.emergency_access to authenticated;

grant insert (id, org_id, kind, display_name, residence_country, nationality_country, status, created_by),
      update (kind, display_name, residence_country, nationality_country, status)
  on public.parties to authenticated;

grant insert (id, org_id, parent_party_id, child_party_id, role, ownership_percent, control_basis, is_nominee),
      update (role, ownership_percent, control_basis, is_nominee),
      delete
  on public.party_links to authenticated;

grant insert (id, org_id, sector, type, emirate, community, unit, permit_or_title_reference, tenure, price_aed, status, agent_user_id),
      update (sector, type, emirate, community, unit, permit_or_title_reference, tenure, price_aed, status, agent_user_id)
  on public.deals to authenticated;

grant insert (id, org_id, deal_id, party_id, side), delete
  on public.deal_parties to authenticated;

grant insert (id, org_id, deal_id, payer_party_id, method, amount_aed, paid_on, third_party_payer, virtual_asset_conversion, anonymity_enhanced),
      update (payer_party_id, method, amount_aed, paid_on, third_party_payer, virtual_asset_conversion, anonymity_enhanced)
  on public.payments to authenticated;

grant insert (id, org_id, party_id, deal_id, purpose, token_hash, expires_at, created_by),
      update (expires_at)
  on public.links to authenticated;

grant insert (id, org_id, party_id, list_entry_reference, screening_id, decision, reason, decided_by)
  on public.match_decisions to authenticated;

grant insert (id, org_id, party_id, deal_id, kind, source_type, description, document_paths, verified_by, verified_at),
      update (source_type, description, document_paths, verified_by, verified_at)
  on public.source_of_funds to authenticated;

grant insert (id, org_id, subject_type, subject_id, score, rating, factors, engine_version, pack_version)
  on public.risk_assessments to authenticated;

grant insert (id, org_id, subject_type, subject_id, measure, finding, recorded_by)
  on public.enhanced_checks to authenticated;

grant insert (id, org_id, subject_type, subject_id, decision, reason, officer_user_id)
  on public.decisions to authenticated;

grant insert (id, org_id, type, deal_id, party_id, status, trigger_rule_id, due_at, hold_until, payload, created_by),
      update (type, deal_id, party_id, status, trigger_rule_id, due_at, hold_until, payload)
  on public.reports to authenticated;

grant insert (id, org_id, report_id, goaml_reference, filed_by)
  on public.report_filings to authenticated;

grant insert (id, org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only)
  on public.events to authenticated;

grant insert (id, org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, retain_until, created_by)
  on public.files to authenticated;

grant insert (id, org_id, file_id, to_org_id, consent_event_id, shared_by)
  on public.shares to authenticated;

grant insert (id, org_id, file_id, emergency_access_id, subject_type, subject_id, viewer_user_id, viewer_org_id)
  on public.access_log to authenticated;

grant insert (id, org_id, subject_type, subject_id, kind, occurred_on, recorded_by)
  on public.retention_events to authenticated;

grant insert (id, org_id, subject_type, subject_id, reason, placed_by), update (released_at)
  on public.legal_holds to authenticated;

grant insert (id, org_id, kind, version, body_path), update (approved_by, approved_at)
  on public.programme_documents to authenticated;

grant insert (id, org_id, user_id, course, completed_on, evidence_path)
  on public.training_records to authenticated;

-- verifications, screenings and managed_assignments are written by the
-- service role only: check results come from the provider through the
-- server, and assigning one of our officers to a client is an operator act.

-- ---------------------------------------------------------------------------
-- Organisations and people
-- ---------------------------------------------------------------------------

create policy organisations_select on public.organisations
  for select to authenticated
  using (app.is_member(id) or app.is_managed_officer(id) or app.is_platform_admin());

create policy organisations_update on public.organisations
  for update to authenticated
  using (app.has_org_role(id, array['owner', 'admin']::public.membership_role[]))
  with check (app.has_org_role(id, array['owner', 'admin']::public.membership_role[]));

-- A person always sees their own memberships, at any assurance level, so the
-- app can tell them a second factor is needed. Everything else needs it.
create policy memberships_select on public.memberships
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or app.is_member(org_id)
    or app.is_managed_officer(org_id)
    or app.is_platform_admin()
  );

-- Billing and team: the owner manages everyone, an admin everyone but owners.
create policy memberships_insert on public.memberships
  for insert to authenticated
  with check (
    app.has_org_role(org_id, array['owner']::public.membership_role[])
    or (app.has_org_role(org_id, array['admin']::public.membership_role[]) and role <> 'owner')
  );

create policy memberships_update on public.memberships
  for update to authenticated
  using (
    app.has_org_role(org_id, array['owner']::public.membership_role[])
    or (app.has_org_role(org_id, array['admin']::public.membership_role[]) and role <> 'owner')
  )
  with check (
    app.has_org_role(org_id, array['owner']::public.membership_role[])
    or (app.has_org_role(org_id, array['admin']::public.membership_role[]) and role <> 'owner')
  );

create policy memberships_delete on public.memberships
  for delete to authenticated
  using (
    app.has_org_role(org_id, array['owner']::public.membership_role[])
    or (app.has_org_role(org_id, array['admin']::public.membership_role[]) and role <> 'owner')
  );

create policy managed_assignments_select on public.managed_assignments
  for select to authenticated
  using (
    app.has_org_role(client_org_id, array['owner', 'admin', 'officer', 'deputy_officer']::public.membership_role[])
    or app.has_org_role(managed_org_id, array['owner', 'admin']::public.membership_role[])
    or (user_id = (select auth.uid()) and app.is_managed_officer(client_org_id))
    or app.is_platform_admin()
  );

create policy officer_approvals_select on public.officer_approvals
  for select to authenticated
  using (
    app.has_org_role(org_id, array['owner', 'admin', 'officer', 'deputy_officer']::public.membership_role[])
    or app.is_managed_officer(org_id)
    or app.is_platform_admin()
  );

create policy officer_approvals_insert on public.officer_approvals
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and app.has_org_role(org_id, array['owner', 'admin']::public.membership_role[])
  );

-- The organisation's officers and owner see who was given emergency access.
create policy emergency_access_select on public.emergency_access
  for select to authenticated
  using (
    app.is_platform_admin()
    or app.has_brokerage_role(org_id, array['owner', 'officer', 'deputy_officer']::public.membership_role[])
    or app.is_managed_officer(org_id)
  );

create policy emergency_access_insert on public.emergency_access
  for insert to authenticated
  with check (platform_user_id = (select auth.uid()) and app.is_platform_admin());

-- ---------------------------------------------------------------------------
-- Parties and deals
-- ---------------------------------------------------------------------------

create policy parties_select on public.parties
  for select to authenticated
  using (
    app.can_read_org(org_id)
    or (app.is_agent(org_id) and app.agent_sees_party(id, created_by))
  );

create policy parties_insert on public.parties
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (app.can_manage_org(org_id) or app.is_agent(org_id))
  );

create policy parties_update on public.parties
  for update to authenticated
  using (
    app.can_manage_org(org_id)
    or (app.is_agent(org_id) and app.agent_sees_party(id, created_by))
  )
  with check (
    app.can_manage_org(org_id)
    or (app.is_agent(org_id) and app.agent_sees_party(id, created_by))
  );

create policy party_links_select on public.party_links
  for select to authenticated
  using (
    app.can_read_org(org_id)
    or (app.is_agent(org_id) and app.agent_sees_party(parent_party_id))
  );

create policy party_links_insert on public.party_links
  for insert to authenticated
  with check (
    app.can_manage_org(org_id)
    or (app.is_agent(org_id) and app.agent_sees_party(parent_party_id) and app.agent_sees_party(child_party_id))
  );

create policy party_links_update on public.party_links
  for update to authenticated
  using (
    app.can_manage_org(org_id)
    or (app.is_agent(org_id) and app.agent_sees_party(parent_party_id))
  )
  with check (
    app.can_manage_org(org_id)
    or (app.is_agent(org_id) and app.agent_sees_party(parent_party_id))
  );

create policy party_links_delete on public.party_links
  for delete to authenticated
  using (app.can_manage_org(org_id));

create policy deals_select on public.deals
  for select to authenticated
  using (
    app.can_read_org(org_id)
    or (app.is_agent(org_id) and agent_user_id = (select auth.uid()))
  );

create policy deals_insert on public.deals
  for insert to authenticated
  with check (
    app.can_manage_org(org_id)
    or (app.is_agent(org_id) and agent_user_id = (select auth.uid()))
  );

create policy deals_update on public.deals
  for update to authenticated
  using (
    app.can_manage_org(org_id)
    or (app.is_agent(org_id) and agent_user_id = (select auth.uid()))
  )
  with check (
    app.can_manage_org(org_id)
    or (app.is_agent(org_id) and agent_user_id = (select auth.uid()))
  );

create policy deal_parties_select on public.deal_parties
  for select to authenticated
  using (
    app.can_read_org(org_id)
    or (app.is_agent(org_id) and app.agent_sees_deal(deal_id))
  );

create policy deal_parties_insert on public.deal_parties
  for insert to authenticated
  with check (
    app.can_manage_org(org_id)
    or (app.is_agent(org_id) and app.agent_sees_deal(deal_id) and app.agent_sees_party(party_id))
  );

create policy deal_parties_delete on public.deal_parties
  for delete to authenticated
  using (app.can_manage_org(org_id));

create policy payments_select on public.payments
  for select to authenticated
  using (
    app.can_read_org(org_id)
    or (app.is_agent(org_id) and app.agent_sees_deal(deal_id))
  );

create policy payments_insert on public.payments
  for insert to authenticated
  with check (
    app.can_manage_org(org_id)
    or (
      app.is_agent(org_id)
      and app.agent_sees_deal(deal_id)
      and (payer_party_id is null or app.agent_sees_party(payer_party_id))
    )
  );

-- A payment decides whether a report is due, so only an officer corrects one.
create policy payments_update on public.payments
  for update to authenticated
  using (app.is_officer(org_id))
  with check (app.is_officer(org_id));

create policy links_select on public.links
  for select to authenticated
  using (
    app.can_read_org(org_id)
    or (
      app.is_agent(org_id)
      and app.agent_sees_party(party_id)
      and (deal_id is null or app.agent_sees_deal(deal_id))
    )
  );

create policy links_insert on public.links
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      app.can_manage_org(org_id)
      or (
        app.is_agent(org_id)
        and app.agent_sees_party(party_id)
        and (deal_id is null or app.agent_sees_deal(deal_id))
      )
    )
  );

create policy links_update on public.links
  for update to authenticated
  using (
    app.can_manage_org(org_id)
    or (
      app.is_agent(org_id)
      and app.agent_sees_party(party_id)
      and (deal_id is null or app.agent_sees_deal(deal_id))
    )
  )
  with check (
    app.can_manage_org(org_id)
    or (
      app.is_agent(org_id)
      and app.agent_sees_party(party_id)
      and (deal_id is null or app.agent_sees_deal(deal_id))
    )
  );

-- ---------------------------------------------------------------------------
-- Checks
-- ---------------------------------------------------------------------------

create policy verifications_select on public.verifications
  for select to authenticated
  using (
    app.can_read_org(org_id)
    or (app.is_agent(org_id) and app.agent_sees_party(party_id))
  );

-- Screening hits and the officer's calls on them are not shown to agents: a
-- confirmed match leads to a freeze "without prior notice to the customer"
-- (DG-243), and the agent is the person talking to the customer. The agent
-- follows progress through parties.status.
create policy screenings_select on public.screenings
  for select to authenticated
  using (app.can_read_org(org_id));

create policy match_decisions_select on public.match_decisions
  for select to authenticated
  using (app.can_read_org(org_id));

create policy match_decisions_insert on public.match_decisions
  for insert to authenticated
  with check (decided_by = (select auth.uid()) and app.can_decide(org_id));

create policy source_of_funds_select on public.source_of_funds
  for select to authenticated
  using (
    app.can_read_org(org_id)
    or (app.is_agent(org_id) and app.agent_sees_party(party_id))
  );

-- Anyone working the file records a source of funds. Only an officer marks
-- it verified.
create policy source_of_funds_insert on public.source_of_funds
  for insert to authenticated
  with check (
    (app.is_officer(org_id) and (verified_by is null or verified_by = (select auth.uid())))
    or (
      verified_by is null
      and (
        app.can_manage_org(org_id)
        or (
          app.is_agent(org_id)
          and app.agent_sees_party(party_id)
          and (deal_id is null or app.agent_sees_deal(deal_id))
        )
      )
    )
  );

create policy source_of_funds_update on public.source_of_funds
  for update to authenticated
  using (app.is_officer(org_id))
  with check (app.is_officer(org_id));

create policy risk_assessments_select on public.risk_assessments
  for select to authenticated
  using (app.can_read_org(org_id));

create policy risk_assessments_insert on public.risk_assessments
  for insert to authenticated
  with check (app.is_officer(org_id));

create policy enhanced_checks_select on public.enhanced_checks
  for select to authenticated
  using (app.can_read_org(org_id));

create policy enhanced_checks_insert on public.enhanced_checks
  for insert to authenticated
  with check (recorded_by = (select auth.uid()) and app.is_officer(org_id));

-- ---------------------------------------------------------------------------
-- Decisions and reports
-- ---------------------------------------------------------------------------

-- The reason for a decision can speak of suspicion, so agents do not read
-- decisions. They see the outcome as the status of the deal or party.
create policy decisions_select on public.decisions
  for select to authenticated
  using (app.can_read_org(org_id));

create policy decisions_insert on public.decisions
  for insert to authenticated
  with check (officer_user_id = (select auth.uid()) and app.can_decide(org_id));

-- Officer-only. can_read_reports: officer, deputy officer and owner of the
-- organisation, an assigned managed officer, or a platform admin with live
-- emergency access. can_write_reports: officer, deputy officer, or an
-- assigned managed officer.
create policy reports_select on public.reports
  for select to authenticated
  using (app.can_read_reports(org_id));

create policy reports_insert on public.reports
  for insert to authenticated
  with check (created_by = (select auth.uid()) and app.can_write_reports(org_id));

create policy reports_update on public.reports
  for update to authenticated
  using (app.can_write_reports(org_id))
  with check (app.can_write_reports(org_id));

create policy report_filings_select on public.report_filings
  for select to authenticated
  using (app.can_read_reports(org_id));

create policy report_filings_insert on public.report_filings
  for insert to authenticated
  with check (filed_by = (select auth.uid()) and app.can_write_reports(org_id));

-- ---------------------------------------------------------------------------
-- Record
-- ---------------------------------------------------------------------------

-- The events table, with its seq and hashes, is readable only by those who
-- may see officer-only content. Everyone else reads public.event_timeline(),
-- which leaves out officer-only rows and the chain columns, so a gap in seq
-- cannot hint that something was hidden (the same rule as redactForRole in
-- packages/core).
create policy events_select on public.events
  for select to authenticated
  using (app.can_read_reports(org_id));

-- A caller writes events as themselves. Officer-only events are written by
-- officers and the owner. Agents write only about deals and parties they see.
create policy events_insert on public.events
  for insert to authenticated
  with check (
    actor = (select auth.uid())::text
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

create function public.event_timeline(org uuid)
returns table (
  id uuid,
  org_id uuid,
  subject_type text,
  subject_id uuid,
  kind text,
  actor text,
  summary text,
  payload_hash text,
  created_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select e.id, e.org_id, e.subject_type, e.subject_id, e.kind, e.actor, e.summary, e.payload_hash, e.created_at
  from public.events e
  where e.org_id = org
    and not e.officer_only
    and (
      app.can_read_org(e.org_id)
      or app.has_org_role(e.org_id, array['owner', 'admin', 'viewer']::public.membership_role[])
      or app.agent_sees_subject(e.org_id, e.subject_type, e.subject_id)
    )
  order by e.seq
$$;

revoke execute on function public.event_timeline(uuid) from public, anon;
grant execute on function public.event_timeline(uuid) to authenticated, service_role;

-- Buyer files: the organisation's readers, the agent of the deal or party,
-- and developer organisations the file was shared with. Inspection packs:
-- officer-only.
create policy files_select on public.files
  for select to authenticated
  using (app.can_read_file(org_id, id, kind, subject_type, subject_id));

create policy files_insert on public.files
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      app.is_officer(org_id)
      or (kind = 'inspection_pack' and app.has_brokerage_role(org_id, array['owner']::public.membership_role[]))
    )
  );

create policy shares_select on public.shares
  for select to authenticated
  using (app.can_read_org(org_id) or app.is_member(to_org_id));

create policy shares_insert on public.shares
  for insert to authenticated
  with check (shared_by = (select auth.uid()) and app.is_officer(org_id));

create policy access_log_select on public.access_log
  for select to authenticated
  using (
    app.can_read_org(org_id)
    or (viewer_user_id = (select auth.uid()) and app.is_member(viewer_org_id))
    or app.has_org_role(viewer_org_id, array['owner', 'admin']::public.membership_role[])
  );

-- A reader logs their own read, and only of something they can read:
--   * a file of their own organisation, or of a client they are assigned to
--   * a file shared with their (developer) organisation
--   * anything in an organisation they hold live emergency access to
create policy access_log_insert on public.access_log
  for insert to authenticated
  with check (
    viewer_user_id = (select auth.uid())
    and app.is_member(viewer_org_id)
    and (
      (
        file_id is not null
        and emergency_access_id is null
        and (
          ((viewer_org_id = org_id or app.is_managed_officer(org_id)) and app.can_read_file(file_id))
          or app.file_shared_with_org(file_id, viewer_org_id)
        )
      )
      or (
        emergency_access_id is not null
        and app.org_type(viewer_org_id) = 'platform'
        and app.is_my_live_emergency_access(emergency_access_id, org_id)
      )
    )
  );

create policy retention_events_select on public.retention_events
  for select to authenticated
  using (app.can_read_org(org_id));

create policy retention_events_insert on public.retention_events
  for insert to authenticated
  with check (recorded_by = (select auth.uid()) and app.is_officer(org_id));

-- A legal hold can reveal an investigation, so it is officer-only.
create policy legal_holds_select on public.legal_holds
  for select to authenticated
  using (app.can_read_reports(org_id));

create policy legal_holds_insert on public.legal_holds
  for insert to authenticated
  with check (placed_by = (select auth.uid()) and app.can_write_reports(org_id));

create policy legal_holds_update on public.legal_holds
  for update to authenticated
  using (app.can_write_reports(org_id))
  with check (app.can_write_reports(org_id));

-- ---------------------------------------------------------------------------
-- Phase 2
-- ---------------------------------------------------------------------------

-- Agents read approved policies. The risk assessment and audit reports are
-- for those who read the whole organisation.
create policy programme_documents_select on public.programme_documents
  for select to authenticated
  using (
    app.can_read_org(org_id)
    or (app.is_agent(org_id) and kind = 'policy' and approved_at is not null)
  );

create policy programme_documents_insert on public.programme_documents
  for insert to authenticated
  with check (app.can_manage_org(org_id));

create policy programme_documents_update on public.programme_documents
  for update to authenticated
  using (app.can_manage_org(org_id))
  with check (app.can_manage_org(org_id));

create policy training_records_select on public.training_records
  for select to authenticated
  using (
    app.can_read_org(org_id)
    or (user_id = (select auth.uid()) and app.is_member(org_id))
  );

create policy training_records_insert on public.training_records
  for insert to authenticated
  with check (app.can_manage_org(org_id));
