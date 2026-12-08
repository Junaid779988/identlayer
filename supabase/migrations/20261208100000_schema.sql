-- identlayer M2: tables, closed sets, foreign keys and indexes.
--
-- Follows docs/SCHEMA_PROPOSAL.md table by table. Departures from the
-- proposal are listed in supabase/README.md.
--
-- Rules that hold for every table:
--   * id uuid primary key, org_id uuid not null (organisations excepted, and
--     managed_assignments, which names both organisations), created_at.
--   * A child row carries its parent's org_id, and the foreign key includes
--     it, so a row can never point at another organisation's data.
--   * No ON DELETE CASCADE anywhere: evidence is never removed as a side
--     effect.
--   * Amounts are numeric(18,2) in AED. Real-world dates are date, system
--     times are timestamptz.
--
-- Row-level security, grants and triggers are in the later migrations. Until
-- they run, nothing here is safe to expose.

create extension if not exists pgcrypto with schema extensions;

-- The helper functions that policies rely on are SECURITY DEFINER and read
-- memberships. They must not be subject to row-level security themselves, or
-- the membership policies would call themselves without end. On Supabase the
-- migration role (postgres) has BYPASSRLS. Refuse to continue anywhere else.
do $$
begin
  if not exists (
    select 1 from pg_roles
    where rolname = current_user and (rolsuper or rolbypassrls)
  ) then
    raise exception 'Run these migrations as a role with BYPASSRLS (postgres on Supabase). Current role: %', current_user;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Closed sets
-- ---------------------------------------------------------------------------

create type public.org_type as enum ('brokerage', 'developer', 'managed_service', 'platform');
create type public.jurisdiction_kind as enum ('mainland', 'commercial_free_zone');
create type public.membership_role as enum ('owner', 'admin', 'officer', 'deputy_officer', 'agent', 'viewer');
create type public.officer_approval_kind as enum ('officer', 'deputy');

create type public.party_kind as enum ('individual', 'company', 'legal_arrangement');
create type public.party_status as enum ('draft', 'invited', 'in_progress', 'awaiting_review', 'approved', 'declined', 'exited');
create type public.risk_rating as enum ('low', 'medium', 'high');
create type public.party_link_role as enum ('owner', 'director', 'shareholder', 'signatory', 'representative');
create type public.control_basis as enum ('shares', 'voting_rights', 'other_control', 'senior_managing_official');

create type public.deal_type as enum ('sale', 'purchase');
create type public.deal_tenure as enum ('freehold', 'leasehold', 'other', 'unknown');
create type public.deal_status as enum ('draft', 'in_progress', 'awaiting_review', 'approved', 'declined', 'exited', 'completed', 'cancelled');
create type public.deal_side as enum ('buyer', 'seller');
create type public.payment_method as enum ('bank_transfer', 'cheque', 'cash', 'virtual_asset', 'mortgage', 'other');
create type public.virtual_asset_conversion as enum ('none', 'from_virtual_asset', 'to_virtual_asset');

create type public.match_decision_kind as enum ('false_positive', 'partial', 'confirmed');
create type public.funds_kind as enum ('funds', 'wealth');
-- What a decision, risk assessment, enhanced check, retention event or legal
-- hold is about.
create type public.subject_kind as enum ('deal', 'party');
create type public.decision_kind as enum ('proceed', 'proceed_after_enhanced_checks', 'decline', 'exit_relationship');

create type public.report_type as enum ('REAR', 'STR', 'SAR', 'HRC', 'HRCA', 'CNMR', 'PNMR', 'AIF', 'AIFT', 'RFI');
create type public.report_status as enum ('draft', 'ready', 'filed');

create type public.file_kind as enum ('buyer_file', 'inspection_pack');
create type public.file_subject_kind as enum ('deal', 'party', 'organisation');
create type public.retention_event_kind as enum (
  'relationship_ended',
  'occasional_transaction_completed',
  'inspection_completed',
  'final_judgment',
  'entity_dissolved'
);
create type public.programme_document_kind as enum ('policy', 'risk_assessment', 'audit_report');

-- ---------------------------------------------------------------------------
-- Organisations and people
-- ---------------------------------------------------------------------------

create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  type public.org_type not null,
  name text not null check (length(btrim(name)) between 1 and 200),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 63),
  trade_licence_number text,
  licensing_authority text,
  -- MoET supervises only the mainland and commercial free zones (DG-001).
  jurisdiction_kind public.jurisdiction_kind,
  goaml_org_reference text,
  -- Logo path and accent colour.
  branding jsonb not null default '{}'::jsonb check (jsonb_typeof(branding) = 'object'),
  sector_pack_ids text[] not null default '{}',
  -- Plan names and prices live in config, so this is not a closed set here.
  plan text check (plan ~ '^[a-z0-9_]+$'),
  created_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  user_id uuid not null references auth.users (id),
  role public.membership_role not null,
  -- Always true for owner, admin, officer and deputy_officer. An organisation
  -- may also require it from agents and viewers.
  mfa_required boolean not null default true,
  created_at timestamptz not null default now(),
  unique (org_id, user_id),
  constraint memberships_privileged_roles_need_mfa
    check (mfa_required or role in ('agent', 'viewer'))
);
create index memberships_user_id_idx on public.memberships (user_id, org_id);

-- Scopes the managed service's own officers to the client organisations they
-- are assigned to. Written by the service role only.
create table public.managed_assignments (
  id uuid primary key default gen_random_uuid(),
  managed_org_id uuid not null references public.organisations (id),
  client_org_id uuid not null references public.organisations (id),
  user_id uuid not null references auth.users (id),
  -- True when this person is the client's named compliance officer. Only then
  -- may they record decisions for the client.
  named_as_officer boolean not null default false,
  created_at timestamptz not null default now(),
  unique (managed_org_id, client_org_id, user_id),
  check (managed_org_id <> client_org_id),
  -- The person must belong to the managed service organisation.
  foreign key (managed_org_id, user_id) references public.memberships (org_id, user_id)
);
create index managed_assignments_user_idx on public.managed_assignments (user_id, client_org_id);
create index managed_assignments_client_idx on public.managed_assignments (client_org_id);

-- The supervisor's written approval of an officer or deputy (DG-083, DG-085).
-- Append-only.
create table public.officer_approvals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  user_id uuid not null references auth.users (id),
  kind public.officer_approval_kind not null,
  outsourced boolean not null default false,
  moet_approval_reference text,
  document_path text,
  approved_at timestamptz,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index officer_approvals_org_idx on public.officer_approvals (org_id, user_id);

-- Time-limited access for a platform admin to one organisation's officer-only
-- content. Append-only: it cannot be extended, only granted again.
create table public.emergency_access (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  platform_user_id uuid not null references auth.users (id),
  reason text not null check (length(btrim(reason)) >= 10),
  -- Set by a trigger to the time of the insert. A caller cannot backdate it.
  granted_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (org_id, id),
  constraint emergency_access_is_time_limited
    check (expires_at > granted_at and expires_at <= granted_at + interval '24 hours')
);
create index emergency_access_lookup_idx on public.emergency_access (platform_user_id, org_id, expires_at);

-- ---------------------------------------------------------------------------
-- Parties and deals
-- ---------------------------------------------------------------------------

create table public.parties (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  kind public.party_kind not null,
  display_name text not null check (length(btrim(display_name)) between 1 and 300),
  -- ISO 3166-1 alpha-2.
  residence_country text check (residence_country ~ '^[A-Z]{2}$'),
  nationality_country text check (nationality_country ~ '^[A-Z]{2}$'),
  sumsub_applicant_id text,
  -- Follows the latest row of risk_assessments. Kept in step by a trigger.
  risk_rating public.risk_rating,
  -- approved, declined and exited need a recorded decision. A trigger checks.
  status public.party_status not null default 'draft',
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (org_id, id)
);
create index parties_org_idx on public.parties (org_id, created_at desc);
create index parties_created_by_idx on public.parties (created_by);
create unique index parties_sumsub_applicant_idx on public.parties (sumsub_applicant_id) where sumsub_applicant_id is not null;

-- Ownership and control. The parent is the company or arrangement, the child
-- is the person or entity that owns, controls or represents it (DG-202).
create table public.party_links (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  parent_party_id uuid not null,
  child_party_id uuid not null,
  role public.party_link_role not null,
  ownership_percent numeric(5,2) check (ownership_percent between 0 and 100),
  control_basis public.control_basis,
  is_nominee boolean not null default false,
  created_at timestamptz not null default now(),
  check (parent_party_id <> child_party_id),
  unique (parent_party_id, child_party_id, role),
  foreign key (org_id, parent_party_id) references public.parties (org_id, id),
  foreign key (org_id, child_party_id) references public.parties (org_id, id)
);
create index party_links_parent_idx on public.party_links (parent_party_id);
create index party_links_child_idx on public.party_links (child_party_id);
create index party_links_org_idx on public.party_links (org_id);

create table public.deals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  -- Sector pack id, for example ae.real_estate.
  sector text not null check (sector ~ '^[a-z]{2}\.[a-z_]+$'),
  type public.deal_type not null,
  emirate text,
  community text,
  unit text,
  permit_or_title_reference text,
  -- The REAR applies to freehold only (RE-112). unknown is treated as
  -- freehold by the trigger rules and shown as a gap.
  tenure public.deal_tenure not null default 'unknown',
  price_aed numeric(18,2) check (price_aed >= 0),
  -- approved, completed, declined and exited need a recorded decision.
  status public.deal_status not null default 'draft',
  -- Must be a member of the organisation. A trigger checks.
  agent_user_id uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  unique (org_id, id)
);
create index deals_org_idx on public.deals (org_id, created_at desc);
create index deals_agent_idx on public.deals (agent_user_id, org_id);

create table public.deal_parties (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  deal_id uuid not null,
  party_id uuid not null,
  side public.deal_side not null,
  created_at timestamptz not null default now(),
  unique (deal_id, party_id, side),
  foreign key (org_id, deal_id) references public.deals (org_id, id),
  foreign key (org_id, party_id) references public.parties (org_id, id)
);
create index deal_parties_party_idx on public.deal_parties (party_id, deal_id);
create index deal_parties_org_idx on public.deal_parties (org_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  deal_id uuid not null,
  payer_party_id uuid,
  method public.payment_method not null,
  amount_aed numeric(18,2) not null check (amount_aed > 0),
  paid_on date,
  third_party_payer boolean not null default false,
  -- "converted from or to a virtual asset" (RE-114).
  virtual_asset_conversion public.virtual_asset_conversion not null default 'none',
  -- Mixers and privacy coins (DG-222). True blocks "proceed".
  anonymity_enhanced boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (org_id, deal_id) references public.deals (org_id, id),
  foreign key (org_id, payer_party_id) references public.parties (org_id, id)
);
create index payments_deal_idx on public.payments (deal_id);
create index payments_payer_idx on public.payments (payer_party_id);
create index payments_org_idx on public.payments (org_id);

-- Buyer and seller links. Only the SHA-256 of the token is stored.
create table public.links (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  party_id uuid not null,
  deal_id uuid,
  -- The step the link opens. Named by packages/core, not a closed set here.
  purpose text not null check (purpose ~ '^[a-z][a-z0-9_]*$'),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  foreign key (org_id, party_id) references public.parties (org_id, id),
  foreign key (org_id, deal_id) references public.deals (org_id, id)
);
create index links_party_idx on public.links (party_id);
create index links_deal_idx on public.links (deal_id);
create index links_org_idx on public.links (org_id);

-- ---------------------------------------------------------------------------
-- Checks
-- ---------------------------------------------------------------------------

-- Results come from the provider through the server. status and review_answer
-- keep the provider's own words, so they are not closed sets here.
create table public.verifications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  party_id uuid not null,
  provider text not null check (provider in ('sumsub')),
  provider_reference text,
  level text,
  status text not null,
  review_answer text,
  result_hash text check (result_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  foreign key (org_id, party_id) references public.parties (org_id, id)
);
create index verifications_party_idx on public.verifications (party_id, created_at desc);
create index verifications_org_idx on public.verifications (org_id);

create table public.screenings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  party_id uuid not null,
  list_id text not null,
  list_version_hash text not null check (list_version_hash ~ '^[0-9a-f]{64}$'),
  -- Named by the screening module in packages/core, not a closed set here.
  result text not null check (result ~ '^[a-z][a-z0-9_]*$'),
  matches jsonb not null default '[]'::jsonb check (jsonb_typeof(matches) = 'array'),
  created_at timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, party_id) references public.parties (org_id, id)
);
create index screenings_party_idx on public.screenings (party_id, created_at desc);
create index screenings_org_idx on public.screenings (org_id);

-- The officer's call on one list entry for one party. Keyed by party and list
-- entry so it survives re-screening. Append-only: a changed call is a new row.
create table public.match_decisions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  party_id uuid not null,
  list_entry_reference text not null,
  screening_id uuid,
  decision public.match_decision_kind not null,
  reason text not null check (length(btrim(reason)) > 0),
  decided_by uuid not null references auth.users (id),
  decided_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (org_id, party_id) references public.parties (org_id, id),
  foreign key (org_id, screening_id) references public.screenings (org_id, id)
);
create index match_decisions_party_idx on public.match_decisions (party_id, list_entry_reference, decided_at desc);
create index match_decisions_org_idx on public.match_decisions (org_id);

-- Source of funds is verified in every property transaction (RE-030). Source
-- of wealth is the second row type, for higher-risk customers.
create table public.source_of_funds (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  party_id uuid not null,
  deal_id uuid,
  kind public.funds_kind not null default 'funds',
  source_type text not null check (source_type ~ '^[a-z][a-z0-9_]*$'),
  description text,
  document_paths text[] not null default '{}',
  verified_by uuid references auth.users (id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  check ((verified_by is null) = (verified_at is null)),
  foreign key (org_id, party_id) references public.parties (org_id, id),
  foreign key (org_id, deal_id) references public.deals (org_id, id)
);
create index source_of_funds_party_idx on public.source_of_funds (party_id);
create index source_of_funds_deal_idx on public.source_of_funds (deal_id);
create index source_of_funds_org_idx on public.source_of_funds (org_id);

-- Append-only. factors is a list, each item with weight, reason and the id of
-- the evidence event.
create table public.risk_assessments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  subject_type public.subject_kind not null,
  subject_id uuid not null,
  score numeric(8,2) not null,
  rating public.risk_rating not null,
  factors jsonb not null default '[]'::jsonb check (jsonb_typeof(factors) = 'array'),
  engine_version text not null,
  pack_version text not null,
  created_at timestamptz not null default now()
);
create index risk_assessments_subject_idx on public.risk_assessments (org_id, subject_type, subject_id, created_at desc);

create table public.enhanced_checks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  subject_type public.subject_kind not null,
  subject_id uuid not null,
  measure text not null check (length(btrim(measure)) > 0),
  finding text not null check (length(btrim(finding)) > 0),
  recorded_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);
create index enhanced_checks_subject_idx on public.enhanced_checks (org_id, subject_type, subject_id);

-- ---------------------------------------------------------------------------
-- Decisions and reports
-- ---------------------------------------------------------------------------

-- Append-only. officer_user_id must be an officer or deputy officer of the
-- organisation, or a managed officer named for it. A trigger checks.
create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  subject_type public.subject_kind not null,
  subject_id uuid not null,
  decision public.decision_kind not null,
  reason text not null check (length(btrim(reason)) > 0),
  officer_user_id uuid not null references auth.users (id),
  -- Set by a trigger to the clock time of the insert, so "the latest
  -- decision" is well defined.
  decided_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default now()
);
create index decisions_subject_idx on public.decisions (org_id, subject_type, subject_id, decided_at desc);

-- Officer-only. No agent, viewer or developer can learn that a row exists.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  type public.report_type not null,
  deal_id uuid,
  party_id uuid,
  status public.report_status not null default 'draft',
  -- Id of the sector pack rule that raised the draft.
  trigger_rule_id text,
  due_at timestamptz,
  -- An HRC or HRCA transaction may only go ahead three working days after
  -- reporting (DG-317, DG-318).
  hold_until timestamptz,
  goaml_reference text,
  filed_by uuid references auth.users (id),
  filed_at timestamptz,
  payload jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, deal_id) references public.deals (org_id, id),
  foreign key (org_id, party_id) references public.parties (org_id, id),
  constraint reports_filed_fields check (
    (status = 'filed' and goaml_reference is not null and filed_by is not null and filed_at is not null)
    or (status <> 'filed' and goaml_reference is null and filed_by is null and filed_at is null)
  )
);
create index reports_org_idx on public.reports (org_id, status, due_at);
create index reports_deal_idx on public.reports (deal_id);
create index reports_party_idx on public.reports (party_id);

-- Append-only record of each "Mark as filed in goAML" action. Inserting a row
-- is what moves the report to filed.
create table public.report_filings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  report_id uuid not null,
  goaml_reference text not null check (length(btrim(goaml_reference)) > 0),
  filed_by uuid not null references auth.users (id),
  filed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (report_id),
  foreign key (org_id, report_id) references public.reports (org_id, id)
);
create index report_filings_org_idx on public.report_filings (org_id);

-- ---------------------------------------------------------------------------
-- Record
-- ---------------------------------------------------------------------------

-- Append-only, hash-chained per organisation. seq, prev_hash, hash and
-- created_at are set by a trigger and cannot be supplied. The chain rule and
-- the canonical text are documented in the integrity migration.
create table public.events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  seq bigint not null check (seq >= 1),
  subject_type text not null check (subject_type ~ '^[a-z][a-z0-9_]*$'),
  subject_id uuid not null,
  -- A stable code such as verification.completed.
  kind text not null check (kind ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$'),
  -- A user id, or a system actor such as system:cron.
  actor text not null check (
    actor ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or actor ~ '^system:[a-z0-9_.:-]+$'
  ),
  actor_user_id uuid generated always as (
    case
      when actor ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then actor::uuid
    end
  ) stored references auth.users (id),
  -- One line, at most 200 characters, no personal data. The checks mirror
  -- summaryProblems() in packages/core/src/platform/events.ts.
  summary text not null,
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  officer_only boolean not null default false,
  prev_hash text not null check (prev_hash ~ '^[0-9a-f]{64}$'),
  hash text not null check (hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  unique (org_id, seq),
  unique (org_id, id),
  constraint events_summary_one_short_line
    check (length(btrim(summary)) > 0 and length(summary) <= 200 and summary !~ '[\r\n]'),
  constraint events_summary_no_email
    check (summary !~ '[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+'),
  constraint events_summary_no_long_number
    check (summary !~ '\d([\s.\-]?\d){6,}'),
  constraint events_summary_no_id_number
    check (summary !~* '\mDEMO-[A-Z0-9]'),
  -- Anything about a report is officer-only, so no caller can forget the flag.
  constraint events_about_reports_are_officer_only
    check (officer_only or (subject_type not in ('report', 'report_filing') and kind !~ '^report'))
);
create index events_subject_idx on public.events (org_id, subject_type, subject_id, seq);

-- Issued buyer files and inspection packs. Append-only. The app recomputes
-- root_hash before serving and refuses a mismatch.
create table public.files (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  kind public.file_kind not null,
  subject_type public.file_subject_kind not null,
  subject_id uuid not null,
  manifest jsonb not null check (jsonb_typeof(manifest) = 'object'),
  root_hash text not null check (root_hash ~ '^[0-9a-f]{64}$'),
  storage_path text not null,
  retain_until date,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (org_id, id),
  -- An inspection pack is about the organisation, a buyer file is not.
  check ((kind = 'inspection_pack') = (subject_type = 'organisation'))
);
create index files_subject_idx on public.files (org_id, subject_type, subject_id);

-- A buyer file shared with a developer organisation, with the consent event
-- that allows it. Append-only.
create table public.shares (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  file_id uuid not null,
  to_org_id uuid not null references public.organisations (id),
  consent_event_id uuid not null,
  shared_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  unique (file_id, to_org_id),
  check (to_org_id <> org_id),
  foreign key (org_id, file_id) references public.files (org_id, id),
  foreign key (org_id, consent_event_id) references public.events (org_id, id)
);
create index shares_to_org_idx on public.shares (to_org_id, file_id);
create index shares_org_idx on public.shares (org_id);

-- Who opened what. Append-only. org_id is the organisation whose content was
-- read, viewer_org_id is the reader's organisation.
create table public.access_log (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  file_id uuid,
  -- Set when the read happened under emergency access.
  emergency_access_id uuid,
  -- What was read under emergency access when it was not a file.
  subject_type text check (subject_type ~ '^[a-z][a-z0-9_]*$'),
  subject_id uuid,
  viewer_user_id uuid not null references auth.users (id),
  viewer_org_id uuid not null references public.organisations (id),
  -- Set by a trigger to the time of the insert.
  at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (file_id is not null or emergency_access_id is not null),
  foreign key (org_id, file_id) references public.files (org_id, id),
  foreign key (org_id, emergency_access_id) references public.emergency_access (org_id, id)
);
create index access_log_org_idx on public.access_log (org_id, at desc);
create index access_log_file_idx on public.access_log (file_id, at desc);
create index access_log_viewer_org_idx on public.access_log (viewer_org_id, at desc);

-- Retention runs five years from the latest of five events (DG-343).
create table public.retention_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  subject_type public.subject_kind not null,
  subject_id uuid not null,
  kind public.retention_event_kind not null,
  occurred_on date not null,
  recorded_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index retention_events_subject_idx on public.retention_events (org_id, subject_type, subject_id, occurred_on desc);

-- The purge job must honour these (brief, section 15).
create table public.legal_holds (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  subject_type public.subject_kind not null,
  subject_id uuid not null,
  reason text not null check (length(btrim(reason)) > 0),
  placed_by uuid not null references auth.users (id),
  released_at timestamptz,
  created_at timestamptz not null default now()
);
create index legal_holds_subject_idx on public.legal_holds (org_id, subject_type, subject_id);

-- ---------------------------------------------------------------------------
-- Phase 2
-- ---------------------------------------------------------------------------

create table public.programme_documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  kind public.programme_document_kind not null,
  version integer not null check (version >= 1),
  body_path text not null,
  approved_by uuid references auth.users (id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, kind, version),
  check ((approved_by is null) = (approved_at is null))
);

create table public.training_records (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id),
  user_id uuid not null references auth.users (id),
  course text not null check (length(btrim(course)) > 0),
  completed_on date not null,
  evidence_path text,
  created_at timestamptz not null default now()
);
create index training_records_org_idx on public.training_records (org_id, user_id);
