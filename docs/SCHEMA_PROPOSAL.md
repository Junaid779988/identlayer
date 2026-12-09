# Schema proposal

Status: proposal for M2. It starts from section 11 of the build brief and changes it where the regulatory map requires. It has **not** been reconciled with the existing Supabase migrations, because the repository was empty when this was written (open question 1). Names that clash with existing tables will follow the existing ones.

Row ids refer to `docs/REGULATORY_MAP.md`.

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

## Tables

### Organisations and people

- **organizations**: `type` (`brokerage`, `developer`, `managed_service`, `platform`), `name`, `slug`, `trade_licence_number`, `licensing_authority`, `jurisdiction_kind`, `goaml_org_reference`, `branding jsonb` (logo path, accent colour), `sector_pack_ids text[]`, `plan`.
- **memberships**: `org_id`, `user_id`, `role` (`owner`, `admin`, `officer`, `deputy_officer`, `agent`, `viewer`), `mfa_required boolean` (true for every role except `agent` and `viewer`).
- **managed_assignments**: `managed_org_id`, `client_org_id`, `user_id`, `named_as_officer boolean`. Scopes our own officers to assigned clients.
- **officer_approvals**: `org_id`, `user_id`, `kind`, `outsourced`, `moet_approval_reference`, `document_path`, `approved_at`. Append-only.
- **emergency_access**: `platform_user_id`, `org_id`, `reason`, `granted_at`, `expires_at`. Append-only. Every read under it writes to `access_log`.

### Parties and deals

- **parties**: `org_id`, `kind` (`individual`, `company`, `legal_arrangement`), `display_name`, `residence_country`, `nationality_country`, `sumsub_applicant_id`, `risk_rating`, `status`.
- **party_links**: `parent_party_id`, `child_party_id`, `role` (`owner`, `director`, `shareholder`, `signatory`, `representative`), `ownership_percent numeric(5,2)`, `control_basis`, `is_nominee`.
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
- **report_filings**: append-only record of each "Mark as filed in goAML" action.

### Record

- **events**: `org_id`, `seq bigint`, `subject_type`, `subject_id`, `kind`, `actor_user_id`, `summary`, `payload_hash`, `prev_hash`, `hash`. Append-only, hash-chained per organisation: `hash = sha256(prev_hash || canonical row)`. Events about reports carry `officer_only = true` and are hidden from agents and developers by policy, so the agent's file spine never reveals a report.
- **files**: issued buyer files and inspection packs: `kind`, `subject_id`, `manifest jsonb`, `root_hash`, `storage_path`, `retain_until`. Append-only. The hash is recomputed before serving and a mismatch is refused.
- **shares**: `file_id`, `to_org_id`, `consent_event_id`, `shared_by`. Append-only.
- **access_log**: `file_id`, `viewer_user_id`, `viewer_org_id`, `at`. Append-only.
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
