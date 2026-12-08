# Changelog

## M2. Data and access (8 December 2026)

Delivered: five migrations under `supabase/migrations` (28 tables, access helpers, integrity triggers, row-level security, hardening), the test suite under `supabase/tests`, and `scripts/db-test.sh`, which runs everything on a throwaway local Postgres 16.

Accepted:

- As agent, viewer or developer member: selecting from `reports` returns nothing, and insert and update fail.
- Update, delete and truncate fail on `events`, `files`, `access_log` and seven other evidence tables, for signed-in users, the service role, the table owner and a superuser.
- 11,506 assertions pass from a clean database, twice in a row.

A second engineer attacked the first version. Ten attacks worked and are now closed and kept as tests, among them: an admin promoting themselves to officer; error codes that revealed whether a report existed; an agent reopening a declined deal; emergency access with a blank reason; and evidence orphaned by deleting its subject.

Choices that need the owner's eye:

- Agents cannot read screenings, match decisions, decisions, risk assessments or enhanced checks, because a confirmed match means a freeze "without prior notice to the customer" (DG-243). The brief says agents see "parties and checks". This is one policy line to relax.
- The table is named `organisations`.

Not testable here: real Supabase Auth (that `aal2` follows a verified second factor), storage bucket policies, and PostgREST exposure. The local demo seed ("Demo Realty") is delivered with the app foundation.

## M1. Core and design foundation (8 December 2026)

Delivered:

- `packages/core/src/sectors`: the `SectorPack` type, the `ae.real_estate` pack (three REAR triggers, an HRC trigger, officer-raised STR, SAR, CNMR and PNMR, 21 risk factors, 73 red flags, required checks, retention), and empty stubs for `ae.dpms`, `ae.csp` and `ae.auditors`.
- `packages/core/src/engine`: `evaluateTriggers`, `assessRisk`, `cddCompleteness`, `requiredReports`, `retentionUntil`, `canProceed`, ownership tracing and business-day helpers. All pure.
- `packages/core/src/platform`: canonical hashing, the hash-chained event log, file manifests, name matching for Latin and Arabic script, screening, list snapshots with the 80% rule, the signed Sumsub client, link tokens, the store interface, the local store and the caller-scoped store.
- `packages/ui`: tokens, the Tailwind theme, and every card and component in section 6 of the brief.
- `/design`: the living style guide in English and Arabic, with screenshots in `docs/screens/m1`.

Accepted:

- Tests cover every trigger: 54,999 no; 55,000 yes; 30,000 plus 25,000 yes; a virtual asset at any amount; converted from and converted to; leasehold no; unknown tenure yes, with a gap.
- A test fails if any rule lacks a source, or if a cited row or quote differs from the regulatory map.
- The contrast script passes (66 of 66).
- 434 core tests and 50 UI tests pass.
- There were no tanker tests to run: the earlier code never reached the repository.

Each part was then reviewed by a second engineer whose job was to find faults: 21 fixed in the pack and engine, 26 in the platform modules, and a set in the components (no visible focus ring anywhere, touch targets under 44px, floating layer padding).

Two rules are built but marked unconfirmed, and a test pins that list: the five-business-day partial match report, and that a confirmed match is reported as a CNMR.

Readings of mine that the sources do not settle, each logged as an open question: cash is summed per deal with no time window; "the amount" in the cash trigger is read as the cash total; indirect ownership multiplies down a chain and adds across chains; the three-working-day hold starts the working day after the report.

## M0. Map (8 December 2026)

Delivered:

- `docs/REGULATORY_MAP.md`: 645 requirements from five sources, each with source, section, page, a quote checked word for word against the source, and the table or function that will implement it. Part A sets each line of the brief's research against what the sources say.
- `docs/regulatory/requirements.json`: the same rows as data.
- `docs/OPEN_QUESTIONS.md`: 25 questions, each with what it blocks and what the build does meanwhile.
- `docs/SCHEMA_PROPOSAL.md`: the data model, changed where the sources require.
- `packages/ui/tokens.css`: every colour, type, space and radius token from section 6 of the brief.
- `scripts/check-regulatory-map.mjs`: fails if any requirement lacks a source.
- `scripts/check-contrast.mjs`: fails on any text or icon pair below WCAG 2.2 AA.

Checks: both scripts pass (645 of 645 requirements sourced; 66 of 66 colour pairs).

Not accepted yet:

- MoE Circular 05/2022 could not be read (the link returns 404), so the REAR deadline, document list and filing platform have no source.
- The partial-match deadline of five business days has no source in the documents read.
- The existing code was not in the repository, so the schema proposal is not reconciled with the existing migrations, and there are no tanker tests to run.
- No screenshots: M0 has no screens.

Corrections to the brief found while reading:

- The principal law is now Federal Decree-Law No. 10 of 2025 with Cabinet Resolution No. 134 of 2025.
- The third REAR trigger is funds converted from **or to** a virtual asset.
- Source of funds must be verified in every property transaction, not only recorded.
- Retention is five years from the latest of five events, not from one fixed start point.
- The guidance rates the sector's inherent risk as High. It does not say "2024", "mainland" or "residual".
- Three 500 shades were darkened to reach 3:1 contrast: lagoon, saffron and hold.
