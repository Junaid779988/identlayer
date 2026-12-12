# Data: what we store, why, where and for how long

Status: a description of the build as it stands on 11 December 2026, for the owner and for legal review. It is not legal advice. Where a decision has not been made, this says so and points to `docs/OPEN_QUESTIONS.md` (numbers in brackets). Rules are cited from the sector pack, which cites the source; nothing here adds a regulatory fact.

Two data modes exist (`docs/ARCHITECTURE.md`, "Data modes"):

- **Local mode** runs on made-up data in files under `apps/compliance/.data/`. Every person and company in it is fake: names contain "Demo", ID numbers start with `DEMO-`.
- **Supabase mode** stores the same records in Postgres with row-level security and two private storage buckets. It is written and tested (on PGlite and a throwaway Postgres 16) but has never run on a hosted Supabase project (19, 20).

No personal data of a real person is stored anywhere by this build today, and none should be entered into any deployment of it until the questions under "Where it is processed" and "Cross-border transfer" are answered.

## What we store and why

### Customers and their people

| Data | Whose | Why | Where (supabase mode; local mode is `.data/local.json` unless said) |
|---|---|---|---|
| Organisation: name, type (brokerage, developer, managed service, platform), trade licence details, plan, sector packs | The customer | To run the account and name the firm on its own records | `organisations` |
| Workspace settings: how long a new link stays open, which emails go out | The customer | Settings an owner or admin chooses (142) | `organisations.settings` |
| Logo: a PNG or JPEG of at most 512 KB, and its link colour | The customer | Shown on the buyer link, drawn on buyer files issued after it (143) | `organisations.branding`; the image in the officer bucket (the server's only, served by the app) at `branding/<org>/<sha256>.<ext>` (local: `.data/uploads`) |
| Member: name, email, role, whether a second factor is required | Staff of the customer | Access control. A decision must name the officer who made it | `memberships`; sign-in itself in Supabase Auth (local: demo personas, `.data/accounts.json` for sign-ups) |
| Team invitation: role, a hash of the invited address, a hash of the single-use token, its state and dates; never the address or the token | People invited to a customer's team | To add the person with the invited role once they accept, and to count the seat while it waits (54, 153) | `app.invitations`, the service role only (local: the store's `invitations` collection) |
| Officer approval: the person named as officer or deputy, the kind, whether the officer is outsourced, the supervisor's approval reference, the stored document's path, when the platform team accepted it, who recorded it | The customer's compliance officer and deputy | The platform checks the officer is approved before work starts. Decisions follow the latest approval once accepted (58), and so do the deadline reminders, the system's report drafts, consent reads and owner link records: core `decidersOf` counts the officer that approval names and the deputies, nobody while it waits (283, 293) | `officer_approvals`, one row per upload, never edited: a new upload is appended and the earlier one stays on record; the document in the officer bucket at `uploads/<org>/officer/`. `app.officer_approval_waiting` holds one waiting upload per organisation (organisation and upload id only) |
| The owner's upload naming an outsourced desk officer: the supervisor's written approval of the managed desk officer the platform team named for the client, with `outsourced` true and the desk organisation in its event | The client's owner and the desk officer | Only then may the desk officer decide for the client, and only while they stay named on the desk (282, 283) | An `officer_approvals` row like any other upload, appended after the earlier approval; the document in the officer bucket at `uploads/<org>/officer/`; an `officer_approval.submitted` event |
| Managed desk assignments: which desk officer is assigned to which client and whether they are named as its officer, the client's plan when it was made (written once), the reason as a hash in the event | Desk staff and clients | One named officer per client (145) | `managed_assignments` |

### Deals, parties and checks

| Data | Whose | Why | Where |
|---|---|---|---|
| Deal: emirate, community, unit, title or permit reference, tenure, price, the payment methods expected when it starts, whether it was started through the API | The customer | The transaction the checks relate to; expected methods are compared with the payments recorded (166) | `deals`, `deal_parties` |
| Party: name, kind, country of residence and nationality, role on the deal | Buyers, sellers, company owners | Customer checks the law requires before a sale goes ahead | `parties`, `party_links` |
| Ownership: who owns or controls a company, percentages and basis | Company owners | Identifying beneficial owners | `parties`, `party_links` |
| Trust parties: trustee, settlor, beneficiaries or the class of beneficiaries, protector | People behind a trust | Identifying the parties of a trust (ER-058) | `parties` (`beneficiary_class`, written by the server only with its event, cleared only by the retention purge), `party_links` |
| Identity check: provider, the provider's applicant id, status, outcome, hash of the result | Buyers, sellers, owners | Evidence that identity was verified | `verifications` |
| Documents copied from Sumsub: images of identity documents the provider holds | Buyers, sellers, owners | Copied only when the officer asks, and only for a report type whose pack entry lists documents that party answers (134) | The officer bucket at `provider-documents/<org>/<party>/<sha256>.<ext>`, with a manifest per copy at `provider-documents/<org>/<party>/copies/<hash>.json`; an officer-only event per copy and per read |
| Documents uploaded through the link: PDF, JPEG or PNG, at most 10 MB | Buyers, sellers, owners | Source of funds and identity evidence | The officer bucket at `uploads/<org>/<party>/`, named by SHA-256 |
| Screening: lists checked, list version hashes, candidate matches, and for Sumsub's AML case the provider's own view of each hit (kept, never applied) | Buyers, sellers, owners | Sanctions screening, and proof of which list version was used | `screenings` (with the provider's read time, 147) |
| Match decisions: the officer's call and reason, the list entry and a hash of it as it was when the call was made | Officer and party | The record of a human decision on a possible match; a changed entry reads "Needs a new call" (270) | `match_decisions` |
| Source of funds and wealth: type, description, document references | Buyers | Customer checks, and enhanced checks for higher risk | `source_of_funds`, storage |
| Payments: method, amount, date, payer | Buyers | Report triggers such as cash at or above the threshold | `payments` |
| Risk assessments: score, rating, factors with reasons and evidence | Parties and deals | A risk-based approach with a written basis | `risk_assessments`, `enhanced_checks` |
| Decisions: proceed, decline, exit, hold, with the reason and the officer | Officer and party | The software recommends, a named officer decides | `decisions` |
| Holds: that a deal or party is on hold | Officer | Kept out of the status column so an agent cannot see a hold (127) | `status_holds` (local mode: the store's own hold collection, core `status-holds.ts`; the status column never holds `on_hold` in either mode) |
| Reports: type, status, draft content, the goAML reference the officer types, filings with the day the officer says it was filed in goAML | Officer and party | Preparing and tracking reports the officer files in goAML. Nothing is filed by the app | `reports`, `report_filings` |
| Consent: which text version was accepted, when, through which link | Buyers, sellers, owners | Evidence of what the person was told and agreed to (52) | `events` |
| Links: the hash of a link token, its purpose and expiry | Buyers, sellers, owners | Private access for a party without an account | `links` |
| Issued files and shares: manifest, root hash, retention date, who it was shared with | Buyers | Sharing a buyer file with a developer, with consent | `files`, `shares`, and the records bucket |
| Access log: every read of a shared file, every read under emergency access, and every opening of an unclaimed officer approval document by the platform (its stored path) | Developers, platform staff | Evidence of who saw what | `access_log` |
| Events: a hash-chained log of everything that happened | Everyone above | Evidence that is append-only and can be verified | `events` |

### The compliance programme

| Data | Whose | Why | Where |
|---|---|---|---|
| Policies, the business risk assessment and audit reports: kind, version, the stored text's path, who approved it and when | The customer | A written, approved programme kept by version | `programme_documents`; the text in the records bucket under `programme/` |
| Training: the person, the course, the day completed, an evidence path | Staff of the customer | A record of who was trained and when | `training_records` |

### Retention and holds

| Data | Why | Where |
|---|---|---|
| Retention events: which of the pack's events happened on a record, and when | They start and move the retention date | `retention_events` (officer-only: `can_read_reports`) |
| Legal holds: the record, the officer's written reason, who placed it, when it was released and why | A hold stops the purge; placed and released by the named officer only, one live hold per record | `legal_holds`, never edited or deleted, the release recorded once |
| Purge settings: whether the purge may run, who approved it and when | Off until the owner approves (137) | `app.retention_settings` (one row) |
| Purge log: every call of the purge, refused or not, with the reason and what was changed (table name and count, no content) | Evidence that a purge honoured holds and dates | `app.retention_purges`, append-only |

### Billing

| Data | Why | Where |
|---|---|---|
| Subscription snapshots fetched from Stripe: Stripe's customer and subscription ids, status, plan, seats, managed service, period, when Stripe answered | Seats and the plan in force are read from them | `app.billing_records`, append-only, server only (local: `.data/billing.json`) |
| Overage reports: the count reported to Stripe and its identifier | So a period's overage is reported once | `app.billing_records` |
| Checkout started: plan, seats, expiry | So two clicks do not open two subscriptions (150) | `app.billing_records` |
| Unmatched Stripe events: event id, type and reason | A webhook for no organisation of ours is still evidence | `billing.webhook_unmatched` on the platform organisation's event chain; nothing from the body |

Card details are never stored by us: payment happens on Stripe's pages. No Stripe account exists yet (128).

### The public API and webhooks

All in schema `api_records`, closed to everyone but the server's role, row-level security forced with no policy (local: `.data/api.json`).

| Data | Why | Where |
|---|---|---|
| API keys: name, prefix, SHA-256 of the key, scopes, mode, who made it | Access for a customer's own systems. The key itself is shown once and never kept | `api_records.keys` |
| Webhook endpoints: address, events, signing secret, who made it | Where a customer receives events. The secret is kept because every delivery is signed with it | `api_records.webhook_endpoints` |
| Webhook deliveries: event id and type, the exact body sent, state, each attempt, next attempt, a short lease while one dispatch sends it | Retries and redelivery send the same bytes | `api_records.webhook_deliveries`. Bodies come from the client's agent view of deals and parties, so they carry nothing an agent may not see |
| Idempotency records: the key, a fingerprint and the first answer | A retried request gets the same answer | `api_records.idempotency` |
| Request log: key, method, route (never a query string), status, request id | Who called what | `api_records.requests`, append-only |
| Webhook snapshots: the client's agent view at the last dispatch | To find what changed | `api_records.snapshots` |

### Operations

| Data | Why | Where |
|---|---|---|
| Job log: job, run key (the Dubai date), started, finished or failed, counts only | Each daily job runs once and leaves a trace (138) | `app.job_runs` (local: `.data/jobs.json`) |
| Work done once: keys such as a reminder stage or an expired link id | A reminder or an email goes once | `app.job_marks` |
| Sumsub webhooks already handled: provider and hash of the raw body | Duplicate deliveries are dropped across instances | `app.webhook_deliveries_seen` |
| Rate limit counters: scope, SHA-256 of the scope and key, window start, hits | Limits on the public doors, shared by every instance (78, 155): the party link (`link_address`; `link_unknown` for tokens that open nothing; `link_row`, keyed by the token's hash (for a real link, its row's unique `token_hash`); `link_organisation`, keyed by the organisation's id; doors pass, 11 December 2026, replacing `link_everyone`), the public file check (`file_check`, `file_check_everyone`), the walkthrough forms on `/contact` and `/coming-next` (`walkthrough_address`, `walkthrough_everyone`), invitation tokens on `/invite/<token>` and its two actions (`invite_address`, `invite_everyone`), and the API's keys. A per-address key is the client address only when `IDENTLAYER_CLIENT_IP_HEADER` names the header the host sets (an IPv6 client is counted by its /64 prefix); unset, no address is read and only the counts that need no address are kept: for everyone, and for a party link per link and per organisation (296). No address is stored in clear | `app.rate_limit_windows` (local mode: in the process's memory only) |
| List snapshots: list id, source address, fetch time, version hash, entries | The 80 per cent rule needs the previous accepted list (139) | `app.list_snapshots` (local: `.data/lists.json`). No real list is downloaded yet |
| Stored file checksums: path, SHA-256, size | Every read is checked against it | `private_files.objects`, append-only |
| Emails: recipient, subject, HTML and text, and for mail sent in a brokerage's name its logo as an inline image (189) | Delivering links, reminders and notices | Resend (no key yet). Local mode: `.data/outbox.json` |
| Walkthrough requests: from "Request a walkthrough" on `/contact`, the name, work email, brokerage, where it is licensed, deals a month and what to cover; from "Tell me when it is ready" on `/coming-next`, the email and the sector. Nothing is written to the database | Answering people who asked for a walkthrough or to be told when a sector opens | One plain-text email to our own inbox through Resend, sent to `IDENTLAYER_WALKTHROUGH_TO`; where it should go is not decided (66). Local mode: `.data/outbox.json`, addressed to a reserved `.invalid` address. Kept by Resend and the inbox for as long as they keep mail, which is not set |
| Emergency access grants: the organisation, the platform person, the written reason, when it was granted and when it ends (at most 24 hours) | Platform staff | One organisation, read only, every read logged in its access log (106 to 110) | `emergency_access` |

What we do not store:

- Link tokens and API keys. Only their SHA-256 hash is kept; each is shown once.
- Personal data in event summaries or logs. Core refuses an event summary that holds an email address, a long number or a `DEMO-` reference; job logs hold counts only; server logs carry error names only.
- Card details (above).
- Identity documents from Sumsub, unless the officer copies them for a report as described above. In local mode the simulator reads no documents.

### What we send to Sumsub

In supabase mode with Sumsub configured (`apps/compliance/src/server/gateways/identity-sumsub.ts`, built by `packages/core/src/platform/sumsub.ts` and `sumsub-mapping.ts`). Nothing has been sent to a real Sumsub account yet. Local mode sends nothing: the simulator applies the same check before a start (core `identityStartPrecheck`) and touches no network.

| What leaves | Whose | Where it is sent | Source read |
|---|---|---|---|
| A company's name as recorded and its country as an ISO 3166-1 alpha-3 code, in `fixedInfo.companyInfo` (`companyName`, `country`). Our record has no country of registration, so the residence country stands in (377). Sent once, when the company's applicant is created; a company with no name, no country or a code ISO 3166-1 does not assign is refused before anything is sent, and the reason stays on its record (`verification.not_started`) | Company buyers, sellers, customers and clients, and companies named as owners | Create applicant, `POST /resources/applicants` | https://docs.sumsub.com/reference/create-applicant, "Specifics of creating company applicants" (read 11 December 2026): "When creating a company applicant, make sure to provide a `fixedInfo.companyInfo` object within the request"; `companyName` "The name of the company"; `country` "ISO 3166-1 alpha-3 code of the country where the company is legally registered" |
| With every applicant: our party id as `externalUserId` (a random id, no name in it), the level name, `type` (`individual` or `company`; none for a trust, 363) and `lang` | Every party checked | Create applicant | Same page: `externalUserId` "Unique applicant identifier as registered on your side" |
| An owner's roles on the company link: `types` (for example `ubo`, `shareholder`, `director`, or the trust types `trustee`, `trustSettlor`, `trustBeneficiary`, `trustProtector`), `subtypes` for a beneficial owner, `natureOfControl` (the fixed words "Voting rights" or "Control by other means", never free text from a person) and `shareSize`, the ownership percentage we hold, when we hold one. The owner is named by their own Sumsub applicant id; no `beneficiaryInfo` is sent (core `sumsubBeneficiaryRole`, 136) | Company owners and the parties of a trust | Link beneficiary to company, `POST /resources/applicants/{applicantId}/fixedInfo/companyInfo/beneficiaries` | https://docs.sumsub.com/reference/link-beneficiary-to-company-kyb-20 (read 11 December 2026): `types` "Each string represents a beneficiary role"; `shareSize` "Percentage of ownership if the beneficiary is a shareholder of the company", "Also used to report the ownership percentage when `subtypes` includes `ownershipUbo`" |
| The hosted check link request: our party id as `userId`, the level, `lang`, and the party's own link address as `redirect.successUrl` when it is at most 1,024 characters | Every party checked through a link | Generate external WebSDK link, `POST /resources/sdkIntegrations/levels/-/websdkLink` | https://docs.sumsub.com/reference/generate-websdk-external-link (read 10 December 2026) |

The person's own identity documents, selfie and personal details are given to Sumsub by the person, in Sumsub's hosted check, not by us.

## Who can see what

Enforced in the data layer (`scopeStoreToCaller` in core, `maskOfficerMaterial` and `scopeStoreToOrg` in the app, row-level security in Postgres), not only in pages.

| Person | Sees |
|---|---|
| Agent | Their own deals and the parties on them. Never reports, filings, officer-only events, match details, risk reasons, holds, legal holds, retention events, the identity provider's view or the wording of a decision |
| Officer, deputy | Everything in their organisation |
| Owner | Everything in their organisation, read only for decisions, reports and filings (97); legal holds, read only (the named officer places and releases them); retention events, which the owner may also record (`recordRetentionEvent`); billing |
| Buyer, seller, owner (link holder) | Their own steps. Nothing about screening, risk, decisions, holds or reports |
| Developer | Buyer files shared with their organisation, each checked against its manifest before it is shown |
| Managed desk officer | Client organisations they are named for (assisting officers see less, 101). Seeing is not deciding: a named desk officer decides, gets the client's reminders and is read as by the system only while the client's accepted officer approval names them (282, core `decidersOf`) |
| Platform staff | Organisation names, types, plans, member counts, usage counts. Nothing of a customer's records by default. Through emergency access (`/admin/emergency`): one organisation, read only, with a written reason; report metadata but not content or grounds; every read in the customer's access log, seen by its named officer, deputy and owner (106 to 110) |
| Nobody signed in | Billing records, API records, job logs, purge logs, rate limit counters, list snapshots and the file checksum ledger: the server's role only |

No tipping off: agents, buyers, sellers and developers never learn that a report exists or is being considered. Tests assert this for every agent-visible return value on a deal that has a report draft, for every email template, and for webhook bodies.

## Where it is processed

| Part | Today | Planned | Decided? |
|---|---|---|---|
| Application data | Local files under `.data/`, made-up data | Supabase Postgres with row-level security | Region not decided (19, 20) |
| Files | `.data/uploads` | Supabase Storage: `identlayer-records` for paths under `files/`, `renditions/` and `programme/` (issued files and the programme, officers and the owner), and `identlayer-officer` for everything else (uploads, logos, Sumsub copies, report material, the officer approval; officers only), chosen by `bucketFor` in `src/server/gateways/storage.ts`; signed links of at most 5 minutes | Region not decided (19, 20); bucket creation and answers unconfirmed (124, 125) |
| Identity checks and screening | Simulator, no network | Sumsub (checks, AML case, monitoring, document copies) | Processing location depends on the contract (21, 22) |
| Email | Local outbox, nothing sent | Resend | Processing location not reviewed |
| Billing | No account; nothing leaves the app | Stripe | Not reviewed (128, 130) |
| Scheduled jobs | Not called | A scheduler, `vercel.json` ready (138) | Host not chosen |
| Hosting of the app | Local | Not chosen | Not decided |

## Cross-border transfer

Not decided. This is open question 19 (are there data residency rules) and open question 20 (which hosting regions exist, and whether one is in the UAE or the wider region).

What is known from the sources read so far, as recorded in question 19: none of them states a residency rule. They require records to be available to authorities without undue delay and protected from unauthorised access. UAE data protection law has not been read.

Until both questions are answered with legal advice:

- No basis for a cross-border transfer is claimed in this document, in the product or on the marketing site.
- No production region is chosen, and supabase mode fails closed without its settings.
- No real personal data should be entered into any deployment of this build.

When they are answered, this section must name: the region for the database and for files, each processor (Supabase, Sumsub, Resend, Stripe, the host) and where it processes, the legal basis for any transfer out of the UAE, and what a customer is told.

## Retention and purge

The rule comes from the real estate sector pack: keep records for at least five years from the latest of six events (ER-100, with FL-058, CR-021 and DG-343 in support): the business relationship ended or the account was closed; a one-off transaction was completed; a supervisory inspection was completed; an investigation was completed; a court issued a final judgment; the company or arrangement was dissolved, liquidated or ended. An authority may require a longer period for specific customers, transactions or categories (DG-344).

How the build applies it:

- A decline or exit decision records `relationship_ended`; the officer records the others on the deal or party page. The engine computes the date from the pack; a later event moves it later. Until an event starts the period, the date is empty: nothing is assumed.
- An issued buyer file carries the record's retention date.
- The named officer places and releases legal holds with a written reason. Both are officer-only events. A hold is never edited or deleted; one live hold per record.
- The purge (`app.retention_purge`, supabase mode only) is **off** until the owner approves (137). When allowed, it refuses anything under a live hold (also a hold on a related deal or party), with no retention date or not yet due, and logs every call. It deletes a party's links and identity checks, clears the source of funds description and document paths, and replaces the party's name, countries and provider id with "Removed under retention", and clears a trust's class of beneficiaries (`beneficiary_class`; trusts on every surface pass, `20261211233100_trust_class_writes.sql`: the only path that may clear a recorded class); for a deal it deletes links and clears community, unit and permit.
- It keeps events, decision reasons, screenings, issued files and stored files. How a stored file and its checksum row may go is open question 126. Evidence (events, issued files, report filings, access logs) is never edited or deleted by the app.
- Local mode has no purge. A hold placed while the purge runs on the same record is not serialised with it.
- Retention of the operational records (billing, API request log, job log, rate limit counters, webhook seen list, idempotency records, list snapshots) is not set: they are kept today (158).

## Security measures in the build

- Private links: token hash only, expiry, single use on completion, rate limits across addresses and, once the host's address header is named (296), per address, shared across instances in supabase mode.
- Only a signed-in member of the brokerage can issue a private link. The holder of a link cannot issue another, and can give consent only for themselves.
- Uploads: type read from the first bytes, size limits (10 MB for documents, 512 KB for logos, with the logo's decoded size bounded), stored under the organisation and party by SHA-256; the name the browser sent is not used.
- Storage: two private buckets written by the server only, never overwritten, every read checked against the checksum ledger. A signed link (at most 5 minutes) is made only after the stored file is read and matches its recorded size and SHA-256 (157).
- Second factor required for officer, deputy, owner, admin and managed-officer roles.
- Webhooks in: Sumsub's signature over the raw body with a timing-safe comparison, duplicates dropped, the result always fetched from the provider's API; Stripe's signature through the SDK, the mode checked, the subscription fetched from Stripe.
- Webhooks out: signed with HMAC SHA-256 per endpoint, only to public `https` addresses.
- Only shared and system copy is sent to the browser. Console wording stays on the server. Error pages and action results carry no record content.
- Dense mode and similar view choices are a cookie on the person's browser (person id to choice), never written to a record.

## Every table and its fields

Every table the migrations in `supabase/migrations` create, with every field, read from the migrated database's catalog (address pass, 11 December 2026). The sections above say why each is kept; `docs/SCHEMA_PROPOSAL.md` says who owns each, its row-level security and whether it is append-only. A test (`packages/db/src/data-doc.test.ts`) fails when a migration creates a table, or a table gains or loses a field, that this list does not match, and when a table is not named in this document.

| Table | Fields |
|---|---|
| `api_records.idempotency` | org_id, key, fingerprint, state, status, body, created_at |
| `api_records.keys` | id, ord, org_id, name, prefix, hash, scopes, mode, created_by, created_at, revoked_at, revoked_by, last_used_at |
| `api_records.requests` | id, ord, org_id, key_id, key_prefix, method, route, status, request_id, at, replayed |
| `api_records.snapshots` | org_id, snapshot, updated_at |
| `api_records.webhook_deliveries` | id, ord, org_id, endpoint_id, event_id, event_type, body, created_at, state, attempts, next_attempt_at, lease_until |
| `api_records.webhook_endpoints` | id, ord, org_id, url, description, events, secret, created_by, created_at, disabled_at, disabled_by |
| `app.billing_records` | id, seq, org_id, kind, source_id, customer_id, subscription_id, status, plan_id, quantity, managed_service, period_start, period_end, value, observed_at, recorded_at, expires_at, checkout_key, reason, event_id, event_type, livemode |
| `app.invitations` | id, org_id, email_hash, role, token_hash, invited_by, seat_limit, status, created_at, expires_at, closed_at, closed_by |
| `app.job_marks` | key, job, at |
| `app.job_runs` | id, seq, run_id, job, run_key, phase, counts, at |
| `app.list_snapshots` | id, ord, list_id, source_url, fetched_at, version_hash, entry_count, entries, accepted_at |
| `app.officer_approval_waiting` | org_id, submission_id |
| `app.rate_limit_windows` | scope, key_hash, window_start, hits |
| `app.retention_purges` | id, seq, org_id, subject_type, subject_id, outcome, refusal, retain_until, removed, requested_by, at |
| `app.retention_settings` | id, purge_enabled, approved_by, approved_on |
| `app.webhook_deliveries_seen` | provider, dedupe_key, seen_at |
| `private_files.objects` | id, bucket, path, sha256, size, content_type, created_at |
| `public.access_log` | id, org_id, file_id, emergency_access_id, subject_type, subject_id, viewer_user_id, viewer_org_id, at, created_at, stored_path |
| `public.deal_parties` | id, org_id, deal_id, party_id, side, created_at |
| `public.deals` | id, org_id, sector, type, emirate, community, unit, permit_or_title_reference, tenure, price_aed, status, agent_user_id, created_at, api_client, expected_payment_methods |
| `public.decisions` | id, org_id, subject_type, subject_id, decision, reason, officer_user_id, decided_at, created_at |
| `public.emergency_access` | id, org_id, platform_user_id, reason, granted_at, expires_at, created_at |
| `public.enhanced_checks` | id, org_id, subject_type, subject_id, measure, finding, recorded_by, created_at |
| `public.events` | id, org_id, seq, subject_type, subject_id, kind, actor, actor_user_id, summary, payload_hash, officer_only, prev_hash, hash, created_at |
| `public.files` | id, org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, retain_until, created_by, created_at |
| `public.legal_holds` | id, org_id, subject_type, subject_id, reason, placed_by, released_at, created_at, released_by, release_reason |
| `public.links` | id, org_id, party_id, deal_id, purpose, token_hash, expires_at, used_at, created_by, created_at |
| `public.managed_assignments` | id, managed_org_id, client_org_id, user_id, named_as_officer, created_at, client_plan |
| `public.match_decisions` | id, org_id, party_id, list_entry_reference, screening_id, decision, reason, decided_by, decided_at, created_at, list_entry_hash |
| `public.memberships` | id, org_id, user_id, role, mfa_required, created_at |
| `public.officer_approvals` | id, org_id, user_id, kind, outsourced, moet_approval_reference, document_path, approved_at, created_by, created_at |
| `public.organisations` | id, type, name, slug, trade_licence_number, licensing_authority, jurisdiction_kind, goaml_org_reference, branding, sector_pack_ids, plan, created_at, settings |
| `public.parties` | id, org_id, kind, display_name, residence_country, nationality_country, sumsub_applicant_id, risk_rating, status, created_by, created_at, beneficiary_class |
| `public.party_links` | id, org_id, parent_party_id, child_party_id, role, ownership_percent, control_basis, is_nominee, created_at |
| `public.payments` | id, org_id, deal_id, payer_party_id, method, amount_aed, paid_on, third_party_payer, virtual_asset_conversion, anonymity_enhanced, created_at |
| `public.programme_documents` | id, org_id, kind, version, body_path, approved_by, approved_at, created_at |
| `public.report_filings` | id, org_id, report_id, goaml_reference, filed_by, filed_at, created_at, goaml_filed_on |
| `public.reports` | id, org_id, type, deal_id, party_id, status, trigger_rule_id, due_at, hold_until, goaml_reference, filed_by, filed_at, payload, created_by, created_at, trigger_key, marked_ready_by |
| `public.retention_events` | id, org_id, subject_type, subject_id, kind, occurred_on, recorded_by, created_at |
| `public.risk_assessments` | id, org_id, subject_type, subject_id, score, rating, factors, engine_version, pack_version, created_at, subject_ref, subject_key, append_seq, country_list |
| `public.screenings` | id, org_id, party_id, list_id, list_version_hash, result, matches, created_at, provider_observed_at |
| `public.shares` | id, org_id, file_id, to_org_id, consent_event_id, shared_by, created_at, consent_event_hash |
| `public.source_of_funds` | id, org_id, party_id, deal_id, kind, source_type, description, document_paths, verified_by, verified_at, created_at, amount_aed |
| `public.status_holds` | id, org_id, subject_type, subject_id, created_at |
| `public.training_records` | id, org_id, user_id, course, completed_on, evidence_path, created_at |
| `public.verifications` | id, org_id, party_id, provider, provider_reference, level, status, review_answer, result_hash, created_at, reject_type |

## Open items for the owner

1. Data residency and hosting region (19, 20). Needs legal advice.
2. Sumsub contract terms, processing location and which documents may be copied (21, 22, 134).
3. Review of Resend, Stripe and the host as processors.
4. Whether the purge may run and what it removes (137), how stored files go (126), and retention periods for the operational records (158).
5. Emergency access rules (106 to 110).
6. Who may see that a record is on hold (127).
7. Which request header carries the client's address on the chosen host (296). Until it is named, no address is read or counted.
