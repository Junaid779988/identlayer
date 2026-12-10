# Status

Where the platform stands on 10 December 2026, for the owner. The detail is in `docs/CHANGELOG.md`, `docs/APP_GUIDE.md` and `docs/SUPABASE.md`. Numbers in brackets are questions in `docs/OPEN_QUESTIONS.md`.

Three words are used with care below:
- **Built** means the code exists and its tests pass here, in local mode and, where it has a database part, on PGlite and a throwaway Postgres 16.
- **Seam** means the code is written against a third party (Supabase, Sumsub, Stripe, Resend, a scheduler) and tested only against a fake built from that party's documented shapes or the installed SDK's types. It has never talked to the real service, because no keys or account exist yet.
- **Nothing has run on a hosted Supabase project, a Sumsub sandbox, a Stripe account, Resend or a scheduler.**

## Milestones

| Milestone | State | Notes |
|---|---|---|
| M0. Map | Built (documents) | Regulatory map (2,214 requirements, every one sourced), open questions, schema proposal, design tokens, the two check scripts. |
| M1. Core and design foundation | Built | Sector pack interface, `ae.real_estate`, the engine, shared modules, `packages/ui`, `/design`. |
| M2. Data and access | Built; Supabase is a seam | 38 migrations, row-level security, append-only evidence, roles, second factor, the local demo seed. The migrations pass the database suite on Postgres 16; none has run on a hosted project. Sign-in is tested against a fake provider only. |
| M3. Buyer link and verification | Built; Sumsub is a seam | The link flow, source of funds, uploads and our own screening. Identity checks run on the simulator in local mode. The Sumsub path (checks, owners linked to the company, the AML case read as candidates for the officer, monitoring webhooks, document copies) is tested against a fake Sumsub server only (132 to 136). |
| M4. Console and brokerage workspace | Built | Queue, matches, risk, decisions, report drafts with deadlines from the pack (or "Deadline not confirmed"), the agent screens, deals as cards or a table. |
| M5. Files and the developer portal | Built | Buyer file PDF and web view, consented sharing, the developer portal, the access log, the public file check. |
| M6. Launch | Built; billing is a seam | Marketing site, sign-up (brokerage or developer), onboarding with the officer approval upload, admin, offline demo. The sign-up to first link run is timed in `e2e/m6.spec.ts` (under 15 minutes against our own model of a first-time person). Stripe billing is written and tested with a fake HTTP client; it stays closed until keys and price ids are set (128 to 131). |
| M7. Inspection pack | Built | ZIP with manifest and PDF index, including reads made under emergency access. |
| M8. Compliance programme | Built | Business risk assessment, policies, training. Review and training intervals are the officer's dates, not rules (69, 70). |
| M9. Managed service desk | Built | The desk, its queue and the full client console, desk assignments from `/admin/desks`, one named desk officer per client. No service level targets set (73). |
| M10. Reusable identity | Built behind a flag | `IDENTLAYER_FLAG_REUSABLE_IDENTITY=demo`, demo organisations only, simulator only. Waits on the Sumsub contract and endpoints (21, 80, 81) and legal review of the consent (82). |
| M11. Arabic for the console | Not built, dropped | Owner decision of 9 December 2026: English only. |
| M12. Dealer workspace | Built, demo organisations only | Opens only for demo organisations until the dealer questions (40 to 46, 86, 87) are answered. |
| M13. Corporate service providers and auditors | Built, demo organisations only | Same gate. Questions 36 to 39 and 47 to 51, 88. |
| M14. Public API and webhooks | Built | In supabase mode the API's own records are in their own tables (schema `api_records`), closed to everyone signed in; tested on PGlite and Postgres. The webhook job is listed in `vercel.json` with the other jobs, which has never run (138). |
| M15. First non-UAE pack | Documentation only | `docs/M15_COMPARISON.md` ranks Saudi Arabia first and Kuwait second. No pack until questions 89 to 96 are answered from primary texts. |

Also built outside the milestones:
- **Scheduled jobs** under `/api/v1/jobs` (daily re-screening, deadline reminders, link expiry, agent and developer emails, webhooks, list checks, retention): logged, run once per Dubai day, safe to call twice at once. Nothing calls them yet: `vercel.json` is ready if the host is Vercel (138). Either `IDENTLAYER_JOBS_SECRET` or `CRON_SECRET` is accepted.
- **Retention**: dates on records, legal holds placed and released by the named officer, on the console and the desk, all officer-only.
- **Workspace settings**: link lifetime (142) and email preferences per organisation, the brokerage logo on the link and on buyer files (143), developer organisations with their own settings (144). A developer that signed itself up is offered for buyer files once the platform team confirms it at `/admin/developers` (156).
- **Emergency access** for platform staff (brief section 5), one live grant per person and organisation, every read shown to the organisation's owner and officers.
- **Console views**: the console home's "Due today", "Cleared this week" and queue views "Today", "This week" and "Waiting on client" (definitions in `docs/APP_GUIDE.md`, questions 168 to 170); the officer's deal page with a card per party (checklist ring, risk meter), the file spine kept in view and "Record decision" in the header; dense mode (a TanStack table) on every console list (home queue, queue, matches, parties, decisions, reports, monitoring, audit, reused identities) and the dealer and provider officer lists, on the console and the desk's client console, remembered per person, rendered once on the server in the chosen view; a field-by-field copy view on report drafts (our own fields, not goAML's: 9, 10, 159); one Recharts chart, checks per month on `/admin/usage`.
- **Emails**: HTML and text templates, each checked for tipping-off words before it is queued.

## Seams, and why each is one

Each is written and tested to the limit we can reach without the service. "Fake" means a stand-in built from the documented request and response shapes.

| Seam | What exists | Why it is a seam |
|---|---|---|
| Supabase database | The Postgres store, row-level security, every migration; tested on PGlite and Postgres 16 | No hosted project (19, 20). Whether the migration role may create the storage buckets and policies (124) and `btree_gist` (113) is unknown until one exists. |
| Supabase Auth | Password, sign-in link, second factor, reset, and accepting a team invitation by signing up or signing in | Tested against a fake provider only. Invited officers set no password (112). |
| Supabase Storage | Two private buckets, a checksum ledger checked on every read, no overwrites | Tested against a fake storage server; how Storage answers a missing or taken file is unconfirmed (125). |
| Sumsub | Checks, owner links, AML case as candidates, monitoring, document copies; webhook signature checks | No keys or contract (21, 22). No pack list is claimed as covered by Sumsub's screening until the contract says which (132), so our own screening still runs. The officer sees the provider's checks, match details, monitoring alerts and copied documents, and can copy documents and retry owner links; agents see none of it. The embedded WebSDK is a seam (148); the sandbox run is written up in `docs/SUMSUB_SANDBOX.md` but has not been done. |
| Our own lists | The 80 per cent rule, snapshots with version hashes | No official list source is confirmed, so nothing is downloaded (7, 13, 63, 139). |
| Stripe | Checkout, portal, webhook, seats, overage, invoices, from the installed SDK's types | No account or keys (128). docs.stripe.com was not reachable to check the calls against the public reference. No price is in code. |
| Resend | Emails with HTML, text, tags and an idempotency key | No key or sending address. |
| Scheduler | Job routes and `vercel.json` | No host chosen; the Vercel cron format and secret header are unconfirmed (138). The billing usage route is not scheduled (131). |
| Retention purge | `app.retention_purge` in supabase mode: refuses anything held or not due, logs every call, clears personal fields of deal and party rows | Off until the owner approves (137). It does not remove stored files or events (126). Local mode has no purge. |

## Waiting on the owner

Keys and accounts:
- A hosted Supabase project, and its region (19, 20). Then the settings in `docs/SUPABASE.md` ("Setting up a project"). Check that `btree_gist` can be created (113), that the migration role may add the two storage buckets and their policies (124), and how Storage answers a missing or taken file (125). `SUPABASE_SERVICE_ROLE_KEY` is needed for file storage and the accounts gateway.
- Sumsub: app token, secret, level names, webhook secret, and what the contract allows (21, 22). Which pack lists its screening covers (132), whether the app may start paid AML checks (133), the document type mapping (134), how a check held for a screening reason is shown and cleared (135), the owner role mapping (136). Unit costs for the admin usage page (61).
- Resend: API key and the sending address. Where walkthrough requests should go (66).
- Stripe: account and keys (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`), a price id per plan and per plan's overage, a meter (`STRIPE_METER_EVENT_NAME`), the mode (`STRIPE_MODE`, `live` or `test`, 152), a portal configuration and a webhook endpoint at `/api/webhooks/stripe` (128). What seats mean (129), currency and tax (130), what counts as a billable verification and when `/api/jobs/billing-usage` runs (131).

Prices:
- Every plan price is unset: no Stripe price id is configured and `src/config/plans.ts` holds none, so pricing shows "Price not set" and checkout is closed. Included verifications per plan are not set, so no overage is computed.

Hosting and company:
- Domain, hosting and where data is held. The jobs need a scheduler and `IDENTLAYER_JOBS_SECRET` (or `CRON_SECRET`) (138).
- Company legal name, address, licence and governing law for the privacy notice and terms, and a lawyer's review of both (65). Legal review of the link consent (52) and the reuse consent (82).
- A trademark search for the name and logo.

Policy questions that change what the app does:
- Emergency access: how long a grant may last, whether someone must approve it, whether the organisation is told, what may be read, who may end it early (106 to 110). Whether the list of reads on the audit page may be shortened (119).
- Sign-in: invited officers and passwords (112), a sole owner who loses their authenticator app (102), reset timing (103), people in more than one organisation (104), reading `auth.users` on the hosted project (111).
- The operator queue: who works it and whether anyone is told of a new task (114), and how long to retry (115).
- Regulatory gaps the sources do not settle, among them the REAR deadline (4), linked cash payments (3), goAML schema and fields (9, 10), the high-risk country list (12), the dealer report deadline (40). The app shows "Deadline not confirmed" where a source is missing.
- Whether every officer of a managed desk may read the desk's report lines, or only the client's named officer (101), and who may see and change desk assignments (145).
- Owner may draft reports or only read them (97). Agents' view of checks (M2 entry in the changelog).
- Who may see that a deal or party is on hold: today the same people who read decisions (127). Whether a buyer finishing their link should end a hold (today it does, in both modes).
- The retention purge: whether it may run and what it removes (137), and how a stored file goes (126). Reminder and email rules (140), whether an owner or admin may turn off the officers' deadline reminders, and the cost of daily re-screening (141).
- Link lifetime (142), logo limits (143), how developer organisations sign up and pay (144).
- Whether the link's own address may go to Sumsub as the WebSDK's return address, and where a rejected applicant should land (146); how the WebSDK is embedded and the content security policy for its script (148); the sandbox switch and the owner link retry numbers (149). How long operational records are kept (158).
- The webhook lease length (154), the shared rate limit numbers (155), what the platform team checks before confirming a developer (156), and the cost of checking a file before each signed link (157).
- Officers and their approval: what record naming an officer or deputy from the team page needs (53), and whether the supervisor's approval needs a check beyond the upload the platform team reads (58).
- Buyer files: whether a shared file expires (55), whether the buyer's consent should name the developer (56), and what a developer may see of a broker's own standing (57).
- The managed desk: where hand-off notes live and how long they are kept (60).
- The compliance programme: a table of its own for programme records (67), and whether the named officer's sign-off meets "approved by senior management" (68).
- The public API: who runs the webhook job and how often (74), how signing secrets are kept at rest (76), resolving a webhook's address before sending (77), and naming the key, not "System", as the actor in events (79).
- Reusable identity: whether a share through the identity provider is reliance on a third party (83), how old a reused check may be (84), and whether companies can reuse one (85).
- Team: whether the team list should name who was invited (160), whether a held organisation's people may still append events (161), how many open checkouts to search when cancelling (162), how long an invitation works (163).
- Deals and the buyer link: what a used link shows (164), which entries a developer sees on a shared file (165), whether comparing payment methods is enough for RE-076 (166), whether the desk's provider document lines stay with the report lines (167).
- The console: when "this week" starts and ends (168), what counts as cleared (169), who is waiting on the client (170), how often a long webhook send renews its lease (171).
- Copy and the brief: verification bundles in billing (172), "Start free" or a trial (173), and signing off two library choices that differ from the brief, server actions in place of react-hook-form (174) and our own PDF writer in place of @react-pdf/renderer (175).

## How to run it

- Install once: `pnpm install`.
- Local demo: `pnpm dev`, then open `/sign-in` and pick a demo person. Data lives in `apps/compliance/.data`; `pnpm --filter @identlayer/compliance seed:reset` starts again. `IDENTLAYER_SEED_DESK_DEMO=1` adds the managed desk demo; `IDENTLAYER_SEED_OPERATOR_DEMO=1` adds two operator queue tasks.
- Checks: `pnpm check` (contrast, regulatory map, typecheck, every unit test).
- Database tests: `scripts/db-test.sh` (needs Postgres 16 installed; starts and stops its own server). The db and compliance suites also run on a server with `IDENTLAYER_TEST_DATABASE_URL` (see `docs/SUPABASE.md`, "Tests").
- Production build: `pnpm --filter @identlayer/compliance build`, then `next start`.
- End-to-end tests: one Playwright project per surface, each on its own port and data directory; the command for each is at the top of its file in `apps/compliance/e2e`.
- Supabase mode: set `IDENTLAYER_DATA_MODE=supabase` and the settings in `docs/SUPABASE.md`. Without them every signed-in page fails closed.

## Not done, still buildable

Sumsub and screening:
- The party's "Identity provider" section shows the provider's checks, match details, answers, events (held for a screening reason, `verification.provider_changed`, owner links, alerts) and copied documents, to officers and the owner only. The desk has the same actions through `throughDesk` (flows pass): copying documents, retrying owner links and the copied document download (`/desk/console/parties/[id]/provider-documents/[sha256]`), with the console's gates plus the desk's named officer gate; the copy and read lines are kept with the report lines (question 167).
- The link page still opens Sumsub's hosted WebSDK; embedding it waits on question 148.
- Owner links are retried, but a double link under real concurrency at Sumsub is not ruled out (136, 149).
- Monitoring answers are ordered by our own read time, since the AML case has no version (147).
- The M3 acceptance has not run against the Sumsub sandbox (`docs/SUMSUB_SANDBOX.md`).
- When a list entry changes, the officer's earlier decision on it still shows as in force, even though an alert is raised.

Billing:
- Billing records in local mode are a file outside the local store's transaction. Local mode never takes Stripe webhooks, so this is not reachable today.
- Cancelling a checkout searches one page of 100 open Stripe sessions (162).
- Team invitations (54, 153): an owner or admin of a brokerage or developer invites someone; a waiting invitation is a row with a hashed single-use token that holds a seat until it is accepted, withdrawn or runs out after 14 days (163). The person accepts at `/invite/<token>` by signing up or, if signed in with the invited address, with one button; the membership is added with the invited role. Wrong address, used, withdrawn and run-out links are refused, and so is joining a suspended or read only organisation (the invitation waits). An owner or admin can still add a membership straight through the Data API without an invitation or a seat check (153). Invitations are listed by role and date, not by address (160). Someone already in another organisation can accept; which organisation opens at their next sign-in follows question 104.
- Stripe events that name no organisation are listed for the platform team at `/admin/billing-events`.
- Whether Stripe puts a period's late overage on that period's invoice is not known (151).
- A checkout request that never reached Stripe and is resent more than 10 minutes later is refused by Stripe until the lock ends.
- `/pricing` is rendered on each request; with Stripe connected it reads prices at most once every five minutes.
- Invitations have no resend button, and a waiting invitation stays valid after the person who sent it leaves the organisation. `docs/SCHEMA_PROPOSAL.md` does not list `app.invitations`.

Storage, API and holds:
- Signed storage links read the whole file to check it before signing (157); someone holding the service role key could still change a file inside a link's 5 minutes.
- A webhook send renews its lease while it runs (171). If the lease is lost anyway, the send is stopped and not recorded, but the receiver may already have the request; the `identlayer-delivery-id` header lets it drop the second copy. The check before recording is not one statement with the record.
- `apiSettings.test.ts` runs on the local API store only.
- Local holds match the database: a reader under emergency access reads `on_hold` (tested), and the local store applies `status_needs_decision` to every writer.

Console:
- The desk's client console home has no "Today", "This week" or "Waiting on client" views yet; the brokerage console home has them. The desk's own "due today" count (`desk.ts`) still uses the UTC date.
- Deadline badges count business days from the UTC date (`today(ctx)`), while the Today view uses Dubai's date: between 00:00 and 04:00 in Dubai a badge can say "1 business day left" on an item listed under Today.
- The monitoring and reused identity tables in dense mode have not been seen in a browser: the seed has no rows for them.
- Switching dense mode renders the page again on the server, so the switch takes one round trip.

Jobs, retention and settings:
- The agent update window is a fixed 24 hours.
- List snapshots are stored, but no list is downloaded yet (139).
- A hold placed while the purge runs on the same record is not serialised with it (the purge is off).
- A change to the organisation row written straight through the Data API by a signed-in person now leaves an `organisation.record_written` event from the database. Members of a suspended or read only organisation are refused every write through the Data API except appending ordinary events (59, 161). The existing trigger on `managed_assignments` writes events that are not officer-only (145).

Deals and the buyer link:
- Expected payment methods are not shown on the agent's deal page, cannot be changed once the deal starts (by design in the database; the local store does not enforce it), and the public API's CreateDeal does not take them. An agent may tick all six, and then the comparison never flags a method; the officer sees the full list (166).
- Copying provider documents and retrying owner links through the desk are tested to their gates and refusals only; a successful run is not, as the in-memory provider supports neither.

Site and error pages:
- No browser test causes an error page; "Try again" (Next's `retry` on every error page) is tested as a unit only. The root and top-level error pages say "Nothing you entered was lost from our records", which is not guaranteed for a failure in the middle of a send.
- The sector pages are not linked from the home page body (they are in the nav, the phone menu, the footer and `/coming-next`).

Earlier passes:
- Work through the desk (`throughDesk`) holds its transaction open while it calls the screening provider and puts files in storage. A refused desk line leaves a stored file with no row.
- Local mode transactions: a transaction whose final file write fails puts memory back after other writers may have gone on, so their rows go too. Reads are not held, and a nested call has no savepoint. The API key and webhook file is outside them.
- The fake accounts backend lets two sign-ups with the same email at the same moment both succeed.
- The boundaries test does not follow a helper into another function.
- An older waiting officer upload that the migration did not carry over can no longer be accepted or returned.
- The demo seed's membership task in the operator queue names an agent, so the demo page says there is nowhere to take them out.
- The touch-target spec does not cover `/auth/second-factor` or the webhook redeliver button.
- 19 screenshots in `docs/screens/m1` and `site-v2` were reduced to 256 colours to get under 1.5 MB, not retaken.
