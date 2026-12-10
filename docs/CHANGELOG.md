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

## M7. Inspection pack (9 December 2026)

Delivered: `/console/inspection` (export form, past packs, what a pack holds and what it does not), `/console/inspection/[id]` (preview, integrity, contents, access log), and the route handlers `/console/inspection/[id]/zip` (ZIP with `manifest.json`) and `/console/inspection/[id]/pdf` (PDF index). Use-cases `exportInspectionPack`, `inspectionPageForOfficer`, `inspectionPackForOfficer`, `downloadInspectionPack`; core rules in `packages/core/src/platform/inspection.ts`.

- Only the named officer or deputy can export or download. Everyone else gets an empty 404 from both download addresses, and a refused download writes nothing. A changed pack answers 409.
- The review found that the business risk assessment, policies and training were listed as "not held" although M8 holds them. Fixed: each goes into the pack once the organisation holds it (`programmeRecordsHeld`); the independent audit is always listed as not held, with its requirement ids.
- Not done: the managed officer cannot export through the desk (no desk route; the use-cases allow only the organisation's named officer or deputy). Only 390 px is asserted by a test; 1440 px was checked by eye.

## M8. Compliance programme (9 December 2026)

Delivered: `/console/risk` and `/console/risk/versions/[version]` (business risk assessment: draft, sign-off, revise, every version kept), `/console/policies` and `/console/policies/[topic]` (register, versions, PDF upload through the `save` route handler, approval, the `document/[version]` handler), `/console/training` and `/console/training/[courseId]` (courses, completions, outstanding and overdue).

- The review fixed: saving an unchanged assessment made a new version; the policy upload read the body before the gate (it now refuses a declared body over 10.5 MB with 413 and reads the form inside `runAction`); viewers were labelled "Not required" with no source (now "Not confirmed", open question 71).
- Seamed or not done: programme records are stored as `programme` rows in `riskAssessments` (open question 67). There is no screen to edit an existing course (`saveCourse` accepts one). The seed holds no programme records, so a fresh start shows the empty states. Review intervals and training frequency are the officer's dates, not rules (questions 69, 70).

## M9. Managed service desk (9 December 2026)

Delivered: `/desk` (summary and one service card per client), `/desk/queue` (every client's items by deadline, deadlines not confirmed marked, an Open button per item), `/desk/clients/[orgId]`, and the client console: `/desk/console`, `/desk/console/decisions/[dealId]`, `/desk/console/matches/[partyId]/[reference]`, `/desk/console/reports/[id]`. Use-cases in `deskConsole.ts`.

- Opening a queue item opens the client's console on that item (`openDeskClientAction`). Decisions carry the managed officer's name, and every desk action is written to the desk's record.
- The review closed an access hole: the reused identity actions in the client console skipped the named-officer check and were not logged. They now go through `deskRunScreening` and `deskAssessPartyRisk`.
- Not done: the desk console has no party, monitoring, audit, inspection or programme pages, and its pages are copies of the console's rather than shared components. No service level targets are set (question 73). The e2e uses the env-gated seed `IDENTLAYER_SEED_DESK_DEMO=1`.

## M10. Reusing a verified identity across brokerages (9 December 2026)

Delivered: a reuse step at the front of `/l/[token]`, `/console/reused` and `/desk/console/reused`, behind the `reusableIdentity` flag, which is only ever on for demo organisations. Use-cases `reuseOfferForLink`, `shareReusedIdentity`, `withdrawReuseConsent`, `reusedIdentitiesForOfficer`; core rule `reuseOffer`.

- The review fixed: a share could override a final identity refusal at the receiving brokerage (now refused, reason `identity_refused`); an unassigned managed officer could read a client's reused identities; the owner could not open `/console/reused`.
- Seamed: Sumsub reusable sharing is not configured (questions 80, 21, 22c); only the simulator recognises one person across brokerages (question 81). Companies are not offered reuse (question 85). The consent wording needs legal review (question 82).

## M12. Dealer workspace for precious metals and stones (9 December 2026)

Delivered: `/dealer` (sales list), `/dealer/sales/new`, `/dealer/sales/[id]`, `/dealer/customers`, `/dealer/customers/[id]` for sales staff; `/dealer/officer` (queue), `/dealer/officer/sales/[id]` (DPMSR draft citing DP-192, goAML reference recorded by the officer), `/dealer/officer/customers`, `/dealer/officer/customers/[id]`, `/dealer/officer/suppliers`, `/dealer/officer/suppliers/[id]` (gold origin and chain of custody, citing GS rows). Use-cases in `dealerSales.ts`, `dealerOfficer.ts`, `dealerSuppliers.ts`. Seed: Demo Gold and Gems.

- A cash sale at AED 55,000 gives an officer-only draft; sales staff see the same words for it as for a sale below the amount.
- Seamed or not done: open only to demo organisations (`DEMO_ONLY_WORKSPACES`); the site still lists the sector as coming next. A sale is a deal row of sector `ae.dpms` (question 87). The DPMSR deadline shows as not confirmed (question 40); there is no goAML schema or submission. Matches for dealer customers are decided on the console's match pages. Further refiner due diligence items are open (question 86).

## M13. Engagement workspaces for corporate service providers and auditors (9 December 2026)

Delivered: `/provider`, `/provider/engagements/new`, `/provider/engagements/[id]` for staff; `/provider/officer` and `/provider/officer/[id]` for the officer (red flags, matches, risk, decision, reporting path with each deadline's start point and source). Use-cases in `engagements.ts` and `engagementReview.ts`; core in `packages/core/src/platform/engagement.ts`. Seed: Demo Corporate Services and Demo Audit and Accounting.

- Staff reads are byte for byte the same after a red flag, a control confirmation, a high rating or a suspicion report.
- Seamed or not done: open only to demo organisations. An engagement is a deal row of sector `ae.csp` or `ae.auditors`, and officer-only records sit in risk assessment rows (question 88). `homePathFor` in `access.ts` still sends these people to `/app` and `/console` for the "go home" link; sign-in lands on `/provider` through the persona's home. The red flag picker has no search.

## M14. Public API and webhooks (9 December 2026)

Delivered: `/api/v1` (deals, parties, payments, links, webhook endpoints; `openapi.json`, OpenAPI 3.1.0; a scheduler-only `jobs/webhooks`), `/app/settings/api` (keys shown once, webhooks, delivery and request logs) and `/app/settings/api/reference`. See `docs/API.md`.

- An API client acts as an agent on a masked store: a party whose deal has a REAR draft reads exactly like one without, in every answer and every webhook message. The API cannot read deals started in the workspace.
- The review fixed: a retried webhook endpoint creation returned the signing secret again (now 409); private addresses got past the webhook address check; a wrong method returned an empty 405; a bad `limit` showed the parser's words.
- Seamed or not done: no scheduler calls the webhook job (question 74); the API answers 503 in supabase mode (question 75); signing secrets are stored as given (question 76); webhook hosts are not resolved before sending (question 77); the rate limit counts per process (question 78); API actions show "System" as the actor (question 79).

## M15. First non-UAE pack: comparison (9 December 2026)

Delivered: `docs/M15_COMPARISON.md`, ranking Saudi Arabia first and Kuwait second, and questions 89 to 100. No code.

- Every fact rests on search extracts: the session's network blocked `rega.gov.sa`, `www.aml.gov.sa`, `www.gov.uk` and `www.legislation.gov.uk`, so no primary text was read in full. The review corrected six claims (among them Qatar's 20% ownership threshold, now "not confirmed", and Oman's repealed Decision 113/2021).
- Not done: no Saudi or Kuwait pack; it waits on questions 89 to 96.

## Supabase store and auth seam (9 December 2026)

Delivered: the Postgres store (`packages/db`), the alignment migration `supabase/migrations/20261209100000_store_alignment.sql`, the Supabase Auth provider, session mapping, sign-up and `/auth/callback` (`src/server/auth`). See `docs/SUPABASE.md`.

- The review closed four holes in the database layer: a managed officer who was assigned but not named could file a report; the officer's risk rating was copied to a column agents read; an exit showed as `exited`; a free-text status could name a report.
- Seamed or not done: never run against a hosted project. No sign-in or second-factor screens. Signed-in people do not yet get a store bound to them. The accounts gateway and storage are still seams. The status page says "Local demo store" in either mode.

## Integration of M7 to M15 (9 December 2026)

- A page for one record with an unknown id answered 200: the surface's `loading.tsx` started streaming before the page could call `notFound()`. The console's record pages now sit in `src/app/console/(detail)`, and the desk, admin, onboarding and provider surfaces keep their list pages and `loading.tsx` in a `(main)` group (addresses unchanged). `/console/parties/nope` and the other record pages now answer 404. `src/test/boundaries.test.ts` fails if a record page that calls `notFound()` sits under a `loading.tsx`. The workspace, dealer and developer record pages still show their own "not found" card with status 200.
- `/onboarding/upload` read the form body before checking the session. It now refuses a declared body over 10 MB plus 64 KB with 413 and reads the form inside `runAction`, after the gate. `e2e/account.spec.ts` checks both.
- Sign-up and officer approval acceptance made ids the Postgres store refuses. `newOrgId()` now returns a uuid and `approvedRowId()` (core) a uuid derived from the submission; `sign-up.postgres.test.ts` passes instead of being an expected failure.
- A supplier file could show an earlier check as the latest one: `readSupplierRows` (core) broke a tie of equal times by the rows' random ids. It now keeps the order the store appended them; a core test pins it. The use-case test that caught it failed about one run in three under load. On the Postgres store a tie keeps the order the query returns, which is not pinned.
- Checked, no change needed: the desk opens a queue item into the client console (M9), and the inspection pack includes the M8 records once held (M7 review).
- Tests extended: the tipping-off sweep in `src/server/review.test.ts` now covers dealer sales staff, engagement staff (after a red flag and a suspicion report), an API client with a REAR draft on its own deal, and the reuse step. `e2e/review.spec.ts` covers the reuse, API settings, desk console, dealer and provider pages, for dealer sales and engagement staff too. `e2e/story.spec.ts` follows every link on the new surfaces' pages as the new personas. `src/test/boundaries.test.ts` covers `/provider` pages and pins every `/api/v1` handler to `serveOperation`. `src/i18n/messages.test.ts` fails on a duplicate key.
- Stale tests brought up to date, not loosened: `e2e/smoke.spec.ts` (seven customer organisations on the admin home; no rail item is "not built yet" since M8; the rebuilt home page). The dealer and workspace specs read only finished response bodies, because in a production build the router leaves some prefetch bodies unfinished and waiting on them never ended; they now also fetch the page's router payloads in full.
- Not changed: the marketing site's "coming next" page says the other sectors' "screens are not built", although demo-only workspaces now exist. Marketing copy belongs to the site work.

## Routing fixes (9 December 2026)

- Soft 404s closed. `/app/deals/[id]`, `/app/parties/[id]`, `/developer/files/[id]` and the five dealer record pages showed a "not found" card with status 200. Their list pages and `loading.tsx` now sit in `(main)` groups (`src/app/app/(main)`, `src/app/developer/(main)`, `src/app/dealer/(sales)/(main)`, `src/app/dealer/officer/(main)`), addresses unchanged, and each record page calls `notFound()`. Another agent's deal, another brokerage's deal, a revoked or unshared file and an id that does not exist get the same 404 with the same page text (`e2e/smoke.spec.ts`, `e2e/workspace.spec.ts`, `e2e/files.spec.ts`).
- `homePathFor` sent dealer, engagement staff and their officers to `/app` and `/console`. It now reads the organisation's sector from the session (`sectorPackId`) and sends them to `/dealer`, `/dealer/officer`, `/provider` or `/provider/officer` when that workspace is open to the organisation. Personas no longer carry a `home` of their own, so sign-in and "Go to my home" agree. `access.test.ts` checks every persona's home, and every role's home in every demo organisation, is a built page.
- `/status` said "Local demo store" in supabase mode. It now says "Supabase database" there (`src/components/status/rows.ts`).
- Record pages have a skeleton again: `<RecordSuspense>` streams the body after the `notFound()` check, so the 404 still comes first. `src/test/boundaries.test.ts` finds every record page and checks all of this.
- Not done: the console and desk console record pages, rewritten at the same time to hand the page to a shared screen (`src/components/console/screens`), have no skeleton; a screen reads and renders in one call, so it needs splitting first. The boundaries test lists them as pending.

## M9 finished: the desk's client console (9 December 2026)

Delivered: one set of console screens for `/console` and `/desk/console` (`src/components/console/screens`, each taking a `ConsoleScope` from `src/components/console/scope.ts`: the gated context, the base path, the client banner, the lists the surface has, the server actions). The console's pages and the desk's pages are now thin: gate, build the scope (`consoleScope` in `src/app/console/scope.ts`, `openDeskConsole` in `src/app/desk/console/parts.tsx`), hand over. The desk's old copies of the decision, match and report pages are gone. New in the client console: parties and a party's page (with the buyer file panel and a desk PDF handler), monitoring, audit log, inspection pack (export, preview, ZIP and PDF downloads), business risk assessment and its versions, policies (with the save and document handlers) and training. The rail has a "Client console" section for them.

- The managed officer who is the client's named officer or approved deputy exports and downloads the client's inspection pack through the desk (M7). `deskExportInspectionPack` and `deskDownloadInspectionPack` check the officer is named, then run the console's own use-cases, so the integrity check (409 for a changed pack), the client's access log rows and the officer-only events are the same as on the console; then they write the desk's record. A managed officer assigned but not named is refused and nothing is written on either record. A pack of another organisation answers 404 on every address, whoever asks.
- Every other form on the new pages goes through a `desk*` use-case in `deskConsole.ts` (funds, enhanced checks, wealth, screening again, buyer files, business risk, policies, training), each logged on the desk's record with plain words in the activity list.
- The console and desk console record pages have their skeleton: a record screen reads first and returns null or a render function, and the page calls `notFound()` before `<RecordSuspense>`. The boundaries test no longer lists them as pending.
- The console's report page gained the "Open the deal" link the desk copy had.
- Tests: `deskConsole.test.ts` (six new: export and download with access log and events, the assisting officer refused, no crossing of organisations, the programme, party work and every new action refused to an assisting officer); `review.test.ts` (one new: every new desk use-case refused to nine kinds of people, nothing written); `e2e/desk.spec.ts` (four new: the client console pages and their links, the export and download, no crossing of organisations, 390 and 1440 px); `e2e/review.spec.ts` paths include the new desk pages.
- Not done: the desk has no decisions, matches or reports list (their back links go to the console home) and cannot raise a report from a list (needs a `deskFlagSuspicion`). Service level targets are still not set (question 73).
- Review: a desk policy upload read its form (up to 10 MB) before the desk checked that the officer is the client's named officer, so the desk's owner or an assisting officer had the body read before the refusal. `deskSavePolicyVersion` now takes a reader and calls it only after that check. New tests: the form is not read on refusal (`deskConsole.test.ts`); no record of another organisation is reached by id through the desk, and nothing is written on any record (`deskConsole.test.ts`); in `e2e/desk.spec.ts`, another organisation's deal, party and file answer 404 in the client console, a policy upload saves only for the named officer and only in the client in hand, and the 390 and 1440 px sweep now covers the decision, report and match pages.

## Store gaps: officer approval on Postgres, supplier entry order, sign-in and second factor (9 December 2026)

Delivered (see `docs/SUPABASE.md`):

- Accepting an officer approval on the Postgres store has its own test: `src/server/officer-approval.postgres.test.ts` runs sign-up, onboarding, the officer upload, the platform's acceptance, the opened decisions and a stored decision through the real use-cases and system port, on PGlite and on a real Postgres server. A second acceptance is refused and writes nothing; the accepted row cannot be changed or removed, even by the table owner.
- Supplier files and programme records could not be stored on Postgres at all: `risk_assessments` took only deal and party subjects with a uuid and a low, medium or high rating. `supabase/migrations/20261209110000_append_order.sql` adds both kinds, keeps the subject check and counts a supplier file as evidence against its party, and adds `append_seq`. The store breaks a tie of equal times by it, so two supplier entries written in the same transaction come back in the order they were appended (`packages/db/src/append-order.test.ts`, with the later entry holding the smaller id).
- Sign-in in supabase mode: `/sign-in` takes an email and password or emails a link, and `/auth/second-factor` sets up an authenticator app or takes its code. Every role but agent and viewer goes there after signing in. The provider uses supabase-js's documented `mfa` calls only. A fake provider behind the same seam (`src/server/auth/fake-provider.ts`, real TOTP codes, no network) runs only with `IDENTLAYER_FAKE_AUTH_FILE`, no Supabase Auth settings and a database on this computer.
- A signed-in person in supabase mode works on a store bound to them, with their session's assurance level, under row-level security (`src/server/auth/bound-store.ts`). The database's `aal2` check is now a second, independent check. Local mode is unchanged.
- Test harness: `IDENTLAYER_TEST_DATABASE_URL` runs share one template per set of migrations, built under an advisory lock (parallel test files rebuilt it under each other). `scripts/store-e2e-setup.ts` makes the database for `e2e/store.spec.ts` and the new `e2e/second-factor.spec.ts`.
- Not done: no supabase-mode sign-up screen; no reset of a lost second factor; Supabase Auth itself is untested (no project); only some use-cases have run on the bound store; the desk on a bound store is untested.

## Review of the store gaps (9 December 2026)

A second engineer attacked the store work. Each hole below is closed with a test that failed first.

- An owner or admin could accept their own officer's approval by writing the accepted row to the database as themselves (their own token through the Data API, or a store bound to them reached around the app's guard): `authenticated` held insert on `officer_approvals.approved_at`, and the app reads any such row as the platform's acceptance, which opens decisions, reports and filings. New migration `20261209120000_platform_records.sql` takes the column away from signed-in people, by grant and by policy.
- Any member who may write an event could write the platform's own kinds: the owner of a suspended organisation could append `organisation.reinstated` and reinstate it, and an agent could suspend their own organisation. The same migration refuses `officer_approval.approved`, `officer_approval.returned.*` and the three emergency kinds from every signed-in person.
- The party rating guard (`IL003`) still broke a tie of equal times by the random id, so of two assessments written in one transaction it could read the earlier, higher one and let the party show a rating above the last assessment. It now reads by `append_seq`, as the store does.
- Engagement entries of corporate service providers and auditors were refused by the Postgres store, as supplier files had been. They are now a third kind (`engagement:<deal uuid>`, checked against the organisation, evidence against the deal). Programme subjects are limited to `business`, `policy:<topic>` and `course:<id>`, so a programme row cannot pose as a supplier file or an engagement entry.
- The fake sign-in provider's "database on this computer" check read only the address part of `SUPABASE_DB_URL`. The driver also connects to a `host` or `hostaddr` in the query and to every host in a list, so `postgres://...@127.0.0.1/db?host=<remote>` passed. It now reads the string the way the driver does.
- The QR code of a new authenticator app would have been a broken image with real Supabase: supabase-js 2.120 already returns it as a data address, and the screen wrapped it again. The fake provider returned a bare SVG, which hid it. `src/components/account/qr.ts` now shows the data address as it is, encoding the SVG once; the fake provider and the fake Supabase client return the form supabase-js returns.
- Docs corrected: on a bound store events are still appended as the service role (the database computes the chain), not as the person.
- Tests: `packages/db/src/append-order.test.ts` (three new, on PGlite and the server), `src/server/officer-approval.postgres.test.ts` (two new), `src/server/auth/config.test.ts` (one new), `src/components/account/qr.test.ts` (new), `supabase/tests/99_review_store.sql` (new), `e2e/second-factor.spec.ts` (the QR image loads; the enrolment and code steps at 390 and 1440).
- Not done: an officer on a bound store cannot yet save a supplier check, a programme record or an engagement entry in supabase mode (no grant on `subject_ref`); an owner writing straight to the database can take the id the platform's acceptance of an earlier upload will use, so that acceptance fails (the app refuses it, the database does not).

## Visual pass on the M7 to M14 surfaces (9 December 2026)

Checked against brief section 6 at 390 and 1440 px on a production build: the inspection pack, business risk assessment, policies, training, the desk and its client console, API settings, reused identities, the dealer workspace and the provider workspaces. No page scrolled sideways, no shadow outside a floating layer, and focus rings showed from the keyboard. What was off, and fixed:

- Engagement staff saw "With compliance" as an orange "on hold" pill; everywhere else (workspace, dealer) it is the cobalt "in progress" pill. Now the same (`src/components/sectors/engagement.tsx`).
- API settings drew its empty states in four sectors' colours (cobalt, saffron, rose, lagoon) and its summary row in iris, the corporate services colour, on a real estate workspace. All are lagoon now, and the empty states use a new `density="compact"` on `EmptyState` (`packages/ui`), so the "Make a key" and "Add an endpoint" buttons sit with them instead of far below.
- Arbitrary values and off-scale padding replaced with theme steps: `mt-[2px]` in the reuse step and list, `rounded-[2px]` on the dealer's customer link, `p-5` on the provider record cards, the API reference operation cards, the API rows and the risk version change rows.
- Copy: `/coming-next` (title description, lede) and the home page's "now" paragraph said the other sectors' screens are not built. They now say demo workspaces exist for dealers, corporate service providers and auditors and that they are not offered yet. The page's design is unchanged.

Tests: `holdsDesktopLayout` and `firstFocusInContentHasRing` in `e2e/helpers.ts` (rail at 248px, content at most 1280px, a summary row on one line, no stray shadow; a 2px ring on the first focus in the content). New 1440 tests in `e2e/dealer.spec.ts` (nine pages, two personas) and `e2e/csp-auditors.spec.ts` (four personas, list, record and new-engagement pages); the existing 1440 checks in `inspection`, `programme`, `desk`, `api` and `reuse` now call `holdsDesktopLayout`. Screenshots: `e2e/gallery.spec.ts` (project `gallery`) replaced the stale files in `docs/screens/inspection`, `programme`, `api`, `desk`, `dpms`, `csp-auditors` and the console and desk files in `reuse`, at scale 2, each under 500 KB.

- Not done: the buyer link's reuse step screenshots (`docs/screens/reuse/l-token-*`) are from before this pass, because that flow needs the two-server reuse run. API settings were shot empty only (no keys or deliveries). The `SignalLow` icon on a low risk rating reads as a comma at 16px (shared with the console; not changed). `EmptyState` is not shown on `/design`, so its compact density is not either. The rail still scrolls as one piece on short screens (seam in this guide).

## Review of the visual pass (9 December 2026)

A second engineer checked the M7 to M14 visual pass. Each fix below has a test that failed first.

- The coming-next description had grown to 199 characters, over the 180 the site's SEO test allows, so `seo.test.ts` failed. It now reads "Demo workspaces exist for each of them. They are not offered yet." `e2e/site.spec.ts` checks the home page and `/coming-next` no longer say the screens are not built, and that `/coming-next` says demo workspaces exist and are not offered yet.
- Engagement staff rows still drew an orange "on hold" dot beside the cobalt "With compliance" pill, and the officer's rows drew orange for every open engagement beside a cobalt status pill. Both now use the pill's own mapping (`OUTCOME_STATUS` in `src/components/sectors/engagement.tsx`, `subjectStatus` in `src/components/console/parts.tsx`). New test in `e2e/csp-auditors.spec.ts`: on each staff and officer list, every row's dot is the same status as its pill.
- On the training team list, a person whose training is not confirmed by a source had the green "complete" dot beside a "Not confirmed" label. That row now has no status and a neutral dot (`TrainingScreen.tsx`, and the same mapping in `CourseScreen.tsx`). New assertions in `e2e/programme.spec.ts`.
- Screenshots retaken for the changed rows: the provider list and officer list files in `docs/screens/csp-auditors` and the training files in `docs/screens/programme`.
- Checked, no change needed: another organisation's engagement, sale and supplier answer 404 or the closed page from every sector persona and from the desk. Staff still cannot tell an officer's red flag from the list or the record. No page in these surfaces scrolls sideways at 390 or 1440, and none has a shadow outside a floating layer. Every focusable element in the content shows a ring from the keyboard.
- Not done: the course page assertion in `programme.spec.ts` meets no "not confirmed" person in this seed, so it guards only. The dealer's supplier rows show their status as a dot and words with no icon (the shared row card pattern).

## Routing fixes: review (9 December 2026)

- A record address with a broken percent escape answered 500, not 404: `%25` reaches the page as `%`, and the page's `decodeURIComponent` threw (`URIError`). Every record page, record route handler and console screen now reads its id with `recordId` (`src/components/shell/record.ts`), which passes a broken escape on and lets the use-case answer `not_found`. `src/test/boundaries.test.ts` fails on any `decodeURIComponent` under `src/app` or the console screens; `record.test.ts` pins the helper; `e2e/smoke.spec.ts` checks the workspace, developer, dealer, console, desk and admin record pages and three PDF routes answer such an address with the same 404 as an unknown id. A broken escape Next itself cannot decode (`%E0%A4%A`) still gets Next's own 500 on every address, before any app code runs.
- `/status` said only "Needs attention" when the store could not be read. It now names the store in that case too ("Supabase database cannot be read"); `e2e/store.spec.ts` checks the page names the Supabase database in supabase mode.
- Checked, no change needed: another agent's party, another organisation's deal, party, sale, supplier and engagement, a supplier opened as a customer and a customer opened as a supplier all answer the same 404 as an unknown id; record pages show no side scroll at 390 and 1440 px. `sector_pack_ids[1]` now runs against Postgres in `packages/db/src/memberships.test.ts`.

## Integration of the routing, desk, store and visual passes (9 December 2026)

One pass over the four pieces of work above, each with its review, on one production build with every e2e project on its own port and data directory.

- Results: `pnpm check` passes (core 907, ui 55, db 83, compliance 568 tests; with `IDENTLAYER_TEST_DATABASE_URL` on a throwaway Postgres, db 138 and compliance 577). `scripts/db-test.sh` passes (11569 assertions, 8 migrations). The production build passes. Playwright: smoke 56, link 6 (1 opt-in skip), console 16, workspace 10 (1 opt-in skip), files 9, account 11, story 19, inspection 16, desk 10, programme 14 (1 opt-in skip), api 12, site 44, reuse 5 (both servers), csp-auditors 10, dealer 7, store 6 and second-factor 4 (on Postgres), screens 24 (into a scratch folder, removed), gallery 2 empty and 32 filled with programme and inspection (into a scratch folder).
- Conflicts reconciled: the routing entry's "not done" (no skeleton on the console and desk console record pages) is closed by the desk work, and the boundaries test no longer lists them as pending. The SEO length failure the store and desk reviews saw is closed by the visual review's shorter copy. `recordId` catches a broken escape, as the desk review asked. `next-env.d.ts` pointed at a deleted build directory (`.next-r3134`), which would fail `tsc`; it points at `.next` again and `.next/types` is regenerated.
- `e2e/review.spec.ts` read report ids and the outbox from `.data/e2e`, whatever run it was in, so a run on its own data directory checked another run's files. It now reads the run's own directory (`E2E_DATA_NAME`) and fails if it finds no report id. The ids matched here only because the seed is deterministic, so this could not be shown failing on the old code.
- `e2e/gallery.spec.ts` skipped a named section it could not find, so `training-empty-training-courses` and the desk client's hand-off notes were never written. A missing section now fails the run; the empty training page and the desk client page name their sections by heading. New screenshots: `docs/screens/programme/training-empty-courses-*` and `docs/screens/desk/desk-client-hand-off-notes-*`.
- Copy: the `/coming-next` lede now says "auditors and accountants", the sector's name, as the description and the home page do (`e2e/site.spec.ts` updated to match).
- Not done: see the "not done" lines of the entries above; none was closed here except those named.

## Desk reports: decisions, matches and reports lists, and raising a report through the desk (9 December 2026)

Closes the M9 "not done" line: the desk had no decisions, matches or reports list and could not raise a report.

- The console's decisions, matches and reports lists are now shared screens (`DecisionsScreen`, `MatchesScreen`, `ReportsScreen` in `src/components/console/screens`), each taking a `ConsoleScope`. `/console/decisions`, `/console/matches` and `/console/reports` are thin pages over them, unchanged in what they show. The desk has `/desk/console/decisions`, `/desk/console/matches` and `/desk/console/reports` for the client in the session, open to its named officer or approved deputy only, and three new rail items in "Client console". The desk scope lists them, so the back link of a decision, match or report page now goes to the desk's list, not the console home.
- `deskFlagSuspicion` (`deskConsole.ts`): the managed officer who is the client's named officer or approved deputy flags a suspicion and a draft STR or SAR is created in the client's record. It checks the named officer first (an officer who only assists gets `not_permitted`, no client open or a client not assigned `not_found`), then runs `flagSuspicion` itself, so the gates (`requireNamedOfficer`, the officer approval), the officer-only draft and the officer-only `report.draft_created` event are the console's own. Only then is an officer-only `desk.report_raised` line written on the desk's record, with the report id and never the grounds. A refusal writes nothing on either record. "Raise a report" on the shared reports screen posts to `scope.actions.raiseReport` (`raiseReportAction` on the console, `deskRaiseReportAction` on the desk); `ConsoleActions` has the new entry.
- Activity lines and report material: the open question was whether an assisting officer may see the desk's activity lines on `/desk/clients/[orgId]`. They could, and the lines included "Marked a report ready to file" and "Recorded a report filing". The safe default is now enforced in the use-case: lines in `DESK_REPORT_ACTIONS` (report drafted, made ready, filed) reach only the client's named officer or approved deputy, filtered before the limit so there is no gap. The rest of the policy choice is open question 101.
- Tests: `deskConsole.test.ts` (five new: drafting through the desk with both records and no grounds on the desk's; a report about a party; refused to an officer who only assists, no client open, a client not assigned, the desk owner and seven personas, nothing written; no deal or party of another organisation and bad input, nothing written; report lines hidden from an officer who only assists, the rest kept, shown failing with the filter removed). `review.test.ts` (one new: the client's agent and an officer who only assists get nothing about a report raised through the desk; `deskFlagSuspicion` added to the nine-person refusal sweep). `e2e/desk.spec.ts` (one new: the three lists, raising a report from the list, the back link to the desk's list, the desk's activity line, nothing for an officer who only assists and no trace at Demo Realty; the three lists added to the rail, link, closed-console and 390 and 1440 sweeps, and to the outsiders' sweep). `e2e/review.spec.ts` paths include the three lists, a desk report and match page and `/desk/clients/org-demo-estates`.
- Results: compliance vitest 574 passed (57 files), then 578 (58 files) once a parallel change added its own test file; typecheck clean. One full run of the 58 files had one failing test that did not repeat in three more runs, and was not identified. Playwright on one production build (port 3161, own data directories): desk 11, smoke and review 56, console 16, story 19, account 11.
- Review: the client's "last activity" time on `/desk` and `/desk/clients/[orgId]` was read from every event of the client, officer-only ones included, so for an officer who only assists it jumped to the moment a report was drafted, made ready or filed, with no visible line to explain it. It now leaves out officer-only events for anyone not named (`lastActivityAt` in `deskConsole.ts`). New test in `deskConsole.test.ts`, which failed before the fix. Compliance vitest 594 passed (62 files); typecheck clean.
- Not done: open question 101 (what an assisting officer may see of the desk's activity) waits on the owner. The desk's owner and admin can still read the desk's officer-only events through their store, though no page shows them. Raising a report through the desk is from the reports list only; the decision and party pages have no "raise a report" of their own, on the console either.

## Supabase gaps: officer records, acceptance id, officer invitation, sign-up and second factor reset (9 December 2026)

Closes five "not done" lines of `docs/SUPABASE.md`.

- Officers on a bound store: `supabase/migrations/20261209130100_officer_records_and_recovery.sql` grants insert on `risk_assessments.subject_ref` with a policy per kind (supplier file and engagement entries and unrated programme records by an officer here; the business risk sign-off only by the named officer), and update of `parties.risk_rating` to officers only. `20261209130000_buyer_file_rendition_kind.sql` adds the buyer file PDF kind, which `issueBuyerFile` needed on Postgres. The owner may set the sector to real estate brokerage on their own store (onboarding stopped there before). Programme events now name the record's row (a uuid) as their subject.
- The acceptance id: an upload of an officer approval can no longer carry a version 5 id, the kind `approvedRowId` makes, so nobody can take the id of the platform's acceptance.
- Naming a new officer in supabase mode: the accounts gateway now invites the person through Supabase Auth's admin API (service role key), or the fake sign-in provider; their membership and the approval go through the owner's own store. A taken address is refused and nothing is written.
- `/sign-up` in supabase mode: name, work email, password (at least 12 characters), brokerage.
- Second factor reset: a person stopped at the second step asks for a reset; another owner, past their own second factor, approves it on `/app/team`; their authenticator apps are removed and they set up a new one. Nobody approves their own request; signed-in people cannot write the `second_factor.*` events themselves. Rules in `packages/core/src/platform/second-factor-reset.ts`.
- Tests: SQL suite 11,732 assertions in 21 files (`supabase/tests/99_supabase_gaps.sql`, new); `bound-usecases.postgres.test.ts` runs the main use-cases of agents, officers, the deputy, the programme, a dealer and a provider on stores bound to each person; `accounts.postgres.test.ts` (officer invitation and reset), `accounts.test.ts`, `second-factor-reset.test.ts`, two new fake provider tests. Core 913 passed (39 files); compliance 593 passed (62 files, PGlite, the last run, with a parallel change's new files); with the Postgres server 597 passed (59 files) before the last six unit tests were added; db 138 passed (5 files) with the server; production build clean.
- Not done: no end to end run of the sign-up or reset screens; a sole owner who loses their app (open question 102); how long a request waits and whether owners are told (question 103); an invited officer has no password and signs in with a link; the managed desk and several other use-cases have not run on a bound store; dealer, provider and auditor workspaces open only for demo organisations. See `docs/SUPABASE.md`.

## Visual and frame polish (9 December 2026)

- 404 inside a surface keeps the frame. Every surface layout has a `not-found.tsx` that renders `SurfaceNotFound` (`src/components/shell/NotFound.tsx`): the rail stays and the one action is "Go to my home" (`homePathFor`). An unknown record, a record the person may not see and an unknown address read the same, word for word. The surfaces' `[...rest]` catch-alls are now dynamic and call `notFound()` after the page's gate, and `/dealer`, `/dealer/officer` and `/provider` have one, so an unknown address under a surface gets the framed 404 too (before, it fell through to the marketing site's 404). Someone the surface is not for still gets "This area is for", and a signed-out visitor is sent to sign in. Outside every surface the marketing 404 is unchanged and calm, signed in or not. The root `not-found.tsx` (last resort) is calm when signed out and has a quiet signed-in frame with "Go to my home" when signed in.
- Undecodable addresses. `src/proxy.ts` runs only on paths with a `%` and rewrites an address with a broken percent escape (`%E0%A4%A`, a lone `%`) to `/address-not-readable` with status 400: our own calm page ("We cannot read that address"), framed for a signed-in person, naming nothing from the address. Before, Next answered 500 on every such address before any of our code ran. Well formed escapes pass through.
- Ratings show `LevelIcon` (`src/components/shell/LevelIcon.tsx`), three rising bars filled to the level, in place of Lucide's `SignalLow`, `SignalMedium` and `SignalHigh`. Low read as a comma at 16px.
- `/design` shows `EmptyState` at both densities, regular and compact, side by side and labelled.
- The rail (`AppShell` in `packages/ui`) no longer scrolls as one piece: only the nav scrolls, and the brand, search, the person and sign out stay in view. At 1440 by 900 the console rail had cut off Search.
- Business risk assessment "Not started" is the neutral treatment: a canvas summary card (new `neutral` tone on `SummaryCard`) and a dashed circle on mist, not the orange of a hold. A draft not yet signed keeps the hold.
- Dealer supplier rows show their status as an icon and words (`StatusPill`: "Every check recorded", "Checks open", "Needs attention"), not the dot alone.
- `docs/APP_GUIDE.md`: "Routes still to build" rewritten (every route it listed exists; what remains is work behind existing addresses), "Routes that exist" gains the marketing, admin and 404 rows, a new "404 pages" section, and the rail seam is closed.
- Screenshots retaken at 390 and 1440, scale 2, each under 1.5 MB: the buyer's reuse step (`docs/screens/reuse/l-token-*`, all five states at both widths, `l-token-done-390` new; a new opt-in test in `e2e/reuse.spec.ts`, `REUSE_SCREENS`) and API settings filled in (keys, a revoked key, an endpoint, deliveries and calls) in `docs/screens/api`.
- Tests: `src/proxy.test.ts` and `src/components/shell/not-found.test.ts` (new); `e2e/smoke.spec.ts` (framed 404 per persona with the home link, unknown addresses inside and outside surfaces, the 400 page signed out and in, the rail at 1440 by 900, both empty state densities on `/design`; the cross-persona 404 comparison now reads the page's main area, since the rail differs by person); `e2e/programme.spec.ts` (not started is neutral); `e2e/dealer.spec.ts` (every supplier row has an icon and words).
- Results: compliance vitest 594 passed (62 files), ui 55, typecheck clean, contrast 84 of 84. Playwright on one production build (port 3163, own data directories): smoke and review 60, dealer 7, csp-auditors 10, workspace 10 (1 opt-in skip), files 9, console 16, account 11, desk 11, and inspection, programme and api with the filled gallery 44 (1 skip); the reuse screenshots test 1.
- Not done: the reuse spec's other tests and the flag-off server were not run (the screenshot test needs a fresh seed on its own). `/provider/officer` has no catch-all (Next does not allow one beside its `[id]` page), so `/provider/officer/a/b` falls to the staff layout's 404, still framed. The root signed-in 404 is reachable only where no other 404 applies (for example `/dev/outbox` outside local mode), so the e2e run reaches its frame through the 400 page, which shares it.
- Review: two holes found and closed, each with a test that failed first. (1) The root 404 and the 400 page showed a person who had signed in with a password but not yet given their second factor their name and organisation, and led them home rather than to the code; now `notFoundFrameFor` (`src/components/shell/not-found-frame.ts`) names nobody before the second factor and leads to `/auth/second-factor` (`not-found.test.ts`, two new). (2) A broken escape under `/api/v1` got the HTML page; the proxy now answers the API's own JSON error, 400 `invalid_request` with `x-request-id` and `no-store`, echoing nothing from the address (`proxy.test.ts`, one new; `e2e/smoke.spec.ts`). Compliance vitest 599 passed (62 files), typecheck clean; Playwright on one production build (port 3173, own data directories): smoke and review 60, api 12, dealer 7.
- Still not done after the review: a signed-in person at an unknown address outside every surface (`/no-such-page`) gets the static marketing 404 with no "Go to my home" link, because the marketing layout reads no session by design.

## Supabase gaps, adversarial review (9 December 2026)

- Second factor reset across organisations. An authenticator app belongs to the person's account, so a reset approved by an owner of one organisation removed it everywhere. With someone's password, an owner could take them past the second factor at another organisation where they are an officer or owner, or as platform staff, without anyone there agreeing. Now an owner approves only the reset of someone who belongs to no other organisation (`organisationsOfPerson` on the system port, checked in `approveSecondFactorReset`); `/app/team` shows "No owner here can approve this reset." Open question 104.
- Sector chosen once. The sector guard let an owner move an organisation already working under another sector (a dealer, a provider) onto real estate brokerage. Now no signed-in person changes a sector once one is chosen (`20261209130100_officer_records_and_recovery.sql`, section 6; `supabase/tests/99_supabase_gaps.sql` section 6b).
- Asking for a reset twice said "Request sent" though nothing new was recorded. It now says "A request is already waiting for an owner."
- "Ask for a reset" is a secondary button, so "Confirm code" stays the one main action on `/auth/second-factor` (`submitVariant` on `AccountForm`).
- Tests: `e2e/second-factor.spec.ts` now runs the sign-up form (created, then the same email refused) and the reset request (once, then refused, console still closed) at 390 and 1440. `accounts.postgres.test.ts` adds the cross-organisation refusal and that an owner before the second factor sends no invitation. SQL suite 11,735 assertions in 21 files; compliance 599 passed (62 files) on PGlite, 617 with the Postgres server; core 913; db 138 with the server; second-factor end to end 6 passed.
- Still not done: the owner's approval on `/app/team` in a browser (the fixture has no owner); see `docs/SUPABASE.md`.

## Integration of the desk reports, Supabase gaps and polish passes (9 December 2026)

One pass over the three pieces of work above, each with its review, on one production build with every e2e project on its own port and data directory.

- Results: `pnpm check` passes (contrast 84 of 84, regulatory map, typecheck; core 914, ui 55, db 83, compliance 599 tests). With `IDENTLAYER_TEST_DATABASE_URL` on a throwaway Postgres: db 138 and compliance 617, three full runs of compliance with no failure. `scripts/db-test.sh` passes (11,735 assertions, 21 test files, 10 migrations). The production build passes. Playwright: smoke and review 60, link 6 (1 opt-in skip), console 16, workspace 10 (1 opt-in skip), files 9, account 11, story 19, inspection 16, desk 11, programme 14 (1 opt-in skip), api 12, site 44, reuse 5 (both servers, 1 opt-in skip), csp-auditors 10, dealer 7, store 6 and second-factor 6 (on Postgres), screens 24 (into a scratch folder, removed), gallery 2 empty and 32 filled with programme and inspection (into a scratch folder).
- The failure that came and went in two of the reports (one compliance test the desk work could not name, and the engagement test of `bound-usecases.postgres.test.ts`), most likely this: an officer approval and its acceptance can carry the same time (PGlite and Postgres count in milliseconds, and the acceptance is written in the same moment), and the Postgres store breaks a tie by the random id. When the acceptance was listed first, `officerApprovalState` read the upload as the latest row and the officer as waiting, so every use-case behind `requireNamedOfficer` refused. Neither failure was seen again after the fix. On a tie the acceptance (`approvedRowId` of the upload) now goes after its upload (`officerRowsInOrder` in `packages/core/src/platform/account.ts`). New test in `account.test.ts`, both orders.
- `review.test.ts`: the desk reports test had a no-op assertion (`activity.length >= 0`), which the review left. It now checks the officer who only assists gets none of the three report lines on the client page, and that the named officer gets the line for the report they raised.
- `e2e/api.spec.ts` failed once under load with "strict mode violation: resolved to 2 elements", on the keys list and on the calls list. Reproduced with a probe under CPU load: React 19 holds a streamed part of the page in a hidden `<div hidden id="S:n">` and throttles its reveal (up to 300 ms); when the client renders the part first, the hidden holder still holds a second copy for that moment. Nobody sees it, so it is a test timing problem, not a page that renders twice. New `streamed(page)` in `e2e/helpers.ts` waits until no hidden holder is left; the api spec calls it after each `goto` and `reload` of the settings pages, so its strict locators stay strict. Three runs under load passed. `docs/APP_GUIDE.md` (Tests) says when to use it.
- Conflicts reconciled: open questions 101 (desk), 102, 103 and 104 (Supabase) do not clash. "Routes still to build" as rewritten by the polish work keeps the desk row ("raise a report" from the decision and party pages) the desk work left open. The `/app/team` row in "Routes that exist" now names the second factor reset use-cases. `next-env.d.ts` had been committed pointing at a build directory of this pass; it points at `.next` again.
- Not done: see the "not done" and "still not done" lines of the entries above; none was closed here except those named.

## Emergency access for platform admins (9 December 2026)

Brief section 5: platform admins read officer-only content only through a time-limited emergency access flow, with a written reason, written to the audit log. The brief says nothing more, so who approves, how long, who is told, what is read and whether a grant can end early are open questions 106 to 110.

- Core (`packages/core/src/platform/emergency-access.ts`, new): the grant rules (reason of 10 to 500 characters, at most 24 hours, platform owner or admin only, the end exclusive) and `scopeStoreToEmergencyAccess`, a store over one organisation that checks the live grant and the reader's platform role on every read, refuses every write and writes every read to that organisation's access log (`emergencyAccessId`, `subjectType`, `subjectId`). The store gains an append-only `emergencyAccess` collection; the local store copies the database rules (start stamped by the store, the officer-only `emergency_access.granted` event with the same payload hash) and refuses an access log row under an ended grant or someone else's grant. `scopeStoreToCaller` now closes reports, filings and events of an organisation the caller cannot read, so a grant opens nothing outside the logging store. `maskOfficerMaterial` hides the grants and their reads from everyone outside compliance.
- Database (`supabase/migrations/20261209140000_emergency_access_reads.sql`, new): a trigger on `access_log` checks every emergency read for every role; no signed-in person writes an `emergency_access.*` event; emergency reads in the access log are seen only by the officer, deputy, owner, an assigned managed officer and the reader. The Postgres store reads reports, filings and officer-only events for a grant holder while the grant is live, and turns refusals into `EmergencyAccessRefusedError`. See `docs/SUPABASE.md`.
- App: `/admin/emergency` gains "Emergency access" (organisation, 1, 4, 8 or 24 hours, written reason) and the list of grants; `/admin/emergency/[id]` (new) shows the holder's own live grant read only: the organisation, its reports without their content or grounds, its events and counts. `/console/audit` gains an "Emergency access" section for the named officer, deputy and owner: each grant, its reason, its time limit and every read. Use-cases in `src/server/usecases/emergencyAccess.ts`; `ctx.emergencyReader` in `ctx-factory.ts`; `grantEmergencyAccess` and `emergencyGrants` on the system port. The inspection pack lists file reads only, as before.
- Tests first: core `emergency-access.test.ts` 21 (refusals, expiry, logging, tipping off); db `emergency-access.test.ts` 9 on PGlite (four fail without the migration); compliance `emergencyAccess.test.ts` 10 and one new sweep in `review.test.ts`; `e2e/emergency.spec.ts` 11 (new `emergency` project), and `/admin/emergency/not-a-grant` added to the review sweep.
- Results: core 935 (40 files), db 92 (PGlite), compliance 620 (64 files), typecheck clean in core, db and compliance; `scripts/db-test.sh` 11,743 assertions in 21 files with 11 migrations. Playwright on one production build (port 3201, own data directories): emergency 11, smoke and review 60.
- Not done: no approval by a second person (107), no message to the customer when a grant opens (108), no early end (110); no file in `supabase/tests` for the new migration (the db tests cover it); the app's emergency path in supabase mode has not run end to end against a hosted project; no screenshots.

### Review of emergency access (9 December 2026)

An adversarial pass over the entry above, each hole proven by a test that failed first.

- A reason made only of characters nobody can see (12 zero-width spaces, or a word followed by ten of them) was accepted as a "written reason" in local mode, and in supabase mode the database refused it with a bare "not permitted". Core now counts a reason as the database does (`emergencyVisibleLength`, matching `app.visible_length`), in `emergencyRequestProblems` and in the local store's grant check, so the request answers `invalid_input` and nothing is written.
- The holder of a grant read the customer's whole access log through the emergency reader, colleagues' emergency reads included, in local mode, though the database's `access_log_select` keeps those from them. The reader now leaves out emergency reads made by anyone else (`get` and `list`).
- An officer or owner could append an event about a grant (`subjectType: 'emergency_access'`) under any kind not starting with `emergency_access.`, in local mode; the database already refused it. `guardAccountRecords` now refuses it too.
- `/admin/emergency/[id]` listed the organisation's whole event chain: 135 events and a page 12,900 pixels tall at 390 for the demo brokerage, without bound for a real one. It now shows the newest 50 (`EMERGENCY_RECORD_EVENTS`, our own setting) with "The newest 50 of 135 events." The whole chain is still read once, and logged once, as before.
- Tests: compliance `emergencyAccess.review.test.ts` (10: invisible reasons, every collection of the platform admin's ordinary store empty, a grant closes when the holder leaves the platform team, colleagues' reads, the customer's own admin, the desk's named officer, forged events about a grant, another platform organisation, no write path in the reader, the 50 newest events); core `emergency-access.test.ts` 3 more; `e2e/emergency.spec.ts` checks the 50 events and the three screens at 390 and 1440 (no sideways scroll, status icon beside its label).
- Results: core 938 (40 files), db 92 (PGlite), compliance 639 (66 files, with a parallel change's files), typecheck clean in core and compliance; production build clean; Playwright on port 3211: emergency 13, smoke and review 60.
- Still not done: a platform admin with a live grant can read the organisation through the Data API (PostgREST) without an access log row, because the database cannot log a select; setup step 4 in `docs/SUPABASE.md` (turn the Data API off) closes it. The rest of the entry above's "not done" stands.

## Record-level gaps: raise a report from the record, read an uploaded document, frames and tones (9 December 2026)

- "Raise a report" on the decision and party pages, on the console and the desk's client console. `RaiseReportSection` (`src/components/console/RaiseReport.tsx`) sits on the shared `DecisionScreen` and `PartyScreen`; the subject is the page's own deal or party, bound into the new `raiseReportAbout` entry of `ConsoleActions` (`raiseReportAboutAction` on the console, `deskRaiseReportAboutAction` on the desk), so the form asks only for the report and the grounds. Both call the existing `flagSuspicion` and `deskFlagSuspicion`, so the gates (`requireNamedOfficer`, the officer approval, the desk's named officer) and the officer-only draft and events are the same as from the reports list. The section shows only to someone who may decide (new `reportTypesForOfficer`, which `reportSubjects` now shares its type list with). Closes the "not done" line of the desk reports entry and the row of "Routes still to build".
- Reading an uploaded document. `partyDocumentForOfficer` (console) and `deskPartyDocument` (desk, written to the desk's record as `desk.document_read`): compliance only (`requireOfficerView`; on the desk the client's named officer or approved deputy), only a document this party's own source of funds names at this organisation's and this party's path, bytes checked against the hash in the stored name (`blocked` when changed). Each read is written first as an officer-only `document.read` event on the party, append-only and hash chained. Agents, viewers, link holders, developers, other organisations and made-up hashes all get the same `not_found`, and nothing is written. Served by `/console/parties/[id]/documents/[sha256]` and `/desk/console/parties/[id]/documents/[sha256]` as a download (`attachment`, `nosniff`, `sandbox`, `no-store`), an empty 404 for everyone else. The party page lists "Open document 1, 2, ..." under each source of funds or wealth. Not in the access log: that table holds reads of issued files only (open question 105).
- API settings: the "Active keys" summary card was cobalt beside two lagoon cards; it is lagoon, the real estate colour, as the visual pass intended for the whole page.
- A signed-in person at an unknown address outside every surface now gets "Go to my home" on the calm marketing 404. The catch-all `(marketing)/[...missing]` has its own `not-found.tsx` that reads the session; `(marketing)/not-found.tsx` and the marketing layout still read nothing. (The marketing pages already render on demand in this build, with or without this file: checked by building without it.)
- `/provider/officer/a/b` fell to the staff layout's 404. A catch-all beneath the record page, `provider/officer/[id]/[...rest]`, gated as the console, gives deeper addresses the officer frame's 404; staff get its "This area is for" page. `boundaries.test.ts` no longer counts a catch-all beneath a record page as a record page.
- Every e2e spec now calls `streamed(page)` after each `goto` and `reload` (about 250 places in 19 specs), not only `api.spec.ts`.
- Tests: new `src/server/usecases/records.test.ts` (8: the report types and who may raise; drafting about the deal and the party on the console and through the desk with the same refusals and nothing written; the party page lists documents by hash; officer, deputy and owner read the bytes and each read is one officer-only event; nine outsiders, a link holder, both directions across organisations, another party, unknown and malformed hashes refused with nothing written; a changed file refused; no agent or viewer sees the read; the desk read on both records and refused to an assisting officer). `review.test.ts`: `deskPartyDocument` added to the desk refusal sweep. `not-found.test.ts`: the officer catch-all and the static marketing 404. `e2e/console.spec.ts` (new: raise from the decision and party pages, open a document as a download named by its hash with one `document.read` per read, empty 404 for four outsiders, the owner reads and has no form), `e2e/desk.spec.ts` (new: raise from the client's decision and party pages, the desk's activity line, a Demo Realty document through the desk is a 404, no form for an assisting officer, no trace at Demo Realty), `e2e/api.spec.ts` (the summary row is lagoon), `e2e/smoke.spec.ts` (the marketing 404 with and without a session at one and three segments, `/about` holds no home link; `/provider/officer/a/b` and a deeper address framed for two officers, staff turned away), `e2e/review.spec.ts` (both document routes send nothing to the eight personas outside compliance).
- Results: compliance vitest 620 passed (64 files, with a parallel change's new file); typecheck clean once the parallel change settled; production build clean. Playwright on one production build (port 3202, own data directories): smoke and review 60, console 17, desk 12, api 12, link 6 (1 opt-in skip), workspace 10 (1 opt-in skip), files 9, account 11, story 19, inspection 16, programme 14 (1 opt-in skip), site 44, csp-auditors 10, dealer 7.
- Not done: reuse (two servers), store and second-factor (Postgres), screens and gallery were not run, though their `streamed` calls were added. The desk's positive document read is covered by vitest only: no Demo Estates party has an uploaded document in the seed, and the seed was left unchanged. Logging the read in the access log waits on open question 105. Neither document route has run on the Supabase store or storage (`createSupabaseStorage` is still a seam).

### Review of the record-level gaps (9 December 2026)

An adversarial pass over the entry above, each hole proven by a test that failed first.

- A HEAD request to either document route wrote a `document.read` event to the party's record although no bytes were sent: Next answers a HEAD with the route's GET when no HEAD is exported. Seen on a production build (one GET and one HEAD as the officer, two read events). Both routes now export a HEAD that answers 405 (`allow: GET`) before any session or record is read. Tests: `records.review.test.ts` (both routes), `e2e/console.spec.ts` (405 and no new event).
- `streamed(page)` was missing after five navigations, among them `signInAs` in `e2e/helpers.ts`, which every spec uses and which reads the home page's heading with a strict locator. Also `api.spec.ts` (the reports list and the width check) and `gallery.spec.ts` (opening a desk client's page and every screenshot). New `src/test/e2e-streamed.test.ts` fails on a `goto` or `reload` not followed by `streamed`, except a line that only reads the status.
- Attacked and held (new tests in `src/server/usecases/records.review.test.ts`): a system actor reads no document; a platform admin with a live emergency grant reads no document through the officer read and nothing is written; the desk read and the desk report stop the moment the managed officer is no longer named, with nothing written on either record; the desk owner gets nothing through the desk; the agent's party view is the same before and after compliance reads a document. Over HTTP on the build, the document route gave bytes only to the officer, and an empty 404 to the agent, viewer, developer, platform admin and managed officer; the desk route gave 404 to all of them without a client open.
- Design: the party page (documents and "Raise a report"), the decision page, the officer frame's deep 404 and the signed-in marketing 404 checked at 390 and 1440: no sideways scroll, one main action each.
- Results: compliance vitest 647 passed (68 files, with a parallel change's files); typecheck clean; production build clean. Playwright on one production build (port 3212, own data directories): smoke and review 60, console 17, desk 12, api 12.
- Still not done: as in the entry above. Also: a cross-site top-level link to a document address, followed by a signed-in officer, downloads the document and logs the read (the persona cookie is sent on top-level navigation). The hash in the address is not guessable, so this needs a leaked address; refusing `sec-fetch-site: cross-site` is a choice left open.

## Supabase mode: the rest of the use-cases on a bound store (9 December 2026)

Closes most of the "not done" lines of `docs/SUPABASE.md` about the bound store and the accounts gateway. See its new section "The rest of the use-cases on a bound store".

- New `apps/compliance/src/server/auth/bound-coverage.postgres.test.ts` runs the managed desk, the developer workspace, the platform admin screens (with emergency access), the team page and invitations, settings and billing, the inspection pack, onboarding and the sample deal, and screening, each on a store bound to the person, with the people who must be refused, on PGlite and on a Postgres server. What failed and was fixed:
  - Screening results could not be saved by anyone signed in (`screenings` is the server's). `runScreening` and `rescreenParties` now write through `ctx.system.recordScreening`, which returns nothing and is refused while the platform team holds the organisation. No grant was added.
  - A match call sent `match_decisions.decided_at`, which the database stamps and nobody signed in may write. The Postgres store leaves database-stamped columns out for a person (`STAMPED_BY_DATABASE`).
  - The inspection pack's ZIP kind did not exist on Postgres. `supabase/migrations/20261209150000_inspection_pack_zip_kind.sql` and `20261209150100_bound_store_coverage.sql`: the ZIP is about its pack, read only by those who read reports, and a new trigger keeps a buyer file's PDF and a pack's ZIP pointed at a file of their own kind and organisation (`IL004`, every role).
  - Choosing a plan failed on the owner's store. The plan is now recorded through `ctx.system.recordPlanChoice`; no signed-in person can set it through the Data API.
  - The platform admin's approvals list showed no officer name in supabase mode; it reads the name through the accounts gateway now.
- Accounts gateway: `findByEmail` and `list` read Supabase Auth's `auth.users` through the database as the service role (`createAuthPeople`, `packages/db/src/people.ts`), so a taken address is refused before an invitation goes out. New `remove`: when the officer's membership cannot be written after the invitation went out, `submitOfficerApproval` takes the invitation back (`auth.admin.deleteUser`, or the fake provider's people). Password setting for an invited officer is documented as a seam (supabase-js `auth.updateUser`), open question 112. Whether a hosted project lets `service_role` read `auth.users` is open question 111.
- `organisationsOfPerson` is one query over `memberships` in supabase mode (`organisationIdsOfPerson`), passed to the system port by `getSupabaseSystemOptions()`.
- End to end (`e2e/second-factor.spec.ts`): the fixture has an owner with an authenticator app already set up and keeps names and emails in `auth.users`; new runs of the aal1 framed 404 and 400 pages (no name, no organisation, one link to `/auth/second-factor`) and of the owner approving the officer's reset on `/app/team`, after which the officer's old app is refused and a new one is set up. The test shim's `auth.users` gains `raw_user_meta_data`.
- Tests: `pnpm check` passes (contrast, regulatory map, typecheck; ui 55, core 938, db 92, compliance 646 in 68 files on PGlite). With `IDENTLAYER_TEST_DATABASE_URL` on a throwaway Postgres 16: db 156, compliance 673. `scripts/db-test.sh` 11,790 assertions in 22 files with 13 migrations (`supabase/tests/99_wider_bound_store.sql`, new). Playwright on one production build (port 3203, own data directories): second-factor 8 and store 6 on Postgres, smoke and review 60 in local mode.
- Not done: names on `/app/team` in supabase mode (members show unnamed); the dealer, provider and auditor use-cases beyond the main paths, the API and reusable identity on a bound store; sign-up still does not take back a person whose organisation could not be created; Supabase Auth itself, the invitation email and `auth.users` grants on a hosted project are untested.

### Review of the bound store coverage (9 December 2026)

An adversarial pass over "Supabase mode: the rest of the use-cases on a bound store", each hole proven by a test that failed first.

- A withdrawn share still opened the buyer file in the database. A withdrawal is a `file.share_withdrawn` event about the share, but `app.file_shared_with_me` and `app.file_shared_with_org` only asked whether a share row existed: the developer read the file, its PDF and the share through their own store (and so the Data API) after the withdrawal, and could log a read of it. The entry above said "nothing once the share is withdrawn"; that held for the screens only. New `supabase/migrations/20261209150200_withdrawn_shares.sql`: a share counts only while no withdrawal names it (`app.share_withdrawn`, closed to signed-in people), and the receiving organisation sees a share only while it stands. Core's `scopeStoreToCaller` had the same gap in local mode (`sharedWithCaller`) and reads the withdrawal now. Tests: `supabase/tests/99_withdrawn_shares.sql` (new), the developer test of `bound-coverage.postgres.test.ts`, core `review.test.ts`.
- Naming a new officer invited them before storing the approval document. When storing failed, the invited person stayed an officer with no approval and the owner was stuck: the email was taken and no approval named them as current officer. `submitOfficerApproval` now makes the refusals that need nothing written first, stores the document, then invites. New `src/server/usecases/officer-invite.review.test.ts`.
- `/app/team` showed an upload and the platform's acceptance of it as two officers, one "Approval not recorded yet" (on the Postgres fixture at 390 and 1440, and in local mode after any real onboarding). New `currentOfficerApprovals` in core (`account.ts`, tested): one card per kind, the latest row decides, as the officer gates read it.
- `/app/team` named demo personas only, so in supabase mode every member read "Name not on file", though part 2 of the task asked for names on admin screens. `teamForOrg` now asks the accounts gateway for anyone who is not a persona (only people of the caller's own organisation). `e2e/second-factor.spec.ts` checks one officer card and every member named, at 390 and 1440 (it failed on the build before the change: two cards).
- A second factor reset opened when the lookup of the person's organisations answered nothing (`organisationIdsOfPerson` answers `[]` for an id that is not a UUID): `belongsOnlyHere` read an empty list as "belongs only here". It now also requires this organisation in the list, so a lookup that saw nothing refuses. New test in `src/server/auth/accounts.postgres.test.ts`.
- Attacked and held: screening rows written through the system port only after `partyFor`, and refused while the organisation is held; an agent's screening answer is the same whatever it finds; the plan cannot be set by the owner through the database; a pack's ZIP is read only by those who read reports and cannot pose as a buyer file's PDF; `findByEmail` ignores case and spaces; the reset list on `/app/team` is the owner's only, after their second factor; the aal1 framed 404 and 400 name nobody.
- Results: `pnpm check` passes: ui 55, core 940 (40 files), db 92 on PGlite, compliance 650 (69 files), typecheck clean. With `IDENTLAYER_TEST_DATABASE_URL` on a throwaway Postgres (port 54513): db 156, compliance 677. `scripts/db-test.sh` 11,814 assertions in 23 files with 14 migrations. Production build clean. Playwright on one build (port 3213, own data directories): second-factor 8 and store 6 on Postgres, smoke and review 60, workspace 10 (1 opt-in skip).
- Still not done: if the officer's membership is written and the approval row after it fails, the invited person stays an officer with no approval (taking back a membership needs a delete the owner's store does not hold). The rest of the entry above's "not done" stands, except names on `/app/team`.

## Integration of the emergency access, record-level gaps and bound store passes (10 December 2026)

One pass over the three pieces of work above, each with its review, on one production build with every e2e project on its own port and data directory.

- Results: `pnpm check` passes (contrast 84 of 84, regulatory map, typecheck; ui 55, core 940, db 92, compliance 650 tests on PGlite). With `IDENTLAYER_TEST_DATABASE_URL` on a throwaway Postgres: db 156 and compliance 677. `scripts/db-test.sh` passes (11,814 assertions, 23 test files, 14 migrations). The production build passes. Playwright: smoke and review 60, link 6 (1 opt-in skip), console 17, workspace 10 (1 opt-in skip), files 9, account 11, story 19, inspection 16, desk 12, programme 14 (1 opt-in skip), api 12, site 44, reuse 5 (both servers, 1 opt-in skip), csp-auditors 10, dealer 7, emergency 13, store 6 and second-factor 8 (on Postgres), screens 24 (into a scratch folder, removed), gallery 2 empty and 32 filled with programme and inspection (1 opt-in skip, into a scratch folder).
- One failure, from the calendar: the inspection pack test of `bound-coverage.postgres.test.ts` exported the period 1 to 9 December at the test clock (9 December) and expected the new deal in it. The database stamps `created_at` with its own clock, so from 10 December the deal fell outside the period and the pack held no deal. The assertion is unchanged; the export now runs at the database's time (`asAt(C.officer, new Date())`) with the period ending on that day. `docs/APP_GUIDE.md` (Tests) says how to build a window on the Postgres store.
- Conflicts reconciled: open questions 105 (records), 106 to 110 (emergency access) and 111 and 112 (bound store) do not clash. The three passes all changed `packages/core/src/platform/scoped-store.ts`, `e2e/review.spec.ts` and `docs/APP_GUIDE.md`; each change is kept and every suite above passes on the merged files. The review of the record-level gaps sat under the bound store entry; it now follows its own entry. The builder's report on emergency access said one live grant per person; the code, the guide and this log say one live grant per person and organisation, which is what holds. `next-env.d.ts` points at `.next` again.
- Stale build directories (`.next-account-*`, `.next-console-*`, `.next-files-*`, `.next-link-*`, `.next-workspace-*`, `.next-re`, `.next-site`) and data directories of earlier passes under `apps/compliance/.data` were deleted after checking no server used them. `.next-site-3303` and `.next-p3304` are left, as they belong to the servers on ports 3303 and 3304.
- Not done: see the "not done" and "still not done" lines of the entries above; none was closed here.

## Integrity: writes of several rows (10 December 2026)

Four places where a write of several rows, or two requests at the same moment, could leave a state no rule allows. Each fix has a test that failed first.

- One live emergency access grant per person per organisation. `requestEmergencyAccess` read the grants and then wrote the new one, so two requests at the same moment were both granted (two grants, two `emergency_access.granted` events). The database now refuses it with an exclusion constraint (`20261210100000_one_live_emergency_grant.sql`, `emergency_access_one_live_grant`, needs `btree_gist`, open question 113): under any isolation level and for every role, the second of two concurrent inserts waits and fails with `23P01`. The local store checks and writes with no await between them. Core has a new `EmergencyAccessHeldError`; the system port answers `held` and the use-case `conflict`.
- Database tests for the emergency access migration. `supabase/tests/99_emergency_access_reads.sql` (new, 58 assertions) covers `20261209140000_emergency_access_reads.sql`: who may log a read under a grant and when (the holder past the second factor, the service role for the holder, nobody after the end, not in a colleague's name, not of another organisation, not from outside the platform); that nobody signed in writes an `emergency_access.*` event or any event about a grant; who sees the reads (officer, deputy, owner, the named managed officer and the reader; not the admin, agents, viewers, another brokerage, another managed officer or another platform admin holding their own grant); and the new constraint. `scripts/db-test.sh` adds a concurrent case: eight sessions ask at once and one grant is written; a session asking beside an uncommitted grant waits and is refused.
- The inspection pack holds the reads made under emergency access. `record/access-log.json` lists every read by time, each row's `kind` saying `file_read` or `emergency_read`; an emergency read names what was read by kind and id only (a report list, one report, the event chain) with its grant (holder, reason, start, end), never a report's type, state, grounds or payload. A pack of selected deals keeps reads of whole lists and drops reads of rows outside the selection. The index counts them (`accessLog` now counts both, `emergencyReads` the second kind). Only the named officer or deputy (and the desk's named officer) open a pack, as before.
- Undo of failed steps. `atomically(client, fn)` in `packages/db/src/sql.ts` (new) makes every statement of every store on one client during `fn` join one transaction, each step in a savepoint (postgres.js's own on a server, since it fails a whole transaction on any failed query); the app reaches it as `ctx.system.atomically`. Naming a new officer now writes the membership, the approval and both events in one transaction; before, a failed approval left the person an officer with no approval and their invitation in place. Supabase sign-up writes the organisation and the owner in one transaction and takes the new person back out of Supabase Auth when it fails; before, the person stayed with no organisation. Local sign-up takes the account back too. Taking a person back out (`_undo.ts`) is tried three times, never touches a person who belongs to any organisation, and what still fails is recorded for an operator as an `operator.remove_account` or `operator.remove_membership` event on the platform organisation's chain and logged (`recordOperatorTask`, `operatorTasks`); before, one failed try was dropped silently. Open questions 114 and 115.
- Tests: core `emergency-access.test.ts` 4 new (3 failed first); db `emergency-access.test.ts` 3 new (failed first), `atomically.test.ts` 5 new (failed first); compliance `src/server/usecases/integrity.test.ts` 9 new (7 failed first; the emergency case is covered first-failing by the core test), `src/server/integrity.postgres.test.ts` 2 new (the officer case fails without the transaction), `sign-up.test.ts` 4 new and 2 changed, `sign-up.postgres.test.ts` 1 new; `e2e/emergency.spec.ts` 1 new (the officer's pack holds the reads, and agent, viewer and platform admin cannot download it).
- Results: core 944 (40 files), db 100 on PGlite and 172 with the Postgres server, compliance 673 (73 files) on PGlite and 710 with the Postgres server, typecheck clean in core, db and compliance. `scripts/db-test.sh` passes (11,892 assertions, 25 test files, 17 migrations, with a parallel pass's files). Production build clean. Playwright on port 3241: emergency 14, inspection 16.
- Not done: no admin screen for the operator queue and nobody is told of a new entry (114); no later retry by a scheduled job (115, 74); local mode has no transactions, so a crash between steps there is not undone (the undo after a caught failure is). A failed local sign-up leaves its organisation behind with no members (the person is taken back; the store cannot remove an organisation). The hosted project has not run the new migration (113).

## Integrity pass, review (10 December 2026)

An adversarial review of "Integrity: writes of several rows". What was attacked: two grants at once (core, PGlite, server and `scripts/db-test.sh`), the role and claims of each statement inside `atomically` (every store call sets its own; none nests another), who opens a pack holding emergency reads (now also the owner, the desk's officer and the officers of three other organisations: refused; the deputy: allowed), the masked store's filter on emergency reads, the undo of a failed officer approval and sign-up. Two writes of several rows were still made step by step; each fix has a test that failed first, on PGlite and on the Postgres server.

- `requestEmergencyAccess`: the grant (with the organisation's own event) and the platform's `platform.emergency_access.granted` event were two writes. When the second failed, a live grant stood that the platform's chain did not show, and asking again answered `conflict`. Both now run in `ctx.system.atomically`.
- `exportInspectionPack`: the pack, its ZIP, the access log row and the `inspection.exported` event were four writes. A failure left a pack with no ZIP, or a pack with no record of who exported it. They now run in `ctx.system.atomically`; the stored bytes are put first and are addressed by their hash.
- Tests: `src/server/integrity.postgres.test.ts` 2 new (each failed first on PGlite and on the server); `src/server/usecases/integrity.test.ts` one case widened.
- Results: compliance 675 on PGlite and 714 with the Postgres server (73 files), core 944, db 172 with the server, typecheck clean, `scripts/db-test.sh` 11,903 assertions. Production build clean. Playwright on port 3251: emergency 14 (including 390 and 1440), inspection 16.
- Not done: in local mode neither write can be taken back (no transactions; a grant is append-only). The desk's record line after a desk action (`throughDesk`) is still a separate write from the client's. Two `submitOfficerApproval` calls at the same moment for two new people can both pass the "already waiting" check: nothing in the database keeps one waiting approval per organisation.

## Supabase mode: dealers, providers, auditors, the API and reusable identity on the Postgres store (10 December 2026)

Closes the "not done" line of the bound store entries about the dealer, provider and auditor use-cases beyond the main paths, the API and reusable identity. See the new section of `docs/SUPABASE.md`, "Dealers, providers and auditors, the API and reusable identity".

- New `apps/compliance/src/server/auth/bound-sectors.postgres.test.ts` (a dealer's sales, payments in parts, the dealer report to its filing, risk, supplier files and custody documents, decisions; an engagement at a corporate service provider and at an audit firm with checks, a report and a decline) and `bound-api-reuse.postgres.test.ts` (API keys and webhook endpoints by the owner and an admin; deals, parties, links and payments through `handleApiRequest` on the service role store; signed webhooks alike for a deal with a report draft and its twin; reusable identity shared through the link, read by the receiving officer, withdrawn). Shared set-up in `bound-fixture.ts`. Each with the people who must be refused. What failed and was fixed:
  - Every dealer report draft: `report_type` had no `DPMSR`. `supabase/migrations/20261210140000_dealer_report_types.sql` adds `DPMSR` and `RFIT` (the core types the enum lacked), and the status check now also refuses `dpmsr`, `rfi` and `rfit`.
  - Sales staff read every sale as with compliance: `saleStatus` read decision rows, closed to them under row-level security. It reads the sale's own status now. No grant added.
  - Engagement staff could not run checks: `verifications` and a party's provider reference are closed to signed-in people. `startVerification` and `applyVerificationResult` now write through the system port (`recordVerificationStart`, `recordVerificationResult`), after `partyFor`, refused while the organisation is held. No grant added.
  - Every deal the API started: its agent `system:api` is not a member. `supabase/migrations/20261210140100_api_client_deals.sql`: such a deal has no agent row and `api_client` set, exactly one of the two (a check); nobody signed in may set it; no agent reads it. `API_CLIENT_USER_ID` moved to core; the Postgres store maps it.
  - An owner before the second factor could make an API key or endpoint below the app's gate. `requireApiAdmin` also reads the organisation through the person's store (now async, with `mayManageApi`).
- SQL tests: `supabase/tests/99_dealer_report_types.sql`, `99_api_client_deals.sql`.
- The desk demo seed (`IDENTLAYER_SEED_DESK_DEMO=1`) gives the Demo Estates buyer a link, a passed check and an uploaded statement. `e2e/desk.spec.ts` (new test): the named managed officer opens it from the client's party page, a download named by its hash whose bytes match it, each read written to the client's record (`document.read`) and the desk's (`desk.document_read`); a HEAD is 405; with no client open, on the console route, and for five other personas, an empty 404 with nothing written. `deskConsole.test.ts` checks the seed.
- Results: typecheck clean (compliance, core, db). core 944, db 100 on PGlite and 172 with `IDENTLAYER_TEST_DATABASE_URL`, compliance 673 on PGlite and 710 with it (73 files). `scripts/db-test.sh` 11,903 assertions, 26 test files, 17 migrations. Production build clean. Playwright on one build (port 3242, own data directories): desk 13, dealer 7, api 12, csp-auditors 10.
- Not done: the API's own records in supabase mode (open question 75: every API call still answers 503 there), the reuse provider (open questions 80 and 81), Supabase storage, and the seed on Postgres. The store and second-factor e2e projects were not run on this pass.

## Review of the dealers, providers, auditors, API and reusable identity pass (10 December 2026)

An adversarial pass over "Supabase mode: dealers, providers, auditors, the API and reusable identity on the Postgres store". Each hole was proven by a test that failed first.

- A viewer could store an identity check result. The pass moved the writes of check rows to the system port, which does not run the scoped store's role checks. `applyVerificationResult` had no role check of its own, so a viewer reaching it stored a passed result. Their event was then refused, so the check stood with no record of it. It now refuses a signed-in person who may not write (`requireWriter`) before anything is fetched or written. No action reaches it as a viewer today: the link, the engagement's "Run checks" and the webhook call it.
- A check row with no event. `startVerification` and `applyVerificationResult` wrote the row (and the party's provider reference) and then the event, as two writes. When the event failed, a check stood that the party's record did not show. Each now writes both in `ctx.system.atomically`. The provider call stays outside the transaction.
- Attacked and held:
  - Nobody signed in can make a deal of the API client through the Data API: not an agent, officer or viewer. Nobody can turn their own deal into one or hand one to a person, no agent reads one, and another organisation reads none.
  - The desk read of the Demo Estates buyer's upload leaves the Demo Estates agent's party view and events unchanged.
  - The upload is refused, by both routes, to the Demo Estates agent, to six Demo Realty and outside personas, and to the managed officer with Demo Realty open. Nothing is written.
  - The API admin checks are awaited at every call.
- Tests (new):
  - `src/server/usecases/verification.review.test.ts`, 3 tests (1 failed first);
  - `src/server/usecases/deskDocument.review.test.ts`, 2 tests;
  - `src/server/auth/bound-coverage-review.postgres.test.ts`, 3 tests (2 failed first on PGlite). `bound-fixture.ts` takes `atomically`.
- Design: the desk party page with the uploaded document, at 390 and 1440. One main action, no sideways scroll.
- Results:
  - compliance: 683 on PGlite (76 files), 725 with the Postgres server;
  - db: 172 with the server;
  - typecheck clean;
  - `scripts/db-test.sh`: 11,903 assertions;
  - production build clean;
  - Playwright desk 13 on port 3252.
- Not done:
  - Many other use-cases still update a row and then emit its event as two writes. This pass fixed only the two it moved to the system port.
  - The Demo Estates buyer in the desk seed never submits their link, so it has not been screened.
  - The rest of the "not done" list in the entry above still stands.

## Integration of the integrity, coverage and screens passes (10 December 2026)

One pass over the three pieces of work above (and the screens pass, which had no entry of its own), each with its review, on one production build with every e2e project on its own port and data directory.

- Screens pass, in short: the emergency grant page's subtitle no longer runs off at 1440; the emergency access section of `/console/audit` keeps its time window on one line and groups each grant card (who, status and when; reason; reads) with 16 px padding, as brief 6.6 asks of row cards; "Raise a report" says "only compliance can see that a report exists"; `OfficerForm` drops the gap above its button only when there are no fields, no sentence and no error; "Sign out" on `/auth/second-factor` lines up with its column. New 1440 checks in `console`, `emergency`, `desk`, `account` and `second-factor`. `GALLERY=recent` and `SECOND_FACTOR_SHOTS` write the newer surfaces to `docs/screens/{account,console,desk,not-found}` at scale 2, each under 1.5 MB.
- Results: `pnpm check` passes (contrast 84 of 84, regulatory map 2,214 of 2,214, typecheck; ui 55, core 944, db 100, compliance 683 in 76 files on PGlite). With `IDENTLAYER_TEST_DATABASE_URL` on a throwaway Postgres 16 (port 54561): db 172, compliance 725. `scripts/db-test.sh` passes (11,903 assertions, 26 test files, 17 migrations). The production build passes. Playwright, one project per port from 3261 to 3279: smoke and review 60, link 6 (1 opt-in skip), console 17, workspace 10 (1 opt-in skip), files 9, account 12, story 19, inspection 16, desk 13, programme 14 (1 opt-in skip), api 12, site 44, reuse 5 (both servers, 1 opt-in skip), csp-auditors 10, dealer 7, emergency 14, store 6 and second-factor 8 (on Postgres), screens 24, gallery empty 2, filled 32 with programme and inspection (1 opt-in skip) and recent 2 (screens and gallery into scratch folders, removed).
- No test failed, so no code changed in this pass.
- Conflicts reconciled: the coverage review's entry sat under the integrity review as a subheading; it now follows the coverage entry, and the integrity review follows the integrity entry. Open questions 113 to 115 (integrity) stand; coverage added none. `docs/SUPABASE.md` "Not done" still said a failed officer approval left an officer with no approval and a failed sign-up left a person with no organisation; both are now one transaction with the undo of `_undo.ts`, and the lines say so. `docs/APP_GUIDE.md` now says a check row and its event are one write, and that `applyVerificationResult` checks the writer itself.
- New open question 119: whether the list of reads under an emergency grant on `/console/audit` may be shortened (each page the admin opens adds about six lines). Until answered, every read is listed.
- New `docs/STATUS.md`: every milestone with its state, what waits on the owner, and how to run it.
- Not done, still buildable: two `submitOfficerApproval` calls at the same moment for two new people can both pass the "already waiting" check (nothing in the database keeps one waiting approval per organisation); the desk's record line after a desk action (`throughDesk`) is a separate write from the client's; many other use-cases still write a row and its event as two writes; no admin screen lists the operator queue; local mode has no transactions, and a failed local sign-up leaves an organisation with no members; the Demo Estates buyer of the desk seed never submits their link; small quiet buttons (`sm`, 32 px) are below the 44 px touch target; older screenshots in `docs/screens/m1` and `site-v2` are over 1.5 MB. Waiting on the owner: see `docs/STATUS.md`.

## Writes: one waiting approval, atomic desk lines, rows with their events, local transactions (10 December 2026)

- One waiting officer approval per organisation:
  - Migration `20261210170000_one_waiting_officer_approval.sql`: the table `app.officer_approval_waiting` (primary key on the organisation, `officer_approval_one_waiting`), kept by two triggers. An upload adds its line; the acceptance (the row with `app.officer_acceptance_id`, the same id as `approvedRowId`) or an `officer_approval.returned.*` event takes it away. No role holds rights on the table. Existing waiting uploads are carried over.
  - The Postgres store turns the refusal into `OfficerApprovalWaitingError`; the local store refuses the same way. `submitOfficerApproval` answers "An approval is already waiting for its check" (conflict), and a newly named person is taken back as before.
- The desk's record line: `throughDesk` writes the client's rows and the desk line in one `ctx.system.atomically`. Every desk write (decision, match decision, suspicion, report ready, report filed, screening, party risk, course) goes through it.
- Rows and their events: every use-case that writes a row and its event now does so in one `ctx.system.atomically`, about 40 in all, plus `createOrganisation`, `addFirstOwner`, the accepted officer check and the report draft sync in the system port. A new boundaries test (TypeScript parser) fails if a use-case or the system port writes a row and an event outside a transaction.
- Local mode transactions: `localStoreAtomically` in `packages/core`. Writes inside are saved to the file only at the end and taken back on failure; writes from elsewhere wait. A failed local sign-up now leaves no organisation, account or membership.
- Tests (new): core `local-store-transactions.test.ts` 9; db `officer-approval-waiting.test.ts` 5 per database; compliance `deskConsole.writes.test.ts` 2, 2 in `integrity.test.ts`, 3 in `integrity.postgres.test.ts`, 3 in `boundaries.test.ts`; a concurrent section in `scripts/db-test.sh` (eight sessions, one upload written). The concurrent tests fail without the check.
- Results: core 953; db 105 on PGlite, 182 with a throwaway Postgres 16 (port 54581); compliance 711 on PGlite (80 files), 758 with the server; typecheck clean; `scripts/db-test.sh` 11,927 assertions, 26 test files, 18 migrations.
- Not done:
  - The API key and webhook store is its own local file, outside the local transaction.
  - The local transaction does not hold reads; a nested call has no savepoint of its own.
  - The boundaries test does not follow a helper into another function.
  - The hosted Supabase project has not run the new migration.
  - Events that stand alone (a failure record, consent given before an outside call) stay outside by design.

## Review of the writes pass (10 December 2026)

An adversarial review of the writes pass above. Three holes found, each fixed with a test that failed first.

- The platform could accept and return the same officer upload at once. `recordOfficerApprovalCheck` read "waiting" and then wrote, so two platform staff checking at the same moment both passed: on a Postgres server the record held both an acceptance and a return, or the two checks deadlocked (the acceptance took the waiting row then the chain, the return the chain then the waiting row). New migration `20261210180100_officer_approval_checked_once.sql`: the acceptance and a return must each take the upload's row out of `app.officer_approval_waiting`, or the write is refused with `IL006`, for every role. The return now does this in a trigger before the event is chained (`events_approval_returned`), the same order as the acceptance. The local store refuses the same way (`OfficerApprovalCheckedError`), and `recordOfficerApprovalCheck` answers `conflict`. Tests: `integrity.postgres.test.ts` holds both checks until both have read (without the migration: "deadlock detected", and in an earlier unheld run both outcomes recorded); `usecases/integrity.test.ts` four checks at once in local mode give one (fails without the local check); `packages/db/src/officer-approval-waiting.test.ts` a checked upload is not checked again, on PGlite, the server and the local store (3 failed without the fix); `99_supabase_gaps.sql` an accepted upload cannot be returned, not even by the service role.
- In supabase mode the desk read none of its own record. Desk lines are officer-only events on the managed service's chain, and `events_select` allowed only `can_read_reports`, which does not cover a managed service's own organisation, while the app's rule (`callerSeesOfficerOnly`) does. So the desk's activity was always empty there; the writes pass saw this ("desk events read back empty") and did not look. New migration `20261210180000_desk_record_reads.sql`: the officer, deputy officer and owner of a managed service read its own events (`app.reads_own_desk_record`); nobody else gains anything. `bound-coverage.postgres.test.ts` now checks the desk's activity after work through the desk (it was empty); new `supabase/tests/99_desk_record_reads.sql` checks who reads a desk line (its officers and owner) and who does not (without a second factor, the client's people, other brokerages, developers, platform staff); `70_managed_officers.sql` and the reviewed function list in `97_attack_catalogue.sql` follow.
- The boundaries test let a row be written inside `atomically` and its event after it, outside: exactly the split it was meant to stop. It now also fails on an event outside `atomically` in a function that writes a row, unless the event is in a `catch` clause, in a helper the function calls inside the transaction, or in the two functions it names (`shareReusedIdentity`, `recordOfficerApprovalCheck`). A synthetic split case is refused (the old check passed it). No use-case needed changing.
- Checked and sound: one waiting upload per organisation holds under eight concurrent uploads on the server and in local mode; an owner cannot write a return event to clear the wait (the events policy refuses `officer_approval.returned.*` from anyone signed in); the waiting table is closed to every role; every desk action runs its work and the desk line in one transaction, and a refused desk line leaves nothing on the client; local sign-up leaves no organisation when the account or the membership fails; every row write in the use-cases and the system port is inside `atomically` when an event is written beside it.
- Results: core 953; db 107 on PGlite, 185 with a throwaway Postgres 16 (port 54591); compliance 717 on PGlite (80 files), 767 with the server; typecheck clean for core, db and compliance; `scripts/db-test.sh` 11,976 assertions, 28 test files, 21 migrations (with the operations pass's). No screen changed, so no screenshots and no Playwright run.
- Not done:
  - Work through the desk now wraps outside calls in its transaction: `deskRescreenParties` and `deskRunScreening` call the screening provider, and the buyer file, inspection pack and policy uploads put files in storage, inside it. In local mode that holds every other write of the store for as long as the calls take; in supabase mode it holds a connection. A failed desk line leaves a stored file with no row (harmless, but not taken back).
  - In local mode, a transaction whose final file write fails puts memory back to before it, after other writers may already have gone on; their rows go too (they were told their own file write failed).
  - The fake accounts backend (tests and the supabase-mode e2e stand-in) checks a new email before an await and writes after it, so two sign-ups with the same email at once both succeed there.
  - Desk report lines (`desk.report_*`) are read by every officer of the desk at the data layer, in both modes; only the use-case keeps them from an officer who is not the client's named officer (open question 101). Assigned officers already read the client's own reports in the database.
  - Older waiting uploads that the writes migration did not carry over (not the latest of their organisation) cannot be returned or accepted under `IL006`; the app only checks the latest.

## Operations: the operator queue, the desk seed's buyer, touch targets, screenshots and /status (10 December 2026)

Closes five lines of "Not done, still buildable" in the integration entry above.

- Operator queue at `/admin/operator` (rail: Platform, "Operator queue"), platform owners and admins only. It lists every `operator.remove_account` and `operator.remove_membership` task on the platform's chain, waiting first: what to do by hand, the person by name and id, when it was recorded, how many times the app tried it, and the organisations the person belongs to now. "Record as done" asks first, then writes a new `operator.task_done` event on the platform's chain (through the system port, `recordOperatorTaskDone`); the task's own event is never changed. A second "done" for the same task is a conflict and writes nothing. Use-cases `operatorQueueForPlatform` and `markOperatorTaskDone` (`src/server/usecases/operatorQueue.ts`).
  - Tries: `recordOperatorTask` now takes `tries` and keeps it in the task's summary ("Tried 3 times", "Not tried"), since an event stores its payload as a hash only. `_undo.ts` passes `UNDO_ATTEMPTS` after failed removals and 0 where it did not try (the person's organisations could not be read, or the account was left while its membership stands). A task written before this shows "Tries not recorded".
  - A task's id is a uuid derived from its kind, the person and the time (`operatorTaskId`), because the Postgres store keys an event's subject by uuid. The first try used a readable id and the Postgres test refused it.
  - `IDENTLAYER_SEED_OPERATOR_DEMO=1` seeds two tasks (one account, tried three times; one membership at Demo Estates, not tried).
  - Open question 114 now says where the queue is; who works it, and telling anyone of a new task, are still open. Nothing retries a task later (115).
- The desk demo seed's Demo Estates buyer (Demo Buyer Estates) now submits their link after the check and the upload, and their agent runs the screening, so the desk shows a screened buyer. `deskConsole.test.ts` checks the party is submitted, the link used and a screening on record; `e2e/desk.spec.ts` checks the desk's party page shows the screening and not "not been screened yet".
- Touch targets: a `Button` of size `sm` is still drawn 32px tall, and now takes touches and clicks on an invisible area 44px tall, as wide as the button and centred on it, on every pointer (`smallHitArea` in `packages/ui/src/cx.ts`). On coarse pointers it no longer grows to 44px, so it keeps its calm look. An `IconButton` of size `sm` gets a 44 by 44 area the same way. Both carry `data-size`. `md` and `lg` are unchanged.
  - New `e2e/targets.spec.ts` (project `targets`) checks every visible small button on every screen that draws one, at 390 and 1440: drawn 32px, an area at least 44px tall (44 wide for an icon button), and the area's top, middle and bottom answer as the button, not as a neighbour or a clipping parent. Screens: sign-in, sign-up, `/design`, the rail's search and sign out on the workspace, API settings (with the revoke button of a new key), admin emergency, operator queue and approvals, console risk and monitoring, the desk, the developer portal, the dealer officer's suppliers, the provider officer, and the framed page outside a surface; a touch device taps 5px above a persona button and signs that persona in. The first run found the icon button's area 42px where it has a border; it is now sized, not inset.
  - Not checked by it: `/auth/second-factor` (supabase mode only) and the redeliver button of a webhook delivery (needs a delivery).
- Screenshots: every file in `docs/screens/m1` and `docs/screens/site-v2` over 1.5 MB (22) is now under it, at the same size in pixels. Three needed only lossless optimisation (`how-it-works-1440`, `inspection-1440`, `security-390`). For the other 19 lossless was not enough (the best was 4.0 MB for `design-en-1440`), and a retake at the same view and density gives the same size, so each is an indexed PNG of its own 256 most frequent colours: 98.8 to 99.8 percent of pixels are unchanged, and the rest, all edge smoothing, take their nearest of those colours. This is not lossless.
- `/status` named the right store in each mode already (`rows.ts`), but the status page's words, "Local demo store" among them, were in the `system` messages sent to every browser, so the page in supabase mode carried "Local demo store" in its document. `clientMessages` now leaves `system.status` out; the page renders on the server. New `src/components/status/status-mode.test.ts` (4 tests; the browser messages case fails against the old `clientMessages`, which held those words); `e2e/store.spec.ts` checks the page's whole document.
- Tests: compliance `operatorQueue.test.ts` 10 new, `operatorQueue.postgres.test.ts` 2 new (PGlite and server), `status-mode.test.ts` 4 new, `deskConsole.test.ts` one case widened; ui `render.test.tsx` 1 new; e2e `operator.spec.ts` 4 new, `targets.spec.ts` 32 new, `desk.spec.ts` and `store.spec.ts` one case widened each.
- Results: `pnpm check` passes (contrast 84 of 84, regulatory map 2,214 of 2,214, typecheck; ui 56, core 953, db 105, compliance 711 in 80 files on PGlite, with a parallel pass's files). With `IDENTLAYER_TEST_DATABASE_URL` on a throwaway Postgres 16 (port 54582): compliance 758. `scripts/db-test.sh` passes (11,927 assertions, 26 test files, 18 migrations). Production build clean. Playwright on port 3282: operator 4, targets 32, desk 13, smoke and review 60, link 6 (1 opt-in skip), console 17, account 12, emergency 14, site 44, workspace 10 (1 opt-in skip), store 6 (on Postgres).
- Not done: nobody is told of a new operator task, and nothing retries one (114, 115). Two platform admins pressing "Record as done" at the same moment can both write a "done" event; the page takes the first, and both stay on the record. A signed-in platform owner or admin may still write `operator.*` events to the platform's chain through the Data API (the events insert policy does not refuse those kinds); the app never does. The screenshots of the 19 indexed files were not retaken.

## Review of the operations pass (10 December 2026)

A second engineer attacked the operations pass. Three holes were real; each is closed and kept as a test that failed first.

- Two "Record as done" at the same moment both wrote a "done" event (the use-case read the chain, then wrote). On a Postgres server two of two were written; in local mode five of five. Now the read and the write are one `atomically` (local mode holds other writes until it ends), and migration `20261210190000_operator_queue_events.sql` adds the unique index `events_operator_task_done_once` (one `operator.task_done` per task on a chain, for every role); the system port answers the second as a conflict. Tests: `operatorQueue.test.ts` (five at once, one written) and `operatorQueue.postgres.test.ts` (four at once on PGlite and on a server, one written).
- A signed-in platform admin could write `operator.remove_account`, `operator.remove_membership` and `operator.task_done` events through the Data API under their own id, so could add a task or mark one done outside the app. The events insert policy now refuses any `operator.*` kind and any event about an `operator_task` for everyone signed in; the server's own writes are unchanged. Tests: `operatorQueue.postgres.test.ts` (an insert as the Data API runs it) and `supabase/tests/99_operator_queue.sql` (both platform admins, a brokerage owner and officer, the index for the service role and a superuser).
- A membership task did not say which organisation to take the person out of. The page listed every organisation they belong to, so an operator could take out a membership that stands. The organisation cannot go in the task's summary (an event's summary may hold no identifier, and the guard refuses it). The page now reads where the person is officer with no approval on record (`officerWithoutApproval`), and says so when that is nowhere. Test: `operatorQueue.test.ts` (a person in two organisations, the right one named); `e2e/operator.spec.ts` checks the line.
- Also tightened: `e2e/targets.spec.ts` now requires every small button's touch area to be at least 44 wide as well as tall, not only an icon button's. Every small button already passed.
- Checked and sound: the queue is closed to everyone outside the platform team in both modes; the task's own event is never changed; the desk seed's Demo Estates buyer is submitted and screened with demo naming; `/status` sends no store wording to the browser; nothing in `docs/screens` is over 1.5 MB.
- Results: `pnpm check` passes (contrast 84 of 84, regulatory map 2,214 of 2,214, typecheck; ui 56, core 953, db 105, compliance 716 in 80 files on PGlite). With `IDENTLAYER_TEST_DATABASE_URL` on a throwaway Postgres 16 (port 54592): compliance 766. `scripts/db-test.sh` passes (11,974 assertions, 28 test files, 21 migrations, with a parallel pass's). Production build clean. Playwright on port 3292: operator 4, targets 32, smoke and review 60.
- Not done: the demo seed's membership task names an agent of Demo Estates, not an officer without an approval, so on the demo the page says there is nowhere to take them out (a real task comes only from `settleInvitedOfficer`). The rest of the operations entry's "Not done" stands, less the two lines closed here. The hosted Supabase project has not run the new migration.

## Integration of the writes and operations passes (10 December 2026)

One pass over the writes pass and the operations pass, each with its review, on one production build with every e2e project on its own port and data directory.

- Results: `pnpm check` passes (contrast 84 of 84, regulatory map 2,214 of 2,214, typecheck; ui 56, core 953, db 107, compliance 717 in 80 files on PGlite). With `IDENTLAYER_TEST_DATABASE_URL` on a throwaway Postgres 16 (port 54601): db 185, compliance 767 (80 files). `scripts/db-test.sh` passes (11,976 assertions, 28 test files, 21 migrations). The production build passes. Playwright against `next start`, one project per port from 3305 to 3327: smoke and review 60, link 6 (1 opt-in skip), console 17, workspace 10 (1 opt-in skip), files 9, account 12, story 19, inspection 16, desk 13, programme 14 (1 opt-in skip), api 12, site 44, reuse 5 (both servers, 1 opt-in skip), csp-auditors 10, dealer 7, emergency 14, operator 4, targets 32, store 6 and second-factor 8 (on Postgres), screens 24, gallery empty 2, filled 32 with programme and inspection (1 opt-in skip) and recent 2 (screens and gallery into scratch folders, removed).
- No test failed, so no code changed in this pass.
- Conflicts reconciled: the writes review's entry sat after the operations review; it now follows the writes entry, and the operations review follows the operations entry. The four new migrations do not overlap: `20261210190000_operator_queue_events.sql` recreates `events_insert` from the last earlier version and adds only the `operator.%` and `operator_task` refusals, and no writes migration touches that policy (`20261210180000_desk_record_reads.sql` changes `events_select` only). `docs/STATUS.md` now counts 21 migrations, names `IDENTLAYER_SEED_OPERATOR_DEMO`, adds open question 101 to what waits on the owner, and has a "Not done, still buildable" list in place of the lines these passes closed. `docs/APP_GUIDE.md` needed no change. No open questions were added.
- Not done: see "Not done, still buildable" in `docs/STATUS.md`. The hosted Supabase project has run none of the four new migrations.
