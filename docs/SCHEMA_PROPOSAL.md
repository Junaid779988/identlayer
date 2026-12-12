# Schema proposal

Status: written for M2 as a proposal, from section 11 of the build brief, changed where the regulatory map requires. Reconciled with `supabase/migrations` on 10 December 2026 (docs pass, open question 1): the migrations create 46 tables in four schemas, every one listed in "Tables in the migrations" below with its owner, its row-level security and its append-only rules. `packages/db/src/schema-proposal.test.ts` fails when a migration creates a table this document does not list, when this document lists one no migration creates, and when the owner, row-level security or append-only rule written here differs from the migrated database. Where the proposal and the migrations differ, the migrations win; the differences are in "Where the build differs from the proposal".

Row ids refer to `docs/REGULATORY_MAP.md`.

## Tables in the migrations

Read from the migrated database (PGlite in the test, and a throwaway Postgres 16 with `scripts/db-test.sh`, 10 December 2026), not from the migration text alone, so a table made in a loop is not missed.

What the columns mean:
- **Owner**: the Postgres role that owns the table. Every table is created by the migration role, `postgres`, as on a Supabase project. "Written by" names who writes rows in practice.
- **Row-level security**: "on, forced" means enabled and forced, so it binds the table owner too; "off" means the table sits in a schema no signed-in role can reach (`app`), and only the server (the service role) or a `security definer` function touches it. `service_role` bypasses policies on every Supabase project, never the triggers.
- **Append-only**: "yes" means a trigger refuses every update and delete for every role (`app.reject_change`, error `IL001`, `enable always`, so it fires under replication too); "guarded" means a trigger lets only the changes named in the next column through; "no" means rows may change or go under the policies and grants named. Every table marked "yes" or "guarded" also refuses `truncate` by trigger, except `public.parties` and `public.deals`, which no role but their owner may truncate (no grant).

### Schema `public` (reached through the Data API under row-level security)

The policies are for the `authenticated` role and call helpers in schema `app` (`app.can_read_org`, `app.can_manage_org`, `app.is_officer`, `app.can_decide` (core `decidersOf` through `app.decides_for`, `20261211110000_deciders_follow_approval.sql`), `app.can_read_reports`, `app.can_write_reports`, `app.is_agent` with `app.agent_sees_deal` and `app.agent_sees_party`, `app.is_managed_officer`, `app.is_platform_admin`); `supabase/migrations/20261208100300_row_level_security.sql` explains them. Every `public` table except `public.events` also refuses writes by members of a suspended or read only organisation (`app.refuse_write_when_held`, `ILT02`, open question 161); events stay open so that a held organisation's reads are still recorded, with the state kinds guarded by `events_emergency_guard` and the officer kinds by `events_insert` (question 59). A row never moves to another organisation (`IL004`).

| Table | First migration | Owner | Row-level security | Append-only | Who reads and writes |
|---|---|---|---|---|---|
| `public.organisations` | `20261208100000_schema.sql` | `postgres` | on, forced | no | Read by members, assigned managed officers and platform admins. Owner and admin update the name, licence, authority, jurisdiction, goAML reference and branding only; a write through the Data API leaves `organisation.record_written`. The sector packs change only under `organisations_sector_guard`. No delete. |
| `public.memberships` | `20261208100000_schema.sql` | `postgres` | on, forced | no | Read by the person, fellow members, managed officers and platform admins. The owner adds officers and deputies and changes or removes anyone; an admin changes or removes agents and viewers only. Every change writes an event (`memberships_audit`). |
| `public.managed_assignments` | `20261208100000_schema.sql` | `postgres` | on, forced | no | Read by the client's owner, admin, officers and deputies, the desk's owner and admin, the assigned officer and platform admins. No write policy: the server writes, and every change writes an event (`managed_assignments_audit`, open question 145). |
| `public.officer_approvals` | `20261208100000_schema.sql` | `postgres` | on, forced | yes | Owner or admin inserts an upload (no `approved_at`); the platform's acceptance is a second row from the server. Read by owner, admin, officers, deputies, managed officers and platform admins. |
| `public.emergency_access` | `20261208100000_schema.sql` | `postgres` | on, forced | yes | A platform admin inserts their own grant (one live grant per person and organisation). Read by platform admins, the organisation's owner, officers and deputies, and managed officers. |
| `public.parties` | `20261208100000_schema.sql` | `postgres` | on, forced | guarded | Read and written by those who manage the organisation and by an agent for parties they see. Delete is refused while evidence points at the party (`parties_keep_evidence`); a hold is kept off the status (`keep_hold_off_status`); an outcome status needs a matching decision (`status_needs_decision`, `IL003`); the risk rating comes only from a risk assessment. |
| `public.party_links` | `20261208100000_schema.sql` | `postgres` | on, forced | no | Read, written and deleted by those who manage the organisation and by an agent who sees the parties. |
| `public.deals` | `20261208100000_schema.sql` | `postgres` | on, forced | guarded | Read and written by those who manage the organisation and by the deal's agent. Delete is refused while evidence points at the deal (`deals_keep_evidence`); holds and outcome statuses as for parties; the agent is guarded (`deals_agent_guard`); expected payment methods are set once (`deals_expected_payment_methods_once`). |
| `public.deal_parties` | `20261208100000_schema.sql` | `postgres` | on, forced | no | Read by those who read the organisation and by the deal's agent; inserted by managers or the agent; deleted by managers. |
| `public.payments` | `20261208100000_schema.sql` | `postgres` | on, forced | no | Read by those who read the organisation and the deal's agent; inserted by managers or the agent; updated by officers. |
| `public.links` | `20261208100000_schema.sql` | `postgres` | on, forced | no | Read, inserted and updated by managers and by an agent who sees the party and deal. Only the token's hash is stored. |
| `public.verifications` | `20261208100000_schema.sql` | `postgres` | on, forced | no | Read by those who read the organisation and an agent who sees the party. No write policy: the server writes. |
| `public.screenings` | `20261208100000_schema.sql` | `postgres` | on, forced | no | Read by those who read the organisation (not agents). The server writes; a monitoring answer older than the one held is refused (`screenings_provider_order`, open question 147). |
| `public.match_decisions` | `20261208100000_schema.sql` | `postgres` | on, forced | yes | Inserted in their own name by someone who may decide; read by those who read the organisation. A changed call is a new row. |
| `public.source_of_funds` | `20261208100000_schema.sql` | `postgres` | on, forced | no | Read by those who read the organisation and an agent who sees the party; inserted by managers, agents and officers (only an officer sets `verified_by`, in their own name); updated by officers. |
| `public.risk_assessments` | `20261208100000_schema.sql` | `postgres` | on, forced | yes | Inserted by officers; read by those who read the organisation. |
| `public.enhanced_checks` | `20261208100000_schema.sql` | `postgres` | on, forced | no | Inserted by an officer in their own name; read by those who read the organisation. No update or delete policy or grant for anyone signed in; no trigger stops the server. |
| `public.decisions` | `20261208100000_schema.sql` | `postgres` | on, forced | yes | Inserted in their own name by someone who may decide (`app.can_decide`, checked again by `decisions_guard`, `IL002`); read by those who read the organisation. Writing one sets the subject's status. |
| `public.reports` | `20261208100000_schema.sql` | `postgres` | on, forced | guarded | Read only by those who read reports and written by those who write them: no policy names agents, viewers or developers. A report starts as a draft, moves draft to ready to filed only, becomes filed only through `report_filings`, and is never deleted (`reports_guard`). |
| `public.report_filings` | `20261208100000_schema.sql` | `postgres` | on, forced | yes | Inserted in their own name by someone who writes reports and may decide; read by those who read reports. |
| `public.events` | `20261208100000_schema.sql` | `postgres` | on, forced | yes | Hash-chained per organisation (`events_chain`). Inserted in one's own name, except kinds only the platform or the server write (officer approval, organisation state, second factor, emergency access, operator tasks). Read under `app.can_read_reports` and, for a desk, its own record lines (`app.reads_own_desk_record`); officer-only events never reach agents or developers. |
| `public.files` | `20261208100000_schema.sql` | `postgres` | on, forced | yes | Inserted by officers, and by the owner for inspection packs only (open question 180). Read under `app.can_read_file`. One ZIP per inspection pack (unique index `files_one_zip_per_pack`). |
| `public.shares` | `20261208100000_schema.sql` | `postgres` | on, forced | yes | Inserted by an officer in their own name, only with the buyer's consent event and to a confirmed developer. Read by those who read the organisation and by members of the organisation shared with. A withdrawal is a `file.share_withdrawn` event, not a change to the row, and a withdrawn share opens nothing (`app.share_withdrawn`). |
| `public.access_log` | `20261208100000_schema.sql` | `postgres` | on, forced | yes | Inserted by the reader in their own name, for a file they may read or that was shared with their organisation, or under their own live emergency access. A platform owner's or admin's opening of an unclaimed officer approval document names its `stored_path` alone and is written by the server only (`20261211281500_unclaimed_document_reads.sql`). Read by those who read the organisation, by the reader, and by the reading organisation's owner and admin; reads under emergency access and subject reads by the organisation's officers, deputies and owner, managed officers and the reader. |
| `public.retention_events` | `20261208100000_schema.sql` | `postgres` | on, forced | no | Inserted by officers in their own name; read by those who read reports. No update or delete policy or grant for anyone signed in. |
| `public.legal_holds` | `20261208100000_schema.sql` | `postgres` | on, forced | guarded | Placed and released by those who write reports; read by those who read reports. A hold is placed live, released once with who and why, and never deleted (`legal_holds_guard`). One live hold per record. |
| `public.programme_documents` | `20261208100000_schema.sql` | `postgres` | on, forced | no | Read by those who read the organisation, and by agents for approved policies; written by managers. |
| `public.training_records` | `20261208100000_schema.sql` | `postgres` | on, forced | no | Read by those who read the organisation and by the person; inserted by managers. |
| `public.status_holds` | `20261210200000_hold_kept_from_status.sql` | `postgres` | on, forced | no | One row per deal or party on hold. Read by those who read decisions; written only by the trigger `app.keep_hold_off_status`. Nobody signed in may write it. |

### Schema `app` (no signed-in role has usage; the server and functions only)

| Table | First migration | Owner | Row-level security | Append-only | Who reads and writes |
|---|---|---|---|---|---|
| `app.officer_approval_waiting` | `20261210170000_one_waiting_officer_approval.sql` | `postgres` | off | no | The one officer approval upload waiting per organisation. No role holds any grant; only the `security definer` trigger `app.officer_approval_wait` adds and removes the row. Not evidence. |
| `app.billing_records` | `20261210200100_billing_records.sql` | `postgres` | off | yes | Stripe subscription snapshots and overage reports. The service role selects and inserts. |
| `app.retention_settings` | `20261210210000_retention_and_jobs.sql` | `postgres` | off | no | One row: whether the purge may run (off until open question 137). No row trigger: it is kept by grants alone. The service role holds select only and nothing signed in holds any grant, so only the owner, in a migration, may change it. Truncate refused by trigger. |
| `app.retention_purges` | `20261210210000_retention_and_jobs.sql` | `postgres` | off | yes | Every call of `app.retention_purge`, refused or not. Written by that function; the service role selects. |
| `app.job_runs` | `20261210210000_retention_and_jobs.sql` | `postgres` | off | yes | The scheduled jobs' log. The service role selects and inserts. |
| `app.job_marks` | `20261210210000_retention_and_jobs.sql` | `postgres` | off | yes | A key per piece of work done once (a reminder, an expired link). The service role selects and inserts. |
| `app.webhook_deliveries_seen` | `20261210241000_sumsub_webhook_seen.sql` | `postgres` | off | no | Webhook deliveries already handled, by provider and hash of the raw body. The service role selects, inserts, and deletes a key when its own handling failed so the retry is handled. A ledger, not evidence. |
| `app.rate_limit_windows` | `20261210254100_shared_rate_limits.sql` | `postgres` | off | no | Rate limit counters shared by every instance. No role holds a grant; written by `app.rate_limit_hit` only, which deletes windows older than two. A counter, not evidence. |
| `app.list_snapshots` | `20261210254200_list_snapshots.sql` | `postgres` | off | yes | List snapshots accepted under the 80 per cent rule (open question 139). The service role selects and inserts; nothing writes yet. |
| `app.invitations` | `20261210260000_team_invitations_and_org_states.sql` | `postgres` | off | guarded | Team invitations: hashed address and token, role, state. The service role selects, inserts and updates. A row changes once, from pending to accepted (before it ends), withdrawn, or expired (after it ends), and is never deleted (`invitations_guard`, `invitations_no_delete`). The insert counts the seat under a lock (`invitations_seat_lock`). |

### Schema `api_records` (the public API's records; the service role only)

Row-level security is on and forced with no policy on every table, and `anon` and `authenticated` hold no right on the schema, so a grant given by mistake still reads and writes nothing.

| Table | First migration | Owner | Row-level security | Append-only | Who reads and writes |
|---|---|---|---|---|---|
| `api_records.keys` | `20261210201000_api_records.sql` | `postgres` | on, forced | guarded | API keys (hash, prefix, scopes). Never deleted; nothing but the revocation (once) and the last use (forward only) changes (`app.api_record_changes`). |
| `api_records.webhook_endpoints` | `20261210201000_api_records.sql` | `postgres` | on, forced | guarded | Never deleted; only turned off, once. |
| `api_records.webhook_deliveries` | `20261210201000_api_records.sql` | `postgres` | on, forced | guarded | Never deleted; what is sent never changes; the state, next try and lease change, and attempts are only added to. |
| `api_records.idempotency` | `20261210201000_api_records.sql` | `postgres` | on, forced | no | Idempotency answers; deleted after 24 hours. The service role selects, inserts, updates and deletes. |
| `api_records.requests` | `20261210201000_api_records.sql` | `postgres` | on, forced | yes | The request log. The service role selects and inserts. |
| `api_records.snapshots` | `20261210201000_api_records.sql` | `postgres` | on, forced | no | The last webhook snapshot per organisation, replaced by the next. |

### Schema `private_files`

| Table | First migration | Owner | Row-level security | Append-only | Who reads and writes |
|---|---|---|---|---|---|
| `private_files.objects` | `20261210201100_private_storage.sql` | `postgres` | on, forced | yes | The checksum ledger of what the app stored in Supabase Storage (bucket, path, SHA-256, size), checked on every read. The service role selects and inserts; no policy. Supabase's own `storage.objects` and `storage.buckets` are not ours and are not listed: the migration adds a policy to them (open question 124). |

## Where the build differs from the proposal

- `organizations` is `organisations` (M2).
- `events` keeps `actor` (text: a user id, `system:...` or a key) beside `actor_user_id`, and `officer_only`.
- Tables the proposal did not have: `status_holds` (a hold kept off the status, tipping off), and every table in `app`, `api_records` and `private_files` above.
- Columns added since: `organisations.settings`, `deals.api_client` and `deals.expected_payment_methods`, `match_decisions.list_entry_hash`, `risk_assessments.subject_ref`, `subject_key`, `append_seq` and `country_list`, `screenings.provider_observed_at`, `shares.consent_event_hash`, `source_of_funds.amount_aed`, `verifications.reject_type`, `legal_holds.released_by` and `release_reason`, `reports.trigger_key` and `marked_ready_by`; `created_by` on several tables. The migrations hold the column lists.
- Append-only goes further than the proposal's test 3: `risk_assessments` and `emergency_access` are append-only too, `reports` and `legal_holds` are guarded, and `parties` and `deals` cannot be deleted while evidence points at them. `enhanced_checks` and `retention_events` have no update or delete policy for anyone signed in, but no trigger refuses the server (open question 187).

## Rules for every table

- `id uuid primary key`, `org_id uuid not null` (except `organizations`), `created_at timestamptz not null default now()`.
- Row-level security is on for every table. Policies read the caller's role from `memberships`, never from a client claim alone.
- Append-only tables reject `update` and `delete` with a trigger, in the same way the existing migrations do for `deal_events` and `dd_files`.
- Amounts are `numeric(18,2)` in AED. Dates of events in the real world are `date`; system times are `timestamptz`.
- No personal data in logs or in `events.summary`.

## Changes to the brief's model, and why

| Change | Reason |
|---|---|
| `organizations.licensing_authority` and `organizations.jurisdiction_kind` (`mainland`, `commercial_free_zone`) | MoET supervises only the mainland and commercial free zones (DG-001). The pack is chosen from this. |
| `payments.converted_from_virtual_asset` becomes `virtual_asset_conversion` (`none`, `from_virtual_asset`, `to_virtual_asset`) | The REAR trigger is "converted from or to a virtual asset" (RE-114). |
| `payments.anonymity_enhanced boolean` | Transactions using mixers or privacy coins are barred where ownership cannot be determined (DG-222). True blocks "proceed". |
| `deals.tenure` (`freehold`, `leasehold`, `other`, `unknown`) | The REAR applies to freehold property only (RE-112). `unknown` is treated as freehold by the trigger and shown as a gap. |
| `source_of_funds.verified_by`, `verified_at`, and `source_of_wealth` as a second row type | Source of funds must be verified in every property transaction (RE-030). Source of wealth is added for higher-risk customers. |
| `party_links.control_basis` (`shares`, `voting_rights`, `other_control`, `senior_managing_official`) and `is_nominee` | The 25% test covers shares, voting rights or other control. If nobody meets it, the senior managing official is identified. Nominee and owner are both identified (DG-202). |
| `retention_events` table | Retention runs five years from the latest of five events (DG-343), so the end date moves when an inspection or judgment is recorded. |
| `reports.type` includes `REAR`, `STR`, `SAR`, `HRC`, `HRCA`, `CNMR`, `PNMR`, `AIF`, `AIFT`, `RFI` | The Guidelines list AIF, AIFT and RFI as well (DG-311 to DG-316). CNMR and PNMR have no fields until open question 6 is answered. |
| `reports.hold_until` | An HRC or HRCA transaction may only go ahead three working days after reporting (DG-317, DG-318). |
| `officer_approvals.kind` (`officer`, `deputy`), `outsourced boolean` | A deputy is optional (DG-085). An outsourced officer is allowed under conditions, which the managed service relies on. |
| `legal_holds` table | The purge job must honour legal holds (brief, section 15). |

## Tables as proposed (M0)

The proposal as written on 8 December 2026, kept for its reasons. The tables above are what was built.

### Organisations and people

- **organizations**: `type` (`brokerage`, `developer`, `managed_service`, `platform`), `name`, `slug`, `trade_licence_number`, `licensing_authority`, `jurisdiction_kind`, `goaml_org_reference`, `branding jsonb` (logo path, accent colour), `sector_pack_ids text[]`, `plan`.
- **memberships**: `org_id`, `user_id`, `role` (`owner`, `admin`, `officer`, `deputy_officer`, `agent`, `viewer`), `mfa_required boolean` (true for every role except `agent` and `viewer`).
- **managed_assignments**: `managed_org_id`, `client_org_id`, `user_id`, `named_as_officer boolean`, `client_plan` (the client's plan when the assignment was made, written once, 20261211274500_desk_assignment_plan.sql). Scopes our own officers to assigned clients.
- **officer_approvals**: `org_id`, `user_id`, `kind`, `outsourced`, `moet_approval_reference`, `document_path`, `approved_at`. Append-only.
- **emergency_access**: `platform_user_id`, `org_id`, `reason`, `granted_at`, `expires_at`. Append-only. Every read under it writes to `access_log`.

### Parties and deals

- **parties**: `org_id`, `kind` (`individual`, `company`, `legal_arrangement`), `display_name`, `residence_country`, `nationality_country`, `sumsub_applicant_id`, `risk_rating`, `status`, `beneficiary_class` (a trust's beneficiaries recorded as a class, ER-058; trusts pass, `20261211213100_trust_parties.sql`).
- **party_links**: `parent_party_id`, `child_party_id`, `role` (`owner`, `director`, `shareholder`, `signatory`, `representative`, and beneath a legal arrangement only `trustee`, `settlor`, `beneficiary`, `protector`, ER-058, trusts pass), `ownership_percent numeric(5,2)`, `control_basis`, `is_nominee`.
- **deals**: `org_id`, `sector`, `type` (`sale`, `purchase`), `emirate`, `community`, `unit`, `permit_or_title_reference`, `tenure`, `price_aed`, `status`, `agent_user_id`.
- **deal_parties**: `deal_id`, `party_id`, `side` (`buyer`, `seller`).
- **payments**: `deal_id`, `payer_party_id`, `method` (`bank_transfer`, `cheque`, `cash`, `virtual_asset`, `mortgage`, `other`), `amount_aed`, `paid_on`, `third_party_payer boolean`, `virtual_asset_conversion`, `anonymity_enhanced`.
- **links**: `party_id`, `deal_id`, `purpose`, `token_hash`, `expires_at`, `used_at`. The token itself is never stored.

### Checks

- **verifications**: `party_id`, `provider`, `provider_reference`, `level`, `status`, `review_answer`, `result_hash`.
- **screenings**: `party_id`, `list_id`, `list_version_hash`, `result`, `matches jsonb`.
- **match_decisions**: `party_id`, `list_entry_reference`, `screening_id`, `decision` (`false_positive`, `partial`, `confirmed`), `reason`, `decided_by`, `decided_at`. Keyed by party and list entry so a call survives re-screening. Append-only: a changed call is a new row.
- **source_of_funds**: `party_id`, `deal_id`, `kind` (`funds`, `wealth`), `source_type`, `description`, `document_paths text[]`, `verified_by`, `verified_at`.
- **risk_assessments**: `subject_type`, `subject_id`, `score`, `rating`, `factors jsonb` (each with weight, reason and evidence event id), `engine_version`, `pack_version`. Append-only.
- **enhanced_checks**: `subject_type`, `subject_id`, `measure`, `finding`, `recorded_by`. A high rating blocks "proceed" until at least one exists.

### Decisions and reports

- **decisions**: `subject_type` (`deal`, `party`), `subject_id`, `decision` (`proceed`, `proceed_after_enhanced_checks`, `decline`, `exit_relationship`, `hold`), `reason`, `officer_user_id`. Append-only. `officer_user_id` must hold `officer` or `deputy_officer` in the organisation, or be a managed officer named for it. Enforced by a trigger, not only by policy.
- **reports**: `org_id`, `type`, `deal_id`, `party_id`, `status` (`draft`, `ready`, `filed`), `trigger_rule_id`, `due_at`, `hold_until`, `goaml_reference`, `filed_by`, `filed_at`, `payload jsonb`. Readable by `officer`, `deputy_officer` and `owner` only. There is no policy for `agent`, `viewer` or developer organisations at all, so a select returns no rows and an insert or update fails.
- **report_filings**: append-only record of each "Mark as filed in goAML" action. `filed_at` is when it was recorded here (stamped by the database); `goaml_filed_on` is the Dubai day the officer says they filed in goAML, never after the Dubai day of `filed_at` (`20261210301000_goaml_filed_on.sql`, parity review).

### Record

- **events**: `org_id`, `seq bigint`, `subject_type`, `subject_id`, `kind`, `actor_user_id`, `summary`, `payload_hash`, `prev_hash`, `hash`. Append-only, hash-chained per organisation: `hash = sha256(prev_hash || canonical row)`. Events about reports carry `officer_only = true` and are hidden from agents and developers by policy, so the agent's file spine never reveals a report.
- **files**: issued buyer files and inspection packs: `kind`, `subject_id`, `manifest jsonb`, `root_hash`, `storage_path`, `retain_until`. Append-only. The hash is recomputed before serving and a mismatch is refused.
- **shares**: `file_id`, `to_org_id`, `consent_event_id`, `shared_by`. Append-only.
- **access_log**: `file_id`, `viewer_user_id`, `viewer_org_id`, `at`; `stored_path` for the platform's opening of an unclaimed officer approval document, which has no file row (leftovers pass). Append-only.
- **retention_events**: `subject_type`, `subject_id`, `kind` (`relationship_ended`, `occasional_transaction_completed`, `inspection_completed`, `final_judgment`, `entity_dissolved`), `occurred_on`. `retentionUntil()` returns the latest date plus the pack's period.
- **legal_holds**: `subject_type`, `subject_id`, `reason`, `placed_by`, `released_at`.

### Phase 2

- **programme_documents**: `kind` (`policy`, `risk_assessment`, `audit_report`), `version`, `body_path`, `approved_by`, `approved_at`.
- **training_records**: `user_id`, `course`, `completed_on`, `evidence_path`.

## Tests that prove the access rules (M2)

1. As `agent`: select from `reports` returns nothing; insert and update fail.
2. As a developer organisation: the same, and `events` with `officer_only` are never returned.
3. As any role, including the service role used by the app: update and delete on `events`, `files`, `access_log`, `shares`, `decisions`, `match_decisions`, `report_filings` and `officer_approvals` fail.
4. A decision inserted with an `officer_user_id` who is not an officer fails.
5. A platform admin without a live `emergency_access` row reads no officer-only content.
