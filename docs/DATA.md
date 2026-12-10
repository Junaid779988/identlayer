# Data: what we store, why, where and for how long

Status: a description of the build as it stands on 9 December 2026, for the owner and for legal review. It is not legal advice. Where a decision has not been made, this says so and points to `docs/OPEN_QUESTIONS.md`. Nothing here invents a regulatory fact: rules are cited from the sector pack, which cites the source.

Today the app runs only in local mode with made-up data. No personal data of a real person is stored anywhere by this build.

## What we store and why

| Data | Whose | Why | Where it lives in the model |
|---|---|---|---|
| Organisation name, type, trade licence details, branding, plan | The customer (brokerage, developer) | To run the account and name the firm on its own records | `organisations` |
| Member name, role, whether multi-factor sign-in is required | Staff of the customer | Access control. A decision must name the officer who made it | `memberships`, `managedAssignments` |
| Deal: emirate, community, unit, title or permit reference, tenure, price | The customer | The transaction the checks relate to | `deals`, `dealParties` |
| Party: name, kind, country of residence and nationality, role on the deal | Buyers, sellers, company owners | Customer checks the law requires before a sale goes ahead | `parties`, `partyLinks` |
| Ownership: who owns or controls a company, with percentages and basis | Company owners | Identifying beneficial owners | `parties`, `partyLinks` |
| Identity check: provider, reference, status, outcome, hash of the result | Buyers, sellers, owners | Evidence that identity was verified, without keeping a second copy of the document here | `verifications` |
| Screening: lists checked, list version hashes, candidate matches | Buyers, sellers, owners | Sanctions screening, and proof of which list version was used | `screenings` |
| Match decisions: the officer's call and reason | Officer and party | The record of a human decision on a possible match | `matchDecisions` |
| Source of funds and wealth: type, description, document references | Buyers | Customer checks, and enhanced checks for higher risk | `sourceOfFunds`, storage |
| Payments: method, amount, date, payer | Buyers | Report triggers such as cash at or above the threshold | `payments` |
| Risk assessments: score, rating, factors with reasons and evidence | Parties and deals | A risk-based approach with a written basis | `riskAssessments`, `enhancedChecks` |
| Decisions: proceed, decline, exit, with the reason and the officer | Officer and party | The software recommends, a named officer decides | `decisions` |
| Reports: type, status, draft content, the goAML reference the officer enters, filings | Officer and party | Preparing and tracking reports the officer files in goAML | `reports`, `reportFilings` |
| Consent: which text version was accepted, when, through which link | Buyers, sellers, owners | Evidence of what the person was told and agreed to | `events` |
| Links: the hash of a link token, its purpose and expiry | Buyers, sellers, owners | Private access for a party without an account | `links` |
| Events: a hash-chained log of everything that happened | Everyone above | Evidence that is append-only and can be verified | `events` |
| Issued files and shares: manifest, root hash, who it was shared with | Buyers | Sharing a buyer file with a developer, with consent | `files`, `shares` |
| Emails sent | Recipients | Delivering links | Email provider. Local mode: the outbox file |

What we do not store:

- Link tokens. Only the SHA-256 hash is kept. The token is shown once, when the link is issued.
- Personal data in event summaries or logs. Core refuses an event summary that holds an email address, a long number or a `DEMO-` reference, and server logs carry error names only.
- Card details. Billing is a seam; when built, payment details stay with the payment provider.
- Identity documents in local mode. The simulator reads no documents.

## Who can see what

Enforced in the data layer (`scopeStoreToCaller` in core, `maskOfficerMaterial` and `scopeStoreToOrg` in the app), not only in pages.

| Person | Sees |
|---|---|
| Agent | Their own deals and the parties on them. Never reports, filings, officer-only events, match details, risk reasons or the wording of a decision |
| Officer, deputy | Everything in their organisation |
| Owner | Everything in their organisation, read only for decisions and filings |
| Buyer, seller, owner (link holder) | Their own steps. Nothing about screening, risk, decisions or reports |
| Developer | Buyer files shared with their organisation, each verified against its manifest before it is shown |
| Managed officer | Client organisations they are assigned to |
| Platform admin | Organisation names, types, plans and member counts. Nothing of a customer's records by default. Through the emergency access flow (`/admin/emergency`): one organisation, read only, for at most 24 hours, with a written reason; report metadata but not a report's content or grounds; every read in the customer's access log, seen by its named officer, deputy and owner |

No tipping off: agents, buyers, sellers and developers never learn that a report exists or is being considered. Tests assert this for every agent-visible return value on a deal that has a report draft.

## Where it is processed

| Part | Today | Planned | Decided? |
|---|---|---|---|
| Application data | Local file `.data/local.json`, made-up data | Supabase (Postgres with row-level security) | Region not decided. Open questions 19 and 20 |
| Files | Local directory `.data/uploads` | Supabase private buckets with signed links of at most 300 seconds | Region not decided. Open questions 19 and 20 |
| Identity checks | Simulator, no network | Sumsub | Processing location depends on the contract. Open question 21 |
| Email | Local outbox, nothing sent | Resend | Processing location not reviewed |
| Billing | Not built | Stripe | Not reviewed |
| Hosting of the app | Local | Not chosen | Not decided |

## Cross-border transfer

Not decided. This is open question 19 (are there data residency rules) and open question 20 (which hosting regions exist, and whether one is in the UAE or the wider region).

What is known from the sources read so far, as recorded in open question 19: none of them states a residency rule. They require records to be available to authorities without undue delay and protected from unauthorised access. UAE data protection law has not been read.

Until both questions are answered with legal advice:

- No basis for a cross-border transfer is claimed in this document, in the product or on the marketing site.
- No production region is chosen, and the `supabase` data mode stays a seam that refuses to run.
- No real personal data should be entered into any deployment of this build.

When they are answered, this section must name: the region for the database and for files, each processor and where it processes, the legal basis for any transfer out of the UAE, and what a customer is told.

## Retention

The rule comes from the real estate sector pack, which cites it (`DG-343`, with the extension in `DG-344`): keep records for at least five years from the latest of these events: the business relationship ended or the account was closed; a one-off transaction was completed; a supervisory inspection was completed; a court issued a final judgment; the company or arrangement was dissolved, liquidated or ended. An authority may require a longer period for specific customers, transactions or categories.

How the build applies it:

- `recordRetentionEvent` records one of those events on a deal or party. `recomputeRetention` returns the date records must be kept until, computed by the engine from the pack. Until an event starts the period, the date is null: nothing is assumed.
- A later event moves the date later. A legal hold is reported with the result.
- Evidence is append-only: events, issued files, report filings and access logs are never edited or deleted by the app.
- Deletion at the end of the period is not built. It needs a decision on who approves it and how a legal hold blocks it.

## Security measures in the build

- Private links: token hash only, expiry, single use on completion, rate limit of 20 tries a minute per address and 600 a minute across all addresses (per process: a shared limit is a seam).
- Only a signed-in member of the brokerage can issue a private link. The holder of a link cannot issue another, and can give consent only for themselves.
- Uploads: PDF, JPEG or PNG only, checked against the first bytes of the file, at most 10 MB (our own limit). A file is stored under the organisation and the party, named by its SHA-256 hash, which is recorded with the document. The name the browser sent is not used. No route serves uploaded files yet.
- Every time a developer's list of shared buyer files is read, a row is added to the sharing brokerage's access log.
- Link pages are marked no-index and send no referrer.
- Sessions: multi-factor sign-in is required for officer, deputy, owner, admin and managed-officer roles. The gate is written and tested. Sign-in itself is a seam in `supabase` mode; local mode uses demo personas with no secrets.
- Webhooks: signature checked over the raw body with a timing-safe comparison, duplicates dropped, and the result always fetched from the provider's API, never taken from the webhook body.
- Storage paths are validated so a file reference cannot leave the store. Every stored file returns its SHA-256, and a document reference is checked against it before it is recorded.
- Only shared and system copy is sent to the browser. Console wording stays on the server.
- Error pages and action results carry no record content.

## Open items for the owner

1. Data residency and hosting region: open questions 19 and 20. Needs legal advice.
2. Sumsub contract terms and processing location: open question 21.
3. Review of the email and payment processors.
4. The deletion process at the end of retention, and legal holds.
5. The emergency access flow for platform admins (brief, section 5): built, with who approves a grant, how long it lasts, who is told and what is read left as open questions 106 to 110.
