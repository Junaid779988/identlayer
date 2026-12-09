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

## Review of the app foundation (9 December 2026)

An independent review of `apps/compliance` before the surfaces are built on it. Defects found and fixed, each with a test in `src/server/review.test.ts`, `src/test/boundaries.test.ts` or `e2e/review.spec.ts`:

- A page rendered, and its output reached the browser in the document's data, even when its layout had turned the person away. Every page now gates itself with `getPageContext`, and the "not built yet" page checks the gate first.
- A managed officer who was assigned to a client but not named as its officer could record match decisions, flag suspicion, mark reports ready and verify source of funds. Deciding now needs `requireNamedOfficer`.
- Nothing in the data layer stopped a deal or party being written as cleared or declined without a decision. `guardDecidedStatus` now does. A party who submitted after a decision reset their status to submitted; that is fixed.
- The holder of a party link could issue themselves a new link with a longer life and have the brokerage email any address. They could also give consent for the owners beneath a company. Both are closed.
- The store handed to link holders and webhooks exposed screening matches and risk assessments. It is now masked like an agent's.
- A context could be built for another organisation by any role. Only the managed service can now name one.
- Uploads had no use-case, no type or size limit, and source of funds accepted any storage path. `uploadPartyDocument` sets the rules and the path.
- A failure while syncing report drafts went back to the agent who recorded the payment. It now goes to an officer-only event.
- A buyer file could be shared with any organisation. Developers only now. Developer views of shared files were not written to the access log. They are now.
- The desk page failed for the desk's own owner or admin. A payer not on the deal and an agent id from outside the organisation were accepted. A malformed token was counted under a shared key, and the rate limit trusted a header a caller can write. The outbox stamped emails with the wall clock, so a seed was not the same twice. A verification that changed without completing wrote no event. The webhook read a body of any size. Each is fixed.
- Design: the summary rows were three identical tiles (now 6 + 3 + 3), the collapsed rail had no search or sign out, and the billing refusal put a second `main` inside the shell.

Screenshots in `docs/screens/m2` were taken again. English only, per the owner's decision of the same day.

## Regulatory round two (9 December 2026)

The law, the Executive Regulations, Cabinet Resolution 74 of 2020, the Ministry's circulars, the STR/SAR guidance and the guidance for the other three sectors were read and merged.

- `docs/regulatory/requirements.json` grew from 645 to 2,214 rows. Each row now has `file`, `instrument` and `pack`. No existing id changed. One round-one row was corrected: DG-317 is on page 64, not 63.
- `docs/regulatory/sources.json` lists the 24 documents. `scripts/regulatory/` holds the tools: `merge.mjs`, `verify-quotes.mjs`, `render-map.mjs`, `sync-pack-rows.mjs`. All 2,214 quotes verify against the source texts.
- `docs/REGULATORY_MAP.md`: Part A judges each line of the brief against the law first. Parts B to J are generated.
- `docs/OPEN_QUESTIONS.md`: 2, 5 and 17 resolved. 29 to 35 added.
- The real estate pack (version 0.2.0) cites the law, the regulations, the cabinet resolution or a circular wherever one states the rule, with guidance rows as supporting sources. It has no unconfirmed rule left.
- The other three packs each have their own file (`ae-dpms.ts`, `ae-csp.ts`, `ae-auditors.ts`) and their own generated rows file.

Changes in behaviour:

- A partial sanctions match now blocks "proceed" until the Executive Office's reply to cancel the suspension is recorded (TF-047, TF-050). It did not block before.
- The partial match report is due five business days from the suspension or rejection, and the deadline is now confirmed (SR-072, TF-061).
- The confirmed match report is "without delay" from Cabinet Resolution 74 of 2020, with the other stated periods shown beside it. They disagree (question 29).
- Retention takes the latest of six events. The completion of an investigation is new (ER-100).
- A partial or confirmed match returns the full list of steps: freeze or suspend, keep in place, email the Ministry, tell nobody.

Not done here, because `apps/compliance` was out of bounds for this change:

- Two tests in `apps/compliance/src/server/usecases/usecases.test.ts` expect the partial match deadline to be "not confirmed". They now fail and need `confirmed: true`.
- `queueForOfficer.ts` points at open question 5, which is resolved.
- The app and the database do not yet know the retention event `investigation_completed`, the report types `RFIT` and `DPMSR`, or the two new fields on a match decision (`measureAppliedOn`, `executiveOfficeInstruction`). Until the second is stored, a partial match cannot be released in the app.

## M3. Buyer and seller link (9 December 2026)

Delivered: the link flow at `/l/[token]`, one task per screen: welcome, consent, identity, owners and add owner (companies), source of funds and add source, review, done. It resumes at the first open step. An expired, used or unknown link gets the same neutral "This link is not available" page with HTTP 200; only the rate limit has its own words. Documents go to `POST /l/[token]/upload` as a raw body for the link holder's own party, answered with a reason code (`unavailable`, `rate_limited`, `type`, `size`, `empty`, `mismatch`, `failed`). Use-cases: `linkFlowView`, `giveLinkConsent`, `runIdentityCheck`, `declareOwner`, `declareSourceOfFunds`, `uploadLinkDocument`, `submitLinkFlow`.

Fixed in review:

- Nothing on the server checked consent before identity checks, owners, sources of funds or uploads. Each now refuses with `blocked` until the recorded consent exists, read from the consent record and not from the party's status (an officer's hold changes the status).
- Seven design problems from screenshots at 390 and 1440 (captions off centre, "To do" shown as work in progress, an owners step that contradicted itself, and others).

Fixed in integration: sending the link now screens the party. Nothing in the app screened a party added in the workspace, so a buyer who completed a link reached the officer unscreened. The answer to the person is the same whatever screening finds, and a failure goes to an officer-only event.

Seamed or not done:

- No Sumsub sandbox credentials: locally the simulator stands in, labelled "Simulated check". The production path returns Sumsub's hosted address and checks the result when the person says they are done; the in-page Web SDK is not built.
- The brief's acceptance test (a company with two owners verified and screened against the Sumsub sandbox) needs Supabase and Sumsub, neither connected. The owner flow's identity step is not tied to Sumsub's company check.
- A holder cannot edit or remove an owner or a source after saving it (evidence is append-only); corrections go through the brokerage.
- Brokerage colour on the link: applied through `BrandScope`; the cobalt fallback for a colour that fails contrast is not built.
- Consent wording is the product's own and needs legal review (question 52).

## M4. Console and brokerage workspace (9 December 2026)

Delivered, console: home (today's queue in deadline order, 6 + 3 + 3 counts), `/console/queue`, matches and match review (both records side by side, the fields that matched, the list named in words, a call with a required reason), parties and the party page (identity, ownership tree, source of funds with "checked", screening history, risk factors with weight and source, the risk meter, enhanced checks, source of wealth), decisions and the decision page (recommendation, blockers with sources, proceed closed while blocked, reason required), reports (triggers, deadline from the pack or "not confirmed", mark ready, record filing with the goAML reference the officer types), monitoring (lists in use, "Screen again") and the audit log (chain verification, filters, paging).

Delivered, workspace: home, deals (search and filters), new deal, the deal file (next step, parties with stage, send or create a link, add party, record payment, documents, timeline), parties, team (named officer, roles, invitations sent) and settings (organisation, licence, pack, link colour with a contrast preview).

Accepted, through the running app: AED 60,000 in cash on a freehold deal gives a REAR draft with "Deadline not confirmed"; a partial match puts a report in the queue with five business days; a high rating keeps "proceed" closed until enhanced checks are recorded.

Fixed in review:

- An unassigned managed officer was answered with empty lists instead of a refusal, and could run "Screen again" for any organisation. Both now refuse.
- Source of wealth is asked for only on a high rating, so its rows and events told an agent the rating. Both are now officer-only.
- A hold or decline on a party who had not handed in moved them to "Handed in" in the agent's view. Handed in now reads only from the party's own used link.
- The link shown once could vanish after the page refreshed.
- e2e gaps: a router payload check that inspected an empty body, and replayed server actions as agent, owner, viewer and managed officer (all refused, nothing recorded).

Integration: `maskOfficerMaterial` moved unchanged from the app to `packages/core/src/platform/officer-mask.ts`, with its own tests; the app re-exports it.

Not done: risk assessment builder, policies, training and inspection pages (later milestones, still "not built yet"); no dense table view of deals; settings have no link defaults or notifications (nowhere to store them); the officer and deputy roles cannot be given from the team page (question 53); invitations create no membership (question 54).

## M5. Buyer files and the developer portal (9 December 2026)

Delivered: the buyer file panel on the console party page (issue, versions, share with a developer, withdraw, access log), the officer's PDF at `/app/files/[id]/pdf`, the developer portal (`/developer`, `/developer/files/[id]` and its PDF, `/developer/verify`, projects, brokers, settings) and the public check at `/f/[fileNumber]`, which confirms a file number without personal data. Every developer read is written to the brokerage's access log.

Fixed in review:

- A file could still be shared after a later hold, decline or exit on the buyer. Sharing now refuses unless the buyer is still cleared.
- The developer's copy carried the whole deal's status ("With compliance" while the seller was pending). It now records the buyer's own status only.
- The PDF said "the named compliance officer" when a deputy issued it, and "sanctions screening" made a claim about the lists used. Both corrected.

Not done: shared files have no expiry (question 55); the consent cannot name a developer because the deal has no developer field (question 56); the brokers page shows files shared only (question 57).

## M6, account part. Sign-up, onboarding, billing, platform admin and the managed desk (9 December 2026)

Delivered: `/sign-up`, `/sign-in`, onboarding (organisation, sector, officer with the approval upload at `POST /onboarding/upload`, team, plan, done; it resumes where it stopped), `/app/billing`, the platform admin (organisations, approvals and the approval document, plans, usage, packs, lists, emergency access) and the desk (clients, queue, client page).

Accepted, through the running app: a new organisation completes onboarding; without an accepted officer approval a decision is refused in plain words; once the platform admin accepts the upload the same decision goes through; billing shows no invented price and checkout stays closed.

Fixed in review:

- Any signed-in context could append an approved officer approval or a platform-only event and open decisions. `guardAccountRecords` (`src/server/account-store.ts`) now refuses both for user, link and webhook contexts.
- An officer no longer named in the approval could still decide. `requireNamedOfficer` now checks the approval names the caller (deputies still pass, question 58).
- Read only and suspended were enforced only at the page gate. The store now refuses writes in a read-only organisation and everything in a suspended one, and a suspended organisation's links do not open.
- Members of a suspended organisation saw a blank page; they now see why.

Seamed or not done: Stripe checkout and portal, Supabase Auth accounts and invoices report "not configured" (only the local demo path works, question 62); the desk cannot open a queue item into the client's console pages; the list health check always shows "no earlier download" because only the list in use is kept; read only and suspended are not enforced in the database (question 59); Sumsub unit costs are not set (question 61).

## Integration of M3 to M6 (9 December 2026)

- `e2e/story.spec.ts` walks one deal across every surface: an agent creates a deal and sends a link; the buyer completes it at phone width; the officer calls the possible match, checks the money, assesses risk and decides; AED 60,000 in cash gives a REAR draft that nothing the agent is sent names; the officer issues the buyer file and shares it; a developer opens it and the access log shows the read. It also follows every link on each person's pages to check the cross-links open.
- `src/test/boundaries.test.ts` now covers onboarding pages, route handlers under a surface, the link pages and the public file check.
- The marketing contact action reached the email gateway directly. It now goes through a use-case, `requestWalkthrough`.
- An unknown console address answered 200 instead of 404: the console's `loading.tsx` starts streaming before the catch-all can call `notFound()`. The console's pages and `loading.tsx` now sit in the route group `src/app/console/(main)` (addresses unchanged), and every surface's catch-all serves only its rail items not built yet (`plannedRestParams` in `src/config/nav.ts`, `dynamicParams = false`).
- Stale tests brought up to date, not loosened: `e2e/smoke.spec.ts` (four customer organisations on the admin home, "Risk assessment" as the page not built yet, the redesigned home page's sectors and pricing) and `e2e/console.spec.ts` (the payment form now opens from its button).
- `e2e/review.spec.ts` paths and the tipping-off sweep in `src/server/review.test.ts` now cover the M3 to M6 pages and reads (`dealListForAgent`, `dealFileForAgent`, `partiesForAgent`, `partyForAgent`, `sharedFileForDeveloper`, `projectsForDeveloper`, `brokersForDeveloper`, `developerSettings`).
- The unused `buyer.json` messages (the M2 placeholder for the link page) were removed.
- The Turbopack warning about dynamic file access in `packages/core/src/platform/local-store.ts` is gone: the data file is chosen at run time and is marked to be ignored by the tracer.
- Questions 65 and 66 were added: the marketing pages cited question 58, which is about officer approvals.

Across M3 to M6, still absent: Sumsub sandbox credentials, Stripe, Resend and Supabase keys. The Supabase-backed store, sign-in and storage are not implemented (seams that throw `NotConfiguredError`). No screenshots were taken for M3, M4 or M5 into `docs/screens/m3` to `m5`; surface screenshots are in `docs/screens/account`, `console`, `files` and `workspace`.

## New identity and marketing site rebuild (9 December 2026)

The owner asked for the logo to be redone and the site rebuilt without filler. Both are done; several things only the owner can supply are listed at the end.

Identity:

- The logo is version 2, "the cut": a lowercase i cut from one bar by one straight blade, with a wordmark drawn for it. The decision, the three competing directions and the comparison sheet are in `docs/brand/DECISION.md` and `docs/brand/v2/`. Version 1 is retired and kept in `docs/brand/explorations/`.
- The component is `packages/ui/src/Logo.tsx`. The files in `apps/compliance/public/brand` are the lockup (ink and white), the mark (default, ink and white), the favicon and the 192 and 512 px app icons, drawn by `apps/compliance/scripts/site/icons.mjs`.

Site (`docs/site/v2/DIRECTION.md` governs, `docs/site/v2/AUDIT.md` records what went wrong in the first build):

- 19 addresses: home, real estate, how it works, what an inspector sees, security, pricing, coming next, the guides index and six guides, about, contact, privacy, terms and the 404 page. The old `/sectors/*` addresses redirect to `/coming-next`.
- The home page follows one invented deal, Marina Gate 2, unit 1804, from the buyer link to the report draft. The hero is a live 16 second film of the file; the same film is exported to `public/site/hero.mp4`, `hero.webm` and `hero-poster.png` by `scripts/site/export-hero.mjs`. Every regulatory statement carries a footnote to its source, traced to a row in `docs/regulatory/requirements.json`.
- Only the real estate brokerage workspace is described as usable. Precious metals, corporate services and auditors are described as coming next, with a form that records interest.
- Three review passes before release: slop (copy and layout patterns), accuracy (every claim against the requirements rows and the code) and accessibility and performance (contrast, 44 px targets, focus, motion on transform only, reduced motion).
- In the last pass: the footnote on the home page's record section now sits on the sentence about five years; the home page's note on what a fingerprint cannot do now matches the inspection page; the real estate page lists all six events that start the five years, as the security page does; a status line in the real estate ownership drawing no longer runs off a 390 px screen; a test file that searched for dashes held a literal one and failed the no-em-dash check; and the stale route types under `.next/types` were regenerated with `next typegen`, so typecheck passes.
- Checks: typecheck clean; 316 app unit tests and 768 core tests pass; `e2e/site.spec.ts` passes 43 of 43; the contrast script passes 84 of 84.
- Screenshots of every address at 1440 and 390 px, full page at twice the pixel density, are in `docs/screens/site-v2` as `<route>-1440.png` and `<route>-390.png`. The first build's captures in `docs/screens/site` were removed.

Drafts:

- The privacy notice and the terms of service are marked as drafts, have not been reviewed by a lawyer, and show square-bracketed gaps for company details.
- Pricing describes what a plan includes and who decides on a buyer in each; it shows no prices.

Needs the owner:

- Prices. None are set; the pricing page says so.
- The legal entity: company legal name, registered address, licence number and issuing authority, contact addresses and governing law, for the privacy notice and the terms. A lawyer's review of both.
- The domain and hosting, including where data will be hosted and which company processes identity checks (security page, section 5).
- Analytics. The site has none; choose whether to add any, and what the privacy notice should then say.
- A trademark search for the name and the new logo before it is used in public.
