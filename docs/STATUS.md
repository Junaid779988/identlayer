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
| M2. Data and access | Built; Supabase is a seam | 44 migrations (46 tables, each listed with its owner, row-level security and append-only rule in `docs/SCHEMA_PROPOSAL.md`, which a test holds to the migrations), row-level security, append-only evidence, roles, second factor, the local demo seed. The migrations pass the database suite on Postgres 16; none has run on a hosted project. Sign-in is tested against a fake provider only. |
| M3. Buyer link and verification | Built; Sumsub is a seam | The link flow, source of funds, uploads and our own screening. Identity checks run on the simulator in local mode. The brief's measure (an overseas buyer finishes on a phone in under 10 minutes) is timed in `e2e/buyer-time.spec.ts` at 390 px over our model of slow 4G: under 9 minutes against our own model of a careful buyer, with the identity step counted at the 3 minutes the screen promises, since the Sumsub WebSDK has never run here (191). Company and owner links are not timed (192). The Sumsub path (checks, owners linked to the company, the AML case read as candidates for the officer, monitoring webhooks, document copies) is tested against a fake Sumsub server only (132 to 136). |
| M4. Console and brokerage workspace | Built | Queue, matches, risk, decisions, report drafts with deadlines from the pack (or "Deadline not confirmed"), the agent screens, deals as cards or a table. |
| M5. Files and the developer portal | Built | Buyer file PDF and web view, consented sharing, the developer portal (a card per project with its files this month on the home, this month and all time on Projects, brief 7.4; 185), the access log, the public file check. The brief's broker card ("41 compliant, 3 need attention") is not built: what a developer may see of a broker's standing is 57. |
| M6. Launch | Built; billing is a seam | Marketing site (ten guides, each traced to the rows of the regulatory map: the six of the site pass and, from the buyer pass, politically exposed persons, enhanced checks and high-risk countries, tipping off, and STR and SAR), sign-up (brokerage or developer), onboarding with the officer approval upload, admin, offline demo. The sign-up to first link run is timed in `e2e/m6.spec.ts` (brief 18, M6): under 15 minutes against our own model of a first-time person (707 seconds to the first link, 735 with the approval checked; the run itself under 15 seconds). On the way the owner sets up an authenticator app on the real second-factor screens, as brief 5 requires of owners: the run's server sets the test-only `IDENTLAYER_TEST_LOCAL_SECOND_FACTOR=1`, so the new owner's session starts at aal1 and setup stays closed until a real code is entered. The model counts installing the app (2 minutes) and scanning it (1 minute). Without that switch, local accounts and demo people stand for someone already past the second factor. Stripe billing is written and tested with a fake HTTP client; it stays closed until keys and price ids are set (128 to 131). |
| M7. Inspection pack | Built | ZIP with manifest and PDF index, including reads made under emergency access. The named officer or deputy and, since the desk pass, the owner export it (brief 5; the owner without waiting for the officer approval, 180). One ZIP per pack, held by both stores (the database's unique index `files_one_zip_per_pack`). |
| M8. Compliance programme | Built | Business risk assessment, policies, training. Review and training intervals are the officer's dates, not rules (69, 70). |
| M9. Managed service desk | Built | The desk, its queue and the full client console, desk assignments from `/admin/desks`, one named desk officer per client. The named desk officer starts deals and sends links for the client in hand (brief 5; whether an assisting officer may too is 179, the deal's agent is 181). No service level targets set (73). |
| M10. Reusable identity | Built behind a flag | `IDENTLAYER_FLAG_REUSABLE_IDENTITY=demo`, demo organisations only, simulator only. Waits on the Sumsub contract and endpoints (21, 80, 81) and legal review of the consent (82). |
| M11. Arabic for the console | Not built, dropped | Owner decision of 9 December 2026: English only. |
| M12. Dealer workspace | Built, demo organisations only | Opens only for demo organisations until the dealer questions (40 to 46, 86, 87) are answered. |
| M13. Corporate service providers and auditors | Built, demo organisations only | Same gate. Questions 36 to 39 and 47 to 51, 88. |
| M14. Public API and webhooks | Built | In supabase mode the API's own records are in their own tables (schema `api_records`), closed to everyone signed in; tested on PGlite and Postgres. The webhook job is listed in `vercel.json` with the other jobs, which has never run (138). Under the current `vercel.json` it runs once a Dubai day (03:45 UTC, 07:45 in Dubai), so a CRM may wait up to 24 hours for an event or a retry unless it calls the API or the owner presses "Check for new events". How often it should run is question 74; the schedule is unchanged until it is answered. |
| M15. First non-UAE pack | Documentation only | `docs/M15_COMPARISON.md` ranks Saudi Arabia first and Kuwait second. No pack until questions 89 to 96 are answered from primary texts. |

Also built outside the milestones:
- **Scheduled jobs** under `/api/v1/jobs` (daily re-screening, deadline reminders, link expiry, agent and developer emails, webhooks, list checks, retention): logged and safe to call twice at once. Each runs once per Dubai day, except the webhook job, which runs on every call (core `JOBS`, cadence `every_call`); `vercel.json` still calls it once a day (74). Nothing calls them yet: `vercel.json` is ready if the host is Vercel (138). Either `IDENTLAYER_JOBS_SECRET` or `CRON_SECRET` is accepted.
- **Retention**: dates on records, legal holds placed and released by the named officer, on the console and the desk, all officer-only.
- **Workspace settings**: link lifetime (142) and email preferences per organisation, the brokerage logo on the link and on buyer files (143), developer organisations with their own settings (144). A developer that signed itself up is offered for buyer files once the platform team confirms it at `/admin/developers` (156).
- **Emergency access** for platform staff (brief section 5), one live grant per person and organisation, every read shown to the organisation's owner and officers.
- **Console views**: the console home's "Due today", "Cleared this week" and queue views "Today", "This week" and "Waiting on client" (definitions in `docs/APP_GUIDE.md`, questions 168 to 170); the officer's deal page with a card per party (checklist ring, risk meter), a Payments card with the engine's report marker on the payment that fires it, the agent in the subtitle, a link panel for parties and owners on the console as on the desk, the file spine kept in view and "Record decision" in the header (brief 7.2); a greeting by the Dubai clock and "Reports ready" counting ready reports only, drafts named under it (brief 7.1), on the console home and the desk's client console home alike (core `consoleGreeting` and `reportsReady`; 200, 201); a staff-safe file spine on the provider staff engagement page that never shows compliance starting a check (199, 211); a file spine on the dealer officer's supplier file, from its officer-only events, as on the dealer customer and sale pages; setup shows a checklist of status pills, the Stepper is kept to the buyer flow and the new-deal wizard (brief 6.7); dense mode (a TanStack table) on every console list (home queue, queue, matches, parties, decisions, reports, monitoring, audit, reused identities) and the dealer and provider officer lists, on the console and the desk's client console, remembered per person, the same views on the desk's client console home (desk pass), "New deal" in the console home's header for its officers and owner (brief 7.1), rendered once on the server in the chosen view; a field-by-field copy view on report drafts (our own fields, not goAML's: 9, 10, 159); one Recharts chart, checks per month on `/admin/usage`.
- **Risk meter** (brief 6.7, risk pass): the segmented bar and the top three reasons on the console party and deal pages, the dealer customer and supplier files and the provider officer file, officer-only; each reason opens the record behind it (core `riskEvidenceOf`) or its factor row, saying so (208 to 210). `/design` shows every state and `LevelIcon`.
- **Emails**: HTML and text templates. Every email to a reader (party link, team invitation, agent update, officer reminder, developer notice) passes `assertNoTippingOff` when it is written and again in `sendTemplated`, the only way they reach the provider; a party link is checked before the link is stored. The subject, plain text, HTML words and the attribute values a reader sees (alt, title, aria-label) are read with the names the reader knows and the template's own links taken out, no other attribute may hold an address, and each link must be one of our own paths (core `EMAIL_LINK_PATHS`), so a link's random token never stops an email and no address carries a word (property test over 3,000 and 6,000 seeded tokens, many containing refused words). The one email not checked is a walkthrough request, to our own inbox. Every email sent in a brokerage's name (party link, team invitation, agent update, officer reminder, and the developer's shared file notice) carries the brokerage's accent, only where white text on it meets 4.5:1, and its logo as an inline image, with its name in text when there is no logo that reads (brief 12; 189).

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
- The rest of the regulatory reading, each with what the build does until a source answers it: CNMR and PNMR fields (6), the UAE local terrorist list and the UN consolidated list, their address and format (7, 63), how often to re-screen (8), no number of days for an STR or SAR (11), the FATF lists (13), replies to FIU requests (14), connected counterparties (15), the financial free zones (16), the National Risk Assessment (18, 72), what the REAR cash amount is measured against (26), working and business days (27), "related to" a high-risk country (28), when a confirmed match is reported (29), former politically exposed persons (30), what starts the five years of retention (31), instruments under the 2018 law (32), where the guidance goes further than the regulations (33), the supervisor's approval in writing (34), the two documents not yet read (35), how soon an officer must call a possible match (64), and whether the copy view stands in for the goAML forms (159).
- Whether every officer of a managed desk may read the desk's report lines, or only the client's named officer (101), and who may see and change desk assignments (145).
- Whether the owner should prepare report drafts (97). Today the owner reads reports and writes none, in both modes: every report write goes through `requireNamedOfficer`. Agents' view of checks (M2 entry in the changelog).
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
- Team: whether the team list should name who was invited (160), whether a held organisation's people may still append events (161), how long an invitation works (163), how a resend works (182), whether an invitation outlives its sender (183).
- Deals and the buyer link: what a used link shows (164), which entries a developer sees on a shared file (165), whether comparing payment methods is enough for RE-076 (166) and what every method expected means (184), whether the desk's provider document lines stay with the report lines (167).
- The console: when "this week" starts and ends (168), what counts as cleared (169), who is waiting on the client (170), how often a long webhook send renews its lease (171).
- Dates: whether an inspection period means Dubai days (176), whether a report's due date should be a date column (177), whether billing usage months should be Dubai months (178).
- Copy and the brief: verification bundles in billing (172), "Start free" or a trial (173), and signing off two library choices that differ from the brief, server actions in place of react-hook-form (174) and our own PDF writer in place of @react-pdf/renderer (175).
- The desk's deals and the owner's export: whether an officer who only assists at a client may start deals and send links there (179), whether the owner's export should wait for the officer approval (180), and who is the agent on a deal the desk starts (181).
- The marketing home (186): brief 7.5 asks for its headline ("Every buyer checked. Every report drafted. Every record kept."), its subline, "Start free" and "Book a walkthrough", a live file spine, then sector cards, three numbered steps, an inspection pack preview, security and data handling, pricing from config and guides. The built home follows `docs/site/v2/DIRECTION.md` 10.1 (the story of one sale) and has none of those sections on the page; they live on their own pages. The owner chooses one of: keep the built home; rebuild it to 7.5; or keep it and add some of 7.5's sections (say which: sector cards, three steps, inspection preview, security, pricing, guides). Also whether "Start free" may be used (173). Nothing changes until then.
- Parity pass: whether a report's hold should count from the goAML day the officer types rather than from when the filing is recorded (194), and whether naming an officer or deputy should be refused when every seat is taken (195).
- Buyer pass: how long the identity check takes on the Sumsub WebSDK (191), timing the company and owner links, whose "about 3 minutes" for an owner cannot hold while the identity screen alone promises 3 (192), and whether an attempted transaction never carried out is an STR or a SAR, where the guidelines and the STR and SAR rows differ (193). No lawyer has read the ten guides.
- Officer pass: whether the console greeting should use a first name (188), how the brokerage's logo travels in email (189), and whether the payment marker on the deal page should spell out the report (190).
- Docs pass: what "files this month" counts on a developer's project card (185), whether `enhanced_checks` and `retention_events` should refuse the server's updates and deletes too (187), and signing off 174 and 175 so the unused packages can be removed (`docs/ARCHITECTURE.md`, "Libraries").
- The other sector packs, which stay open to demo organisations only until these are answered: corporate service providers (36 to 39, 88), dealers in precious metals and stones (41 to 46, 86, 87), accountants and auditors (47 to 51). The first non-UAE pack waits on the Saudi texts (89 to 96) and on checks of Qatar, Oman and Kuwait (98 to 100).
- Design: three brief colours under 3:1 for icons and dots (23) and ink-3 at 3.07:1 (24).
- Schema and records: invitations (54, answered for now by the team pass), columns for officer approval checks (59), sign-up and sign-in outside local mode (62), where an officer's read of an uploaded document is logged (105).
- The compliance programme: how often the business risk assessment and policies are reviewed (69), how often staff are trained (70), whether viewers are trained (71), and service level targets for managed clients (73).
- Reusable identity: Sumsub's reusable KYC endpoints, price and contract (80), and how one person is recognised across brokerages (81).
- Lists, Sumsub and Stripe: where list files come from (139), ordering two answers from Sumsub's AML case (147), how Stripe answers a repeated checkout request (150), where Stripe counts overage dated inside a period already invoiced (151), whether pending invitations hold a seat (153).
- Parity pass, surfaces: what provider staff may see on their file spine (199) and whether they may see that compliance ran a check (211, surfaces pass), where the service target sits on the desk's client console home (200), and whom the desk's client console greets (201).
- Robustness pass: whether an "owner linked" event should keep the provider's beneficiary id (202), and what the record says when an owner link is later gone at the provider (203).
- Risk pass: where a reason resting on several records links (208), whether an officer's observation should point at a record (209), and where a suspicion report reason links outside the console (210).
- Hardening pass: which words a brokerage, developer or deal name may hold (214), whether files may be put in storage inside the database write that records them (215), and whether a local-mode production server must have `IDENTLAYER_BASE_URL`, and https (216).
- Docs reconciliation: whether screenshots may stay filed by surface rather than by milestone, as brief 6.12 asks (217; see "Screenshots" below).

## How to run it

- Install once: `pnpm install`.
- Local demo: `pnpm dev`, then open `/sign-in` and pick a demo person. Data lives in `apps/compliance/.data`; `pnpm --filter @identlayer/compliance seed:reset` starts again. `IDENTLAYER_SEED_DESK_DEMO=1` adds the managed desk demo; `IDENTLAYER_SEED_OPERATOR_DEMO=1` adds two operator queue tasks.
- Checks: `pnpm check` (contrast, regulatory map, typecheck, every unit test).
- Database tests: `scripts/db-test.sh` (needs Postgres 16 installed; starts and stops its own server). The db and compliance suites also run on a server with `IDENTLAYER_TEST_DATABASE_URL` (see `docs/SUPABASE.md`, "Tests").
- Production build: `pnpm --filter @identlayer/compliance build`, then `next start`.
- End-to-end tests: one Playwright project per surface, each on its own port and data directory; the command for each is at the top of its file in `apps/compliance/e2e`.
- Supabase mode: set `IDENTLAYER_DATA_MODE=supabase` and the settings in `docs/SUPABASE.md`. Without them every signed-in page fails closed.

## Screenshots

Screenshots are filed by surface, not by milestone: `docs/screens/<surface>/`, for example `console`, `link`, `desk`, `dpms`. This departs from brief 6.12, which asks for `docs/screens/<milestone>/`. Only M1 and M2 were filed by milestone (`m1`, `m2`); from M3 on, every pass wrote to the surface it changed, and no `m3` to `m5` folder was ever made. The reason: a surface is changed by many milestones and passes, and each retake replaces the file in place, so a surface folder holds the latest of each screen once, where milestone folders would hold stale copies of the same screen side by side. `docs/screens/README.md` lists each folder and the milestones it evidences. The owner may still ask for milestone folders (217); nothing is moved until then.

## Not done, still buildable

Dependencies:
- Installed and unused, waiting on the owner and an install: `@react-pdf/renderer` (175), `react-hook-form` and `@hookform/resolvers` (174). Nothing in the app's source, tests, config or scripts imports any of them (checked in the docs pass). Removing them needs the owner's sign-off and then a `pnpm install` that rewrites the lockfile, which this build does not run.
- Also installed and imported nowhere, with no owner question behind them, so only the install is waiting: `jszip` in the app (inspection pack ZIPs are written by core's own writer) and `@radix-ui/react-collapsible` in `packages/ui`.
- No `package.json` asks for `latest` any more: the ten `@radix-ui` entries that did and `cmdk` in `packages/ui`, and `@hookform/resolvers` in the app, are pinned to the versions `pnpm-lock.yaml` had already resolved, and `pnpm install --offline --frozen-lockfile` passes with no resolved version changed. `src/test/dependency-pins.test.ts` fails if `latest` comes back.

Sumsub and screening:
- The party's "Identity provider" section shows the provider's checks, match details, answers, events (held for a screening reason, `verification.provider_changed`, owner links, alerts) and copied documents, to officers and the owner only. The desk has the same actions through `throughDesk` (flows pass): copying documents, retrying owner links and the copied document download (`/desk/console/parties/[id]/provider-documents/[sha256]`), with the console's gates plus the desk's named officer gate; the copy and read lines are kept with the report lines (question 167).
- The link page still opens Sumsub's hosted WebSDK; embedding it waits on question 148.
- Owner links are retried, but a double link under real concurrency at Sumsub is not ruled out (136, 149).
- Monitoring answers are ordered by our own read time, since the AML case has no version (147).
- The M3 acceptance has not run against the Sumsub sandbox (`docs/SUMSUB_SANDBOX.md`).
- When a list entry changes, the officer's earlier decision on it still shows as in force, even though an alert is raised.

Billing:
- Billing records in local mode are a file outside the local store's transaction. Local mode never takes Stripe webhooks, so this is not reachable today.
- Cancelling a checkout reads every page of open (and then complete) Stripe sessions through the SDK's auto-pagination (162, resolved in the team polish pass).
- Team invitations (54, 153): an owner or admin of a brokerage or developer invites someone; a waiting invitation is a row with a hashed single-use token that holds a seat until it is accepted, withdrawn or runs out after 14 days (163). The person accepts at `/invite/<token>` by signing up or, if signed in with the invited address, with one button; the membership is added with the invited role. Wrong address, used, withdrawn and run-out links are refused, and so is joining a suspended or read only organisation (the invitation waits). Through the Data API nobody signed in adds an admin, agent or viewer membership any more: only the owner naming an officer or deputy (onboarding), which counts as a seat once named but is never refused for want of one (129, 153, 195). An owner or admin resends a waiting invitation by typing the address again: a new link, the old one withdrawn (182). A waiting invitation is withdrawn, with an event, when its sender leaves or is no longer an owner or admin, in both stores (183). An invitation is written only for a sender who may send it at that moment, and only the owner invites or resends an admin; an officer or deputy named directly stays an officer role for signed-in people (review, 153, 183). Invitations are listed by role and date, not by address (160). Someone already in another organisation can accept; which organisation opens at their next sign-in follows question 104.
- Stripe events that name no organisation are listed for the platform team at `/admin/billing-events`.
- Whether Stripe puts a period's late overage on that period's invoice is not known (151).
- A checkout request that never reached Stripe and is resent more than 10 minutes later is refused by Stripe until the lock ends.
- `/pricing` is rendered on each request; with Stripe connected it reads prices at most once every five minutes.
- A resend whose email cannot be sent leaves no invitation waiting; the owner invites again (182).

Storage, API and holds:
- Signed storage links read the whole file to check it before signing (157); someone holding the service role key could still change a file inside a link's 5 minutes.
- A webhook send renews its lease while it runs (171). If the lease is lost anyway, the send is stopped and not recorded: the lease check and the record are one conditional update (`deliveries.recordAttempt`). A receiver may still get the request twice (once from the send that lost its lease, once from the one that took it); the `identlayer-delivery-id` header is the same on both, and the API reference now tells receivers to drop a repeat by it.
- `apiSettings.test.ts` runs on the local API store only.
- Local holds match the database: a reader under emergency access reads `on_hold` (tested), and the local store applies `status_needs_decision` to every writer.
- The API's Deal answer returns `expectedPaymentMethods`, in core's order; both OpenAPI enums (Deal and CreateDeal) are built from core's `PAYMENT_METHODS`, and `api.test.ts` fails if they differ (parity pass). The API's deal answer names the managed officer's user id as `agentUserId` on a deal the desk started (181).

Console:
- Business dates are Dubai dates everywhere (`today(ctx)` is core `dubaiDate`). Billing usage months stay UTC months, like Stripe's periods (178).
- The monitoring and reused identity tables in dense mode have not been seen in a browser: the seed has no rows for them.
- Switching dense mode renders the page again on the server, so the switch takes one round trip.

Jobs, retention and settings:
- The agent update window is a fixed 24 hours.
- List snapshots are stored, but no list is downloaded yet (139).
- A hold placed while the purge runs on the same record is not serialised with it (the purge is off).
- A change to the organisation row written straight through the Data API by a signed-in person now leaves an `organisation.record_written` event from the database. Members of a suspended or read only organisation are refused every write through the Data API except appending ordinary events (59, 161). The existing trigger on `managed_assignments` writes events that are not officer-only (145).

Deals and the buyer link:
- Expected payment methods show on the agent's deal page, are taken by the public API's CreateDeal and returned in its Deal answer, and are written once for everyone in both stores. When all six are ticked the officer is told plainly that the comparison excludes no method; no rule is invented (166, 184).

Site and error pages:
- No browser test causes an error page; "Try again" (Next's `retry` on every error page) is tested as a unit only. The error pages, the link's error page and the forms' catch-all error no longer promise that nothing was lost: they say what was last sent may not have been saved and to check it (`error.test.tsx`).
- The four sector pages are linked from the home page body, under "where identlayer is today". The home itself still departs from brief 7.5 (186).

The desk and the inspection pack:
- The link panels on the officer's deal page (console and desk) cover each party and every owner traced beneath it. A browser test sends an owner a link from the console deal page on the owner link demo seed (`IDENTLAYER_SEED_OWNER_LINK_DEMO=1`, `e2e/officer-deal.spec.ts`); the surfaces pass added the same for the desk's client console on the owner link demo seed's Demo Estates deal (Demo Lagoon Walk 306), including that no link leaves the desk and that another brokerage's officer gets a 404.

Dates:
- A filing's `filed_at` is the moment it is recorded, on the store's clock, in both modes; the goAML day the officer types is kept on the filing (`goaml_filed_on`, never after the recording day) and shown as "Filed in goAML on" (parity review). Whether the hold should count from that day instead is 194.
- `reports.due_at` is a `timestamptz` holding a date, read as its Dubai date (177).

Earlier passes:
- Work through the desk never calls the identity provider with a transaction open (parity pass): a copy of the provider's documents and a screening make their own write after the provider answers, with the desk's line inside it; an owner link retry writes the desk's line first and then calls the provider, which is read before every link. Work that puts files in storage through the desk (an inspection export, a buyer file, a policy PDF, a copy of the provider's documents) holds its files until the desk's line is written (robustness pass and its review), so a refused line stores nothing; a storage write that fails part way still leaves the files already put, named by their hash, with no row.
- Local mode transactions: a transaction whose final file write fails puts memory back after other writers may have gone on, so their rows go too. Reads are not held, and a nested call has no savepoint. The API key and webhook file is outside them.
- The fake accounts backend lets two sign-ups with the same email at the same moment both succeed.
- The boundaries test does not follow a helper into another function.
- An older waiting officer upload that the migration did not carry over can no longer be accepted or returned.
- The demo seed's membership task in the operator queue names an agent, so the demo page says there is nowhere to take them out.
- The touch-target spec does not cover the webhook redeliver button (`/auth/second-factor` is covered since the surfaces pass, with the test-only local second factor). No screenshot exists of the second-factor screens in local mode; they are the same screens as `docs/screens/account`.
- 19 screenshots in `docs/screens/m1` and `site-v2` were reduced to 256 colours to get under 1.5 MB, not retaken.

From the officer, buyer, parity and docs passes (integration, 10 December 2026):
- No branded email has been seen in a mail client or sent through Resend.

From the email, parity (surfaces), robustness and m6 passes (integration, 10 December 2026):
- If writing the client's "owner linked" event fails after Sumsub made the link, the record shows the try as failed until the officer tries again, the next daily re-screening job runs or someone presses "Screen again" on monitoring; each reads Sumsub's beneficiaries and records the link once, under the organisation's lock, so runs at the same moment record it once (robustness pass and its review). A link removed at Sumsub after it was recorded stays recorded (203); owner link evidence no longer hashes Sumsub's beneficiary id (202). The lock (`recordOwnerLinkOnce`) and the job's read as the officer are tested on Postgres too (hardening pass, `owner-link.postgres.test.ts`, PGlite and a throwaway Postgres 16); that test found the job read the record at `aal1`, saw no link and wrote the same link again every day, now fixed. On a store holding owner-linked events written before the payload change, the first run would record each such link once more; nothing has run on a hosted service, so no such record exists.
- The console's own copy of provider documents (outside the desk) holds its files and puts them in storage after its events, inside the same write, as work through the desk does (hardening pass). A storage write that fails part way through that flush still leaves the files already put, named by their hash, with no event (215).
- Emails: a brokerage, developer or deal name (community, unit, a dealer's goods, an engagement's title) is still taken out before the word and address checks, but only a name that could be saved today: names are refused where they are saved when they hold an address or a refused word other than "Holding", "Flag" and "Match", and a name stored before that is read like any other word, so the email is stopped (hardening pass; which words are ordinary in names is 214). The database does not check names; a name written straight into it is caught only by the email check. `IDENTLAYER_BASE_URL` is checked at start in production and on every use. A listed link followed by text such as `.x`, and a bare domain in an email's words, are refused. No lawyer has read the reworded tipping-off guide sentences.
- Provider staff spine: an identity check or screening compliance starts is left off the spine, and an outcome compliance fetched is shown as identlayer's (surfaces pass); the page's identity state still changes when compliance runs a check, which is 211.
- Test-only local second factor (`IDENTLAYER_TEST_LOCAL_SECOND_FACTOR=1`): sign-up, `/sign-in` and joining from an invitation start an `aal1` session; a signed-in local account that accepts an invitation is switched to the organisation it joined (hardening pass) and, with the switch on, sent to `/auth/second-factor` when its new role needs one; this is tested as a unit (`accept.local.test.ts`), not in a browser. The fake provider accepts the same code twice within its window and has no rate limit.

From the surfaces pass (10 December 2026):
- The provider staff engagements empty state ("Open an engagement") and the jump buttons on training courses and policy versions are checked by the empty state register (`src/test/empty-states.test.ts`) only, not in a browser: every demo provider has an engagement, and every seeded policy and course list has rows.
- Risk versions, desks and the other lists that fill on their own keep no button; the register gives the reason for each.

From the risk, surfaces, hardening and docs passes (integration, 10 December 2026):
- Risk meter: a `record:` reference is checked against the page only on the provider officer file; elsewhere it opens the factor row. The dealer supplier file shows no screening matches, so a match reason there opens the factor row. A reason resting on several records opens the factor row (208), none reaches a document (209), and a report reason on the dealer files opens the factor row (210).
- Names refused for their words: onboarding's organisation step, the dealer's sale form, the engagement form and the platform's new organisation form show their general message, not the reason; the new-deal wizard and sign-up say why. The API's refusal (`NAME_REFUSALS.word`) names "report" and "hold" to the API client. Letters split by spaces or hyphens, look-alike letters and punycode hosts pass the word check.
- Supabase mode: a person at `aal1` who accepts an invitation to a role that needs a second factor lands on "Enter your code" rather than going to the second factor first.
- The broker agent's timeline (`agentWork.ts`) lists `verification.started` without the staff spine's rule; no officer path starts a broker party's check today, so it cannot show compliance starting one, but it would need the rule if one is added.
