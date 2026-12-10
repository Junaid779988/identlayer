-- Test fixture. Tests only. All data is fake (brief, section 2 rule 5).
--
-- Organisations
--   a   Demo Realty               brokerage         the main subject
--   b   Demo Homes                brokerage         the other tenant
--   d   Demo Developments         developer         shared one file by a
--   d2  Demo Towers               developer         shared one file by b
--   m   Demo Managed Compliance   managed_service   mo1 assigned to a (named), mo2 to b (not named)
--   p   Demo Platform             platform
--
-- People are named <org>_<role>. Each brokerage gets the same set of rows in
-- every table, built by tests.seed_brokerage(), so the isolation test can
-- check every table in both directions. A new table needs a row here: the
-- isolation test fails until it has one for each brokerage.

insert into auth.users (id, email)
select tests.id(u), u || '@demo.invalid'
from unnest(array[
  'a_owner', 'a_admin', 'a_officer', 'a_deputy', 'a_agent1', 'a_agent2', 'a_viewer',
  'b_owner', 'b_admin', 'b_officer', 'b_deputy', 'b_agent1', 'b_agent2', 'b_viewer',
  'd_owner', 'd_member', 'd2_owner',
  'm_owner', 'm_officer1', 'm_officer2', 'm_officer3',
  'p_admin', 'p_admin2', 'nobody'
]) as u;

insert into public.organisations (id, type, name, slug, jurisdiction_kind, licensing_authority, sector_pack_ids, plan) values
  (tests.id('a'), 'brokerage', 'Demo Realty', 'demo-realty', 'mainland', 'Demo authority', '{ae.real_estate}', 'demo'),
  (tests.id('b'), 'brokerage', 'Demo Homes', 'demo-homes', 'mainland', 'Demo authority', '{ae.real_estate}', 'demo'),
  (tests.id('d'), 'developer', 'Demo Developments', 'demo-developments', null, null, '{}', 'demo'),
  (tests.id('d2'), 'developer', 'Demo Towers', 'demo-towers', null, null, '{}', 'demo'),
  (tests.id('m'), 'managed_service', 'Demo Managed Compliance', 'demo-managed-compliance', null, null, '{}', null),
  (tests.id('p'), 'platform', 'Demo Platform', 'demo-platform', null, null, '{}', null);

insert into public.memberships (id, org_id, user_id, role, mfa_required) values
  (tests.id('d_owner.m'), tests.id('d'), tests.id('d_owner'), 'owner', true),
  (tests.id('d_member.m'), tests.id('d'), tests.id('d_member'), 'viewer', false),
  (tests.id('d2_owner.m'), tests.id('d2'), tests.id('d2_owner'), 'owner', true),
  (tests.id('m_owner.m'), tests.id('m'), tests.id('m_owner'), 'owner', true),
  (tests.id('m_officer1.m'), tests.id('m'), tests.id('m_officer1'), 'officer', true),
  (tests.id('m_officer2.m'), tests.id('m'), tests.id('m_officer2'), 'officer', true),
  (tests.id('m_officer3.m'), tests.id('m'), tests.id('m_officer3'), 'officer', true),
  (tests.id('p_admin.m'), tests.id('p'), tests.id('p_admin'), 'admin', true),
  (tests.id('p_admin2.m'), tests.id('p'), tests.id('p_admin2'), 'admin', true);

create function tests.hash(p_text text) returns text
language sql immutable
as $$ select encode(extensions.digest(convert_to(p_text, 'UTF8'), 'sha256'), 'hex') $$;

-- p: 'a' or 'b'. p_dev: the developer organisation its file is shared with.
-- p_managed: the managed officer assigned to it.
create function tests.seed_brokerage(p text, p_dev text, p_managed text, p_named boolean) returns void
language plpgsql
as $$
declare
  org uuid := tests.id(p);
  officer uuid := tests.id(p || '_officer');
  agent1 uuid := tests.id(p || '_agent1');
  agent2 uuid := tests.id(p || '_agent2');
begin
  insert into public.memberships (id, org_id, user_id, role, mfa_required) values
    (tests.id(p || '_owner.m'), org, tests.id(p || '_owner'), 'owner', true),
    (tests.id(p || '_admin.m'), org, tests.id(p || '_admin'), 'admin', true),
    (tests.id(p || '_officer.m'), org, officer, 'officer', true),
    (tests.id(p || '_deputy.m'), org, tests.id(p || '_deputy'), 'deputy_officer', true),
    (tests.id(p || '_agent1.m'), org, agent1, 'agent', false),
    (tests.id(p || '_agent2.m'), org, agent2, 'agent', false),
    (tests.id(p || '_viewer.m'), org, tests.id(p || '_viewer'), 'viewer', false);

  insert into public.managed_assignments (id, managed_org_id, client_org_id, user_id, named_as_officer)
  values (tests.id(p || '.assignment'), tests.id('m'), org, tests.id(p_managed), p_named);

  insert into public.officer_approvals (id, org_id, user_id, kind, moet_approval_reference, approved_at, created_by)
  values (tests.id(p || '.approval'), org, officer, 'officer', 'DEMO-APPROVAL', now(), tests.id(p || '_owner'));

  -- Held by the second platform admin, so the first starts with none.
  insert into public.emergency_access (id, org_id, platform_user_id, reason, expires_at)
  values (tests.id(p || '.emergency'), org, tests.id('p_admin2'), 'Demo support request from the owner', now() + interval '1 hour');

  -- Deal 1 belongs to agent 1: an individual buyer, a company buyer and the
  -- company's owner. Deal 2 belongs to agent 2: one individual buyer.
  insert into public.parties (id, org_id, kind, display_name, residence_country, created_by) values
    (tests.id(p || '.buyer1'), org, 'individual', 'Demo Buyer One', 'AE', agent1),
    (tests.id(p || '.company1'), org, 'company', 'Demo Holdings One', 'AE', agent1),
    (tests.id(p || '.ubo1'), org, 'individual', 'Demo Owner One', 'AE', agent1),
    (tests.id(p || '.buyer2'), org, 'individual', 'Demo Buyer Two', 'AE', agent2);
  -- The owner of company 1 is on hold: the hold goes to status_holds, the
  -- status stays as it was (20261210200000_hold_kept_from_status.sql).
  update public.parties set status = 'on_hold' where id = tests.id(p || '.ubo1');

  insert into public.party_links (id, org_id, parent_party_id, child_party_id, role, ownership_percent, control_basis)
  values (tests.id(p || '.link1'), org, tests.id(p || '.company1'), tests.id(p || '.ubo1'), 'shareholder', 60, 'shares');

  insert into public.deals (id, org_id, sector, type, emirate, tenure, price_aed, agent_user_id) values
    (tests.id(p || '.deal1'), org, 'ae.real_estate', 'sale', 'Dubai', 'freehold', 2500000, agent1),
    (tests.id(p || '.deal2'), org, 'ae.real_estate', 'sale', 'Dubai', 'freehold', 1800000, agent2);

  insert into public.deal_parties (id, org_id, deal_id, party_id, side) values
    (tests.id(p || '.dp1'), org, tests.id(p || '.deal1'), tests.id(p || '.buyer1'), 'buyer'),
    (tests.id(p || '.dp2'), org, tests.id(p || '.deal1'), tests.id(p || '.company1'), 'buyer'),
    (tests.id(p || '.dp3'), org, tests.id(p || '.deal2'), tests.id(p || '.buyer2'), 'buyer');

  insert into public.payments (id, org_id, deal_id, payer_party_id, method, amount_aed, paid_on) values
    (tests.id(p || '.pay1'), org, tests.id(p || '.deal1'), tests.id(p || '.buyer1'), 'cash', 60000, current_date),
    (tests.id(p || '.pay2'), org, tests.id(p || '.deal2'), tests.id(p || '.buyer2'), 'bank_transfer', 180000, current_date);

  insert into public.links (id, org_id, party_id, deal_id, purpose, token_hash, expires_at, created_by) values
    (tests.id(p || '.linkrow1'), org, tests.id(p || '.buyer1'), tests.id(p || '.deal1'), 'onboarding', tests.hash(p || 'token1'), now() + interval '7 days', agent1),
    (tests.id(p || '.linkrow2'), org, tests.id(p || '.buyer2'), tests.id(p || '.deal2'), 'onboarding', tests.hash(p || 'token2'), now() + interval '7 days', agent2);

  insert into public.verifications (id, org_id, party_id, provider, provider_reference, status, result_hash) values
    (tests.id(p || '.ver1'), org, tests.id(p || '.buyer1'), 'sumsub', 'DEMO-' || p || '1', 'completed', tests.hash('v1')),
    (tests.id(p || '.ver2'), org, tests.id(p || '.buyer2'), 'sumsub', 'DEMO-' || p || '2', 'completed', tests.hash('v2'));

  insert into public.screenings (id, org_id, party_id, list_id, list_version_hash, result, matches) values
    (tests.id(p || '.scr1'), org, tests.id(p || '.buyer1'), 'demo-list', tests.hash('list'), 'possible', '[{"entry":"DEMO-ENTRY-1"}]'),
    (tests.id(p || '.scr2'), org, tests.id(p || '.buyer2'), 'demo-list', tests.hash('list'), 'clear', '[]');

  insert into public.match_decisions (id, org_id, party_id, list_entry_reference, screening_id, decision, reason, decided_by)
  values (tests.id(p || '.md1'), org, tests.id(p || '.buyer1'), 'DEMO-ENTRY-1', tests.id(p || '.scr1'), 'false_positive', 'Different date of birth', officer);

  insert into public.source_of_funds (id, org_id, party_id, deal_id, kind, source_type, description) values
    (tests.id(p || '.sof1'), org, tests.id(p || '.buyer1'), tests.id(p || '.deal1'), 'funds', 'savings', 'Demo savings'),
    (tests.id(p || '.sof2'), org, tests.id(p || '.buyer2'), tests.id(p || '.deal2'), 'funds', 'salary', 'Demo salary');

  insert into public.risk_assessments (id, org_id, subject_type, subject_id, score, rating, engine_version, pack_version)
  values (tests.id(p || '.risk1'), org, 'party', tests.id(p || '.buyer1'), 72, 'high', 'test', 'test');

  insert into public.enhanced_checks (id, org_id, subject_type, subject_id, measure, finding, recorded_by)
  values (tests.id(p || '.ec1'), org, 'party', tests.id(p || '.buyer1'), 'Source of wealth review', 'Consistent with declared income', officer);

  insert into public.decisions (id, org_id, subject_type, subject_id, decision, reason, officer_user_id)
  values (tests.id(p || '.decision1'), org, 'party', tests.id(p || '.buyer1'), 'proceed_after_enhanced_checks', 'Enhanced checks recorded', officer);

  -- Report 1: a draft about deal 1. Report 2: filed, about deal 2.
  insert into public.reports (id, org_id, type, deal_id, party_id, trigger_rule_id, payload, created_by) values
    (tests.id(p || '.report1'), org, 'REAR', tests.id(p || '.deal1'), tests.id(p || '.buyer1'), 'demo.rule', '{}', officer),
    (tests.id(p || '.report2'), org, 'STR', tests.id(p || '.deal2'), tests.id(p || '.buyer2'), null, '{}', officer);
  update public.reports set status = 'ready' where id = tests.id(p || '.report2');
  insert into public.report_filings (id, org_id, report_id, goaml_reference, filed_by)
  values (tests.id(p || '.filing2'), org, tests.id(p || '.report2'), 'DEMO-GOAML-' || p, officer);

  insert into public.events (id, org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values
    (tests.id(p || '.ev.deal1'), org, 'deal', tests.id(p || '.deal1'), 'deal.created', agent1::text, 'Deal created', tests.hash('e1'), false),
    (tests.id(p || '.ev.deal2'), org, 'deal', tests.id(p || '.deal2'), 'deal.created', agent2::text, 'Deal created', tests.hash('e2'), false),
    (tests.id(p || '.ev.report1'), org, 'report', tests.id(p || '.report1'), 'report.drafted', officer::text, 'Report drafted', tests.hash('e3'), true),
    (tests.id(p || '.ev.note1'), org, 'deal', tests.id(p || '.deal1'), 'deal.officer_note', officer::text, 'Officer note added', tests.hash('e4'), true),
    (tests.id(p || '.ev.consent1'), org, 'party', tests.id(p || '.buyer1'), 'share.consent_given', 'system:link', 'Consent to share given', tests.hash('e5'), false),
    (tests.id(p || '.ev.org'), org, 'organisation', org, 'organisation.updated', tests.id(p || '_owner')::text, 'Organisation details updated', tests.hash('e6'), false);

  -- File 1: buyer file for deal 1, shared with the developer. File 2: buyer
  -- file for deal 2, not shared. File 3: the inspection pack.
  insert into public.files (id, org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, retain_until, created_by) values
    (tests.id(p || '.file1'), org, 'buyer_file', 'deal', tests.id(p || '.deal1'), '{"version":1}', tests.hash('f1'), 'files/' || p || '/1.pdf', current_date + 1826, officer),
    (tests.id(p || '.file2'), org, 'buyer_file', 'deal', tests.id(p || '.deal2'), '{"version":1}', tests.hash('f2'), 'files/' || p || '/2.pdf', current_date + 1826, officer),
    (tests.id(p || '.file3'), org, 'inspection_pack', 'organisation', org, '{"version":1}', tests.hash('f3'), 'files/' || p || '/3.zip', current_date + 1826, officer);

  insert into public.shares (id, org_id, file_id, to_org_id, consent_event_id, shared_by)
  values (tests.id(p || '.share1'), org, tests.id(p || '.file1'), tests.id(p_dev), tests.id(p || '.ev.consent1'), officer);

  insert into public.access_log (id, org_id, file_id, viewer_user_id, viewer_org_id)
  values (tests.id(p || '.access1'), org, tests.id(p || '.file1'), officer, org);

  insert into public.retention_events (id, org_id, subject_type, subject_id, kind, occurred_on, recorded_by)
  values (tests.id(p || '.ret1'), org, 'deal', tests.id(p || '.deal1'), 'occasional_transaction_completed', current_date, officer);

  insert into public.legal_holds (id, org_id, subject_type, subject_id, reason, placed_by)
  values (tests.id(p || '.hold1'), org, 'deal', tests.id(p || '.deal2'), 'Demo request from an authority', officer);

  insert into public.programme_documents (id, org_id, kind, version, body_path, approved_by, approved_at) values
    (tests.id(p || '.doc1'), org, 'policy', 1, 'programme/' || p || '/policy-1.pdf', tests.id(p || '_owner'), now()),
    (tests.id(p || '.doc2'), org, 'risk_assessment', 1, 'programme/' || p || '/bra-1.pdf', null, null);

  insert into public.training_records (id, org_id, user_id, course, completed_on)
  values (tests.id(p || '.train1'), org, agent1, 'Demo induction course', current_date);
end
$$;

select tests.seed_brokerage('a', 'd', 'm_officer1', true);
select tests.seed_brokerage('b', 'd2', 'm_officer2', false);

-- m_officer3 is assigned to a without being its named officer.
insert into public.managed_assignments (id, managed_org_id, client_org_id, user_id, named_as_officer)
values (tests.id('a.assignment3'), tests.id('m'), tests.id('a'), tests.id('m_officer3'), false);
