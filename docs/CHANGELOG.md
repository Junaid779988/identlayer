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
