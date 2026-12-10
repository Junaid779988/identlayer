# Data: what we store, why, where and for how long

Status: a description of the build as it stands on 10 December 2026, for the owner and for legal review. It is not legal advice. Where a decision has not been made, this says so and points to `docs/OPEN_QUESTIONS.md` (numbers in brackets). Rules are cited from the sector pack, which cites the source; nothing here adds a regulatory fact.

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
| Officer approval document | The customer's compliance officer | The platform checks the officer is approved before work starts | The officer bucket at `uploads/<org>/officer/`; one waiting upload at a time |
| Managed desk assignments: which desk officer is named for which client, the reason as a hash | Desk staff and clients | One named officer per client (145) | `managed_assignments` |

### Deals, parties and checks

| Data | Whose | Why | Where |
|---|---|---|---|
| Deal: emirate, community, unit, title or permit reference, tenure, price | The customer | The transaction the checks relate to | `deals`, `deal_parties` |
| Party: name, kind, country of residence and nationality, role on the deal | Buyers, sellers, company owners | Customer checks the law requires before a sale goes ahead | `parties`, `party_links` |
| Ownership: who owns or controls a company, percentages and basis | Company owners | Identifying beneficial owners | `parties`, `party_links` |
| Identity check: provider, the provider's applicant id, status, outcome, hash of the result | Buyers, sellers, owners | Evidence that identity was verified | `verifications` |
| Documents copied from Sumsub: images of identity documents the provider holds | Buyers, sellers, owners | Copied only when the officer asks, and only for a report type whose pack entry lists documents that party answers (134) | The officer bucket at `provider-documents/<org>/<party>/<sha256>.<ext>`, with a manifest per copy at `provider-documents/<org>/<party>/copies/<hash>.json`; an officer-only event per copy and per read |
| Documents uploaded through the link: PDF, JPEG or PNG, at most 10 MB | Buyers, sellers, owners | Source of funds and identity evidence | The officer bucket at `uploads/<org>/<party>/`, named by SHA-256 |
| Screening: lists checked, list version hashes, candidate matches, and for Sumsub's AML case the provider's own view of each hit (kept, never applied) | Buyers, sellers, owners | Sanctions screening, and proof of which list version was used | `screenings` (with the provider's read time, 147) |
| Match decisions: the officer's call and reason | Officer and party | The record of a human decision on a possible match | `match_decisions` |
| Source of funds and wealth: type, description, document references | Buyers | Customer checks, and enhanced checks for higher risk | `source_of_funds`, storage |
| Payments: method, amount, date, payer | Buyers | Report triggers such as cash at or above the threshold | `payments` |
| Risk assessments: score, rating, factors with reasons and evidence | Parties and deals | A risk-based approach with a written basis | `risk_assessments`, `enhanced_checks` |
| Decisions: proceed, decline, exit, hold, with the reason and the officer | Officer and party | The software recommends, a named officer decides | `decisions` |
| Holds: that a deal or party is on hold | Officer | Kept out of the status column so an agent cannot see a hold (127) | `status_holds` (local mode: the store's own hold collection, core `status-holds.ts`; the status column never holds `on_hold` in either mode) |
| Reports: type, status, draft content, the goAML reference the officer types, filings | Officer and party | Preparing and tracking reports the officer files in goAML. Nothing is filed by the app | `reports`, `report_filings` |
| Consent: which text version was accepted, when, through which link | Buyers, sellers, owners | Evidence of what the person was told and agreed to (52) | `events` |
| Links: the hash of a link token, its purpose and expiry | Buyers, sellers, owners | Private access for a party without an account | `links` |
| Issued files and shares: manifest, root hash, retention date, who it was shared with | Buyers | Sharing a buyer file with a developer, with consent | `files`, `shares`, and the records bucket |
| Access log: every read of a shared file, and every read under emergency access | Developers, platform staff | Evidence of who saw what | `access_log` |
| Events: a hash-chained log of everything that happened | Everyone above | Evidence that is append-only and can be verified | `events` |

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
| Rate limit counters: scope, SHA-256 of the key, window, hits | Limits on public links shared by every instance (78). No address is stored in clear | `app.rate_limit_windows` |
| List snapshots: list id, source address, fetch time, version hash, entries | The 80 per cent rule needs the previous accepted list (139) | `app.list_snapshots` (local: `.data/lists.json`). No real list is downloaded yet |
| Stored file checksums: path, SHA-256, size | Every read is checked against it | `private_files.objects`, append-only |
| Emails: recipient, subject, HTML and text, and for mail sent in a brokerage's name its logo as an inline image (189) | Delivering links, reminders and notices | Resend (no key yet). Local mode: `.data/outbox.json` |

What we do not store:

- Link tokens and API keys. Only their SHA-256 hash is kept; each is shown once.
- Personal data in event summaries or logs. Core refuses an event summary that holds an email address, a long number or a `DEMO-` reference; job logs hold counts only; server logs carry error names only.
- Card details (above).
- Identity documents from Sumsub, unless the officer copies them for a report as described above. In local mode the simulator reads no documents.

## Who can see what

Enforced in the data layer (`scopeStoreToCaller` in core, `maskOfficerMaterial` and `scopeStoreToOrg` in the app, row-level security in Postgres), not only in pages.

| Person | Sees |
|---|---|
| Agent | Their own deals and the parties on them. Never reports, filings, officer-only events, match details, risk reasons, holds, legal holds, retention events, the identity provider's view or the wording of a decision |
| Officer, deputy | Everything in their organisation |
| Owner | Everything in their organisation, read only for decisions, reports and filings (97); legal holds, read only (the named officer places and releases them); retention events, which the owner may also record (`recordRetentionEvent`); billing |
| Buyer, seller, owner (link holder) | Their own steps. Nothing about screening, risk, decisions, holds or reports |
| Developer | Buyer files shared with their organisation, each checked against its manifest before it is shown |
| Managed desk officer | Client organisations they are named for (assisting officers see less, 101) |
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
- The purge (`app.retention_purge`, supabase mode only) is **off** until the owner approves (137). When allowed, it refuses anything under a live hold (also a hold on a related deal or party), with no retention date or not yet due, and logs every call. It deletes a party's links and identity checks, clears the source of funds description and document paths, and replaces the party's name, countries and provider id with "Removed under retention"; for a deal it deletes links and clears community, unit and permit.
- It keeps events, decision reasons, screenings, issued files and stored files. How a stored file and its checksum row may go is open question 126. Evidence (events, issued files, report filings, access logs) is never edited or deleted by the app.
- Local mode has no purge. A hold placed while the purge runs on the same record is not serialised with it.
- Retention of the operational records (billing, API request log, job log, rate limit counters, webhook seen list, idempotency records, list snapshots) is not set: they are kept today (158).

## Security measures in the build

- Private links: token hash only, expiry, single use on completion, rate limits per address and across addresses, shared across instances in supabase mode.
- Only a signed-in member of the brokerage can issue a private link. The holder of a link cannot issue another, and can give consent only for themselves.
- Uploads: type read from the first bytes, size limits (10 MB for documents, 512 KB for logos, with the logo's decoded size bounded), stored under the organisation and party by SHA-256; the name the browser sent is not used.
- Storage: two private buckets written by the server only, never overwritten, every read checked against the checksum ledger. A signed link (at most 5 minutes) is made only after the stored file is read and matches its recorded size and SHA-256 (157).
- Second factor required for officer, deputy, owner, admin and managed-officer roles.
- Webhooks in: Sumsub's signature over the raw body with a timing-safe comparison, duplicates dropped, the result always fetched from the provider's API; Stripe's signature through the SDK, the mode checked, the subscription fetched from Stripe.
- Webhooks out: signed with HMAC SHA-256 per endpoint, only to public `https` addresses.
- Only shared and system copy is sent to the browser. Console wording stays on the server. Error pages and action results carry no record content.
- Dense mode and similar view choices are a cookie on the person's browser (person id to choice), never written to a record.

## Open items for the owner

1. Data residency and hosting region (19, 20). Needs legal advice.
2. Sumsub contract terms, processing location and which documents may be copied (21, 22, 134).
3. Review of Resend, Stripe and the host as processors.
4. Whether the purge may run and what it removes (137), how stored files go (126), and retention periods for the operational records (158).
5. Emergency access rules (106 to 110).
6. Who may see that a record is on hold (127).
