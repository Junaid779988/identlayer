# Screenshots

Filed by surface, not by milestone: one folder per surface of the app, each screen saved as `<name>-390.png` and `<name>-1440.png` (device scale factor 2, under 1.5 MB, English only). Under 1.5 MB means under 1,500,000 bytes: `src/test/screens-index.test.ts` fails on any PNG in this folder at or over that, and the specs' `MAX_BYTES` is the same number (cleanup pass; it was 1.5 MiB, 1,572,864 bytes, which let `console/party-company-390.png` through at 1,526,890). Brief 6.12 asks for `docs/screens/<milestone>/`; only M1 and M2 were filed that way. Why the build departed from it is in `docs/ARCHITECTURE.md` ("Screenshots") and `docs/STATUS.md` ("Screenshots"); the owner has not signed off yet (open question 217 in `docs/OPEN_QUESTIONS.md`).

A retake replaces a file in place, so each folder holds the latest of each screen once. Which pass took or retook a file is in `docs/CHANGELOG.md`, which names the files each pass saved.

## Folders and the milestones they evidence

Milestones are those of brief section 18, as `docs/STATUS.md` ("Milestones") states them. M0 (the map) and M15 (a written comparison) have no screens. M11 (Arabic) was dropped by the owner's decision of 9 December 2026. No `m3` to `m5` folder was ever made; those milestones are evidenced by the surface folders below.

| Folder | Milestone it evidences | What it holds |
|---|---|---|
| `m1` | M1. Core and design foundation | The `/design` style guide, the shell with the rail collapsed and the phone rail sheet, the risk meter states (risk pass), and the match states with the field comparison and the progress ring with a part not needed (icons pass). |
| `m2` | M2. Data and access | Each surface's home behind sign-in (marketing, sign-in, buyer link, workspace, console, developer, desk, admin, billing, status), the "not for you" page and the 404, as first built. |
| `link` | M3. Buyer and seller link | Every step of the party link: welcome, consent, identity (passed and retry), source of funds, owners, review, done, unavailable, the status page and the "verified with" footer. |
| `sumsub` | M3 (verification), shown on M4's console | The party's identity provider section and the monitoring alerts (Sumsub screens pass). The local demo uses the simulator. |
| `console` | M4. Compliance console | Home and its views, queue, matches, parties and party, decision (deal) page, reports, the copy view, the goAML filing day, monitoring, audit with emergency access, dense mode, the retention panel, the risk meter; also the admin usage chart and billing with a subscription on record (M6). `PAIRS.md` names the two phone-only screens and their 1440 counterpart. |
| `workspace` | M4. Brokerage workspace | The agent's home, deals, the four-step new deal wizard, a deal (with expected payment methods, as a viewer), the party page with "Identity not confirmed" (`party-identity-not-confirmed`), parties, settings and team. |
| `workspace-settings` | M4 and M6 (workspace pass) | Deals as cards and as a table, workspace settings, the buyer link with a logo, sign-up, developer settings, the red flag picker; admin: create an organisation, desks (M9), the operator queue. |
| `files` | M5. Buyer files and the developer portal | The buyer file on the console, the developer portal (home, brokers, projects, a file, search, settings), the public file check (verified and refused), and the public file pages (`f-*`). |
| `developer` | M5. Developer portal | The file spine on a shared file, the project cards with files this month, the project counts. |
| `account` | M6. Launch (accounts) | Sign-in, sign-up, the second factor screens, onboarding with the officer approval, plan and team, a paused organisation, billing; the platform admin (approvals, lists, packs, plans, usage, organisation) and emergency access (brief 5, outside the milestones); the desk's home, client and queue as first built (M9). |
| `billing-hardening` | M6. Launch (billing) | Billing with the portal closed, sign-up with a developer chosen, the pricing plans. |
| `team` | M6. Launch (team) | The join page, a withdrawn invitation, the team's invitations and resend, an open checkout, unmatched billing events. |
| `site-v2` | M6. Launch (marketing site) | Every marketing address at 390 and 1440, the thirteen guides (ten for brokers, one each for dealers, company service providers and accountants since the checks pass) and their drawings; `og/` holds the social share images, one per inner page and guide; `seo/` holds four pages (contact, a guide, privacy, real estate) at both widths, which no spec in `e2e` writes and no changelog entry names. |
| `site-sectors` | M6. Launch (marketing site), sector pages for M12 and M13 | The three sector pages beside real estate, coming next, the sectors list and phone menu, security, inspection, the home's sectors and the global error page. |
| `inspection` | M7. Inspection pack | The pack page empty and filled, what a pack holds, exported packs and their history, the pack preview with integrity and access, the owner's view and export, and the history as a dense table (lists pass). |
| `programme` | M8. Compliance programme | Business risk assessment (builder, versions), policies (register, versions), training (courses, team), each empty and filled; the register, the team and the versions as dense tables, and the course and policy version empty states with their jump buttons (lists pass, `LISTS_SHOTS=1` in `dense-lists.spec.ts`). |
| `desk` | M9. Managed service desk | The desk, its clients, queue and hand-off notes, and the client console (decisions, raising a report, documents, reused identities, risk, the greeting and "Reports ready", views, dense mode, new deal and links). |
| `hardening` | M5 and M9 (platform hardening pass) | The developer's checks waiting and confirmed, and the desk's legal hold panel. |
| `reuse` | M10. Reusable identity | The buyer's reuse step in all its states and the console's reused identities. |
| `dpms` | M12. Dealer workspace | The dealer's home, customers, sales and new sale, and the officer's customers, sales (waiting, report), suppliers (documents, requirements, spine, screening matches and the supplier risk meter, sumsub pass), the customer risk meter, and the console match review opened from the customer file on the dealer officer rail (`match-review`, dealer pass, `e2e/dealer-parity.spec.ts`). |
| `csp-auditors` | M13. Corporate service providers and auditors | Provider homes (open and closed), engagements (new, a file, owners, the staff spine, the staff list empty with "Open engagement", lists pass), the officer's list and file (reporting, risk, the risk meter), and the console as a corporate services officer sees it on the engagement rail: the match list, the match review with "Our record" in iris and the console party page (`console-*`, sector pass, `e2e/sector-officers.spec.ts`). |
| `api` | M14. Public API and webhooks | API settings (keys, webhooks, recent calls, read only, empty states) and the API reference (an operation, the webhooks section). |
| `not-found` | No single milestone: every surface (record-level gaps pass) | The framed 404 inside each surface (console, desk, workspace, admin record), the site's 404 signed out and in, and an address that cannot be read. |
| `spacing` | No single milestone: the console, desk, workspace, dealer, provider and developer surfaces (spacing pass) | Brief 6.5 spacing on the console home, `/status` as a reading column, and the four search fields (red flag picker, developer file search, deal search, parties search) with text in them and no browser clear button. Taken by `SPACING_SHOTS=1` in `e2e/spacing.spec.ts`. |
| `surfaces` | No single milestone: admin, sign-in, the queues and the error pages (surfaces pass) | Brief 6.5 spacing on the admin home and sign-in; brief 6.6's selected card (2px cobalt-500 outline) on the console queue, the match list and the desk queue after coming back from a record; `app/error.tsx` and `app/global-error.tsx` reached by a real failed request. Taken by `SURFACES_SHOTS=1` in `e2e/surfaces.spec.ts`. |
| `doors` | No single milestone: the public doors, the workspace (doors pass) | Brief 16's rate limits reached: "Request a walkthrough" on /contact and "Tell me when it is ready" on /coming-next showing only the wait line (`contact-limited`, `coming-next-limited`, viewport only), the invitation page's "Too many tries" (`invite-limited`) and its join and accept actions refused with the wait reason only (`invite-join-limited`, `invite-accept-limited`); and the deal page's note while no compliance officer is named (question 265), for the owner with the way to name one and for the agent (`deal-no-officer-owner`, `deal-no-officer-agent`). Taken by `DOORS_SHOTS=1` in `e2e/doors.spec.ts`. The box shown right after a link is created, naming that link's expiry (`link-created-expiry`), taken by `ADDRESS_SHOTS=1` in `e2e/address.spec.ts`. The same note while an officer is named and their approval waits for the platform check, for the owner, with no way to name another (`deal-officer-check-owner`, officers pass, question 293), taken by `M6_SHOTS=1` in `e2e/m6.spec.ts`. |

## How they are taken

- `e2e/gallery.spec.ts` (`GALLERY=empty`, `filled` or `recent`) writes the M7 to M14 surfaces and the later ones it lists to `docs/screens/<surface>/`.
- The surface specs write their own folders behind a switch named at the top of each file, for example `RISK_SHOTS=1` (`risk-meter.spec.ts`), `PARITY_SHOTS=1` (`surface-parity.spec.ts`), `CONSOLE_VIEWS_SHOTS=1` and `CONSOLE_SHOTS=1` (console views and dense mode), `LISTS_SHOTS=1` (`dense-lists.spec.ts`).
- A key screen is the whole window at 390 by 844 or 1440 by 900 CSS px, device scale factor 2, shell included. A shot of one card or section alone is an extra detail, named `<name>-detail-<width>.png`, beside its key screen (polish pass, `e2e/key-screen.ts`). The helper sets the card's section heading just under the top bar and fails a key screen with no rail or top bar in the window, or with a heading cut at the top (polish review). Retaken that way: `console/party-risk-meter` and `decision-risk-meter`, `dpms/customer-risk-meter`, `supplier-risk-meter`, `supplier-matches` and `supplier-spine`, `csp-auditors/provider-risk-meter`, `api/keys-empty` and `webhooks-empty`, `inspection/history-empty`. Layout polish pass (10 December 2026): the rest were retaken the same way, each with its `-detail`: the dense tables, `programme/training-courses-empty` and `policy-versions-empty` and `csp-auditors/staff-engagements-empty` (`dense-lists.spec.ts`), `csp-auditors/provider-engagement-spine` at 390 and the two `site-v2` sections `how-new-deal-wizard` and `real-estate-report-guides` (`surface-parity.spec.ts`), `site-sectors/home-sectors` (`site.spec.ts`), `billing-hardening/pricing-plans` (`billing.spec.ts`, whose shots are now 390 by 844 and scale 2). `m1/design-risk-meter-states` is a section of the `/design` style guide and stays one.
- `e2e/screens.spec.ts` writes its list of pages to `docs/screens/$MILESTONE/` (default `m2`).
- `e2e/workspace-settings.spec.ts` (`SHOTS=1`) takes its full pages at device scale factor 2 since the polish review (they were at 1), each checked for size and width.
- `e2e/gallery.spec.ts` with `GALLERY=retake` (screens pass) retakes the console, account, files, api, marketing site (`site-v2`, its `og/` cards and `seo/` first screens, `site-sectors`) and `m1` screens that no other switch writes: the full page, or the window when the full page would pass 1.5 MB, under the names they had. `GALLERY_NAMES` takes only some of them.
- `e2e/account.spec.ts` (`ACCOUNT_SHOTS=1`, screens pass) writes the onboarding steps, `billing-new`, `console-not-approved`, `organisation-paused` and the platform admin's pages to `account`; `e2e/second-factor.spec.ts` (`SECOND_FACTOR_SHOTS`, Postgres) the supabase-mode sign-up and second factor screens, the gate asking to set an app up (`second-factor-gate-set-up`) and `team-reset`; `e2e/reuse.spec.ts` (`REUSE_SCREENS`) the reuse step; `e2e/name-refusals.spec.ts` (`HARDENING_SHOTS=1`) `workspace/new-deal-name-refused` and `account/sign-up-name-refused`.
- `e2e/screens.spec.ts` (`MILESTONE=m2`) takes its pages at device scale factor 2 since the screens pass (they were at 1).
- Checks pass (11 December 2026): `e2e/gallery.spec.ts` (`GALLERY=retake`, `GALLERY_NAMES` for the three new guides, their drawings, the guides list and the three sector pages, into a scratch `GALLERY_DIR`) wrote the `site-v2` guide files for the dealer, company service provider and accountant guides and retook `site-v2/guides` and the three `site-sectors` sector pages; `e2e/desk-decides.spec.ts` (`DESK_DECIDES_SHOTS=1`) retook `team/desk-officer-not-recorded` and `team/desk-officer-waiting` with their details, now showing the standing as an icon and label; the other files that run writes were put back as they were. `src/test/screens-written.test.ts` fails when a file listed below is written by no spec; its list of hand-taken shots is empty.
- Site pass (11 December 2026): `e2e/gallery.spec.ts` (`GALLERY=retake`, `GALLERY_NAMES` for the three `-guide-link` shots and `og-cards`, into a scratch `GALLERY_DIR`) wrote `site-sectors/*-guide-link-*` (the close of each sector page with its guide link, at 390 and 1440, scale 2) and the social cards. The cards are now read from the `og:image` every page names, not from the files on record, so the ten missing cards (seven guides, three sector pages) were written; the other 17 came out the same bytes. `seo.test.ts` fails when a card the site serves is not on record and listed here.
- Claims pass (11 December 2026): `e2e/public-errors.spec.ts` (`PUBLIC_ERRORS_SHOTS=1`) wrote `site-v2/site-error` (the marketing site's own error page, `(marketing)/error.tsx`) and `files/f-error` (the public file check's, `f/[fileNumber]/error.tsx`) at 390 and 1440, scale 2, each reached by a real failed request; `e2e/gallery.spec.ts` (`GALLERY=retake`, `GALLERY_NAMES`, into a scratch `GALLERY_DIR`) retook the marketing pages whose drawings and words the pass changed (`site-v2/how-it-works`, `inspection` and `real-estate-guide-links`, `site-sectors/inspection`; the home, real estate and sector pages came out the same bytes, since a page over 1.5 MB keeps only its first window) and wrote seven new section shots of the drawings now labelled a demo: `site-v2/home-film`, `home-owners`, `real-estate-buyer`, `site-sectors/precious-metals-and-stones-parties`, `precious-metals-and-stones-gold`, `corporate-service-providers-nominees`, `corporate-service-providers-trusts`.
- Claims gate pass (11 December 2026): `e2e/public-errors.spec.ts` (`PUBLIC_ERRORS_SHOTS=1`) wrote `site-v2/site-layout-error` (a failure in the marketing layout itself, which reaches the root `app/error.tsx`, now in words for every audience with a link home), and `e2e/surfaces.spec.ts` (`SURFACES_SHOTS=1`, `--grep "error pages"`) retook `surfaces/error-page` (the same root page, reached from `/dev/fail`), at 390 and 1440, scale 2, each reached by a real failed request.
- `e2e/catalogue.spec.ts` (`CATALOGUE_SHOTS=1`, catalogue pass) writes the new `/design` sections to `m1` (`design-logo`, `design-index-tabs`, `design-developer-portal`, `design-shell-summary`, `design-wizard-stepper`, `design-upload-image`, `design-record-kinds`, and since the cleanup pass `design-card-states`, the index card at rest, held in its hover state and selected) and the root error page to `site-sectors/global-error`.
- `e2e/polish.spec.ts` (`POLISH_SHOTS=1`) writes the inspection history as a dense table on the console and the desk (`console/inspection-history-table` and `desk/desk-inspection-history-table`, each a key screen with its `-detail`).

## Spacing retake (cleanup pass, 11 December 2026)

Round 17 moved the signed-in surfaces to brief 6.5 spacing (spacing pass). Every PNG in `console`, `csp-auditors` (the provider surface), `desk`, `dpms` (the dealer surface) and `developer` was retaken at 390 and 1440, scale 2, by the spec that writes it, except the four `desk/desk-sector-*` pairs, taken in this round by the desk pass on the new spacing: `gallery.spec.ts` (`GALLERY=empty`, `filled` with the programme and inspection specs first, `recent` and `retake`, each with `GALLERY_NAMES` and `GALLERY_DIR` so only these folders were copied in), `console-dense` (`CONSOLE_SHOTS`), `console-views` (`CONSOLE_VIEWS_SHOTS`), `console` (`PARITY_SHOTS`), `officer-deal` (`OFFICER_SHOTS`), `desk-parity` (`DESK_PARITY_SHOTS`), `flows` (`FLOWS_SHOTS`), `files` (`DEVELOPER_PROJECT_SHOTS`), `polish` (`POLISH_SHOTS`), `risk-meter` (`RISK_SHOTS`), `surface-parity` (`PARITY_SHOTS`), `sector-officers` (`SECTOR_SHOTS`), `dealer-matches` (`MATCH_SHOTS`), `dealer-parity` (`MATCH_REVIEW_SHOTS`), `supplier-matches` (`SUPPLIER_SHOTS`), `empty-states` (`EMPTY_SHOTS`), `dense-lists` (`LISTS_SHOTS`), `name-refusals` (`ROUND14_SHOTS`, then `WORDS_SHOTS`) and `team` (`TEAM_SHOTS`). Files those specs also write in other folders were put back as they were. `console/party-company-390` is now the window: the full page passed 1,500,000 bytes. Some retakes came out byte for byte the same as before (the sector pass's `csp-auditors/console-*` among them).

## Spacing retake, part two (screens pass, 11 December 2026)

The surfaces pass moved admin, sign-in, sign-up and the invitation page, onboarding, the buyer link's lists, the evidence lists and the marketing site to brief 6.5 spacing, and the screens pass moved the auth, onboarding and buyer link page padding to brief 6.5 (20, 32, 48) and the guides list and the legal pages' body to 96. Every PNG in `account`, `api`, `billing-hardening`, `files`, `hardening`, `inspection`, `link`, `m2`, `not-found`, `programme`, `reuse`, `site-sectors`, `site-v2` (with `og/` and `seo/`), `sumsub`, `team`, `workspace` and `workspace-settings` was retaken at 390 and 1440, scale 2, by the spec that writes it, each under 1,500,000 bytes: 501 files, 360 of them changed and 141 the same bytes as before. The specs ran from a copy of `e2e` whose `docs/screens` was a scratch folder, and only these folders were copied in: `gallery.spec.ts` (`GALLERY=empty`, `filled` after programme and inspection, `recent`, `retake`), `account` (`ACCOUNT_SHOTS`), `second-factor` (`SECOND_FACTOR_SHOTS`, on a throwaway Postgres), `team` (`TEAM_SHOTS`), `link` (`LINK_SCREENS`), `workspace` (`WORKSPACE_SCREENS`), `programme` (`PROGRAMME_SCREENS`), `workspace-settings` (`SHOTS`), `billing` (`E2E_SHOTS`), `reuse` (`REUSE_SCREENS`), `sumsub-screens` (`SUMSUB_SCREENS_SHOTS`), `hardening` and `hardening-desk` (`HARDENING_SHOTS`), `name-refusals` (`HARDENING_SHOTS`, `WORDS_SHOTS`, `ROUND14_SHOTS`), `screens` (`MILESTONE=m2`), `empty-states` (`EMPTY_SHOTS`), `dense-lists` (`LISTS_SHOTS`), `rejection-copy` (`REJECTION_SHOTS`), `site` (`HOME_SECTORS_SHOTS`) and `catalogue` (`CATALOGUE_SHOTS`, for `site-sectors/global-error`). The console, desk, dealer, provider and developer folders were drawn again by the same run and by their own specs (`officer-deal`, `flows`, `desk-parity`, `surface-parity`, `risk-meter`, `dealer-matches`, `supplier-matches`, `dealer-parity`, `sector-officers`, `console-dense`, `console-views`, `console`, `files`, `polish`): the evidence list screens (the deal page's documents, the party pages, the dealer files) came out the same bytes as the cleanup pass's retake, and the 41 files that differed (19 in `console`, 18 in `desk`, 4 in `dpms`) differ in small regions such as the time of day an event was written during the run (checked by eye on `desk/deal-send-link-1440` and `desk/desk-client-hand-off-notes-1440`), so they were not copied. `m1` (the style guide) was not retaken then; the leftovers pass (11 December 2026) retook all 26 `m1` files at 390 and 1440, scale 2, with `risk-meter.spec.ts` (`RISK_SHOTS`, the two `/design` tests), `catalogue.spec.ts` (`CATALOGUE_SHOTS`, the catalogue test) and `gallery.spec.ts` (`GALLERY=retake`, `GALLERY_NAMES=design-en,design-en-shell,design-en-sheet`), each under 1,500,000 bytes. No screen was found gone, so no file was deleted. Review of the screens pass: `site-v2/contact-limited` and `team/invite-rate-limited` (taken by hand on `next dev` in the writer pass, written by no spec, so not retaken and still showing the invitation page's spacing before the surfaces pass) were removed; the same screens are `doors/contact-limited` and `doors/invite-limited`, which `e2e/doors.spec.ts` writes (`DOORS_SHOTS=1`).

## Icon strokes

Icons moved to brief 6.9 (Lucide at stroke 1.75, 20 px, 16 px only beside dense text) in the polish pass, after most screens were taken. The layout polish pass retook every folder a spec could then write; the screens pass (10 December 2026) retook the 251 files left from before the change, `m1` and `m2` included, with the specs named above. `site-sectors/global-error`, the root error page, which a root layout failure alone shows and no spec can cause on demand, was retaken in the catalogue pass (10 December 2026): its body is `components/shell/GlobalErrorBody.tsx`, which `e2e/catalogue.spec.ts` renders to markup with `scripts/global-error-markup.tsx` and draws in a page of the running app with its styles (`CATALOGUE_SHOTS=1`). The same pass retook, by spec, the files still showing a status icon from before the round 16 icon change (not needed as a minus, waiting as a pause, rings with a not needed quarter, applied as a check): the `workspace` home, deals, deal, deal viewer, party and settings pairs, `dpms/dealer-sales-id`, `csp-auditors/provider-engagements-id-auditors`, `desk/desk-console-decision-raise-report` and the `m1/design-en` set (gallery and workspace specs), then the console decision screens, `workspace/deal-expected-methods` and `party-identity-not-confirmed`, `csp-auditors/provider-engagement-spine`, `dpms/supplier-matches` and the desk's send link screens (`console-views`, `officer-deal`, `risk-meter`, `team`, `rejection-copy`, `surface-parity`, `supplier-matches` and `desk-parity` specs, each behind its switch), with the files those specs write beside them. Removed in the same pass, because the screens no longer exist: `workspace/deal-not-available` and `files/developer-files-id-not-available` (a record the reader may not open is now the framed 404 of its surface, `not-found/`).

## Every file

Each PNG in `docs/screens`, under its folder, so a reader can find a screen without opening the folder. `src/test/screens-index.test.ts` fails when a PNG is not listed here or a file listed here is gone. Each name is the screen, then its width in CSS pixels, unless the folder says otherwise.

### `account`

- `admin-390.png`, `admin-1440.png`
- `admin-approvals-390.png`, `admin-approvals-1440.png`
- `admin-create-organisation-name-refused-390.png`, `admin-create-organisation-name-refused-1440.png`
- `admin-emergency-390.png`, `admin-emergency-1440.png`
- `admin-emergency-access-390.png`, `admin-emergency-access-1440.png`
- `admin-emergency-access-log-390.png`, `admin-emergency-access-log-1440.png`
- `admin-emergency-grant-390.png`, `admin-emergency-grant-1440.png`
- `admin-emergency-grant-events-390.png`, `admin-emergency-grant-events-1440.png`
- `admin-emergency-grant-reports-390.png`, `admin-emergency-grant-reports-1440.png`
- `admin-emergency-log-390.png`, `admin-emergency-log-1440.png`
- `admin-lists-390.png`, `admin-lists-1440.png`
- `admin-organisation-390.png`, `admin-organisation-1440.png`
- `admin-packs-390.png`, `admin-packs-1440.png`
- `admin-plans-390.png`, `admin-plans-1440.png`
- `admin-unclaimed-documents-390.png`, `admin-unclaimed-documents-1440.png` (shares leftovers pass, retaken in the leftovers pass, `operator`, `UNCLAIMED_SHOTS`: officer approval letters no approval names, each with Open, read only)
- `admin-unclaimed-documents-opened-390.png`, `admin-unclaimed-documents-opened-1440.png` (leftovers pass, `operator`, `UNCLAIMED_SHOTS`: the platform admin has opened one, a link of five minutes, logged in the organisation's access log)
- `admin-usage-390.png`, `admin-usage-1440.png`
- `billing-390.png`, `billing-1440.png`
- `billing-new-390.png`, `billing-new-1440.png`
- `console-not-approved-390.png`, `console-not-approved-1440.png`
- `desk-390.png`, `desk-1440.png`
- `desk-client-390.png`, `desk-client-1440.png`
- `desk-queue-390.png`, `desk-queue-1440.png`
- `onboarding-done-390.png`, `onboarding-done-1440.png`
- `onboarding-error-390.png`, `onboarding-error-1440.png`
- `onboarding-name-refused-390.png`, `onboarding-name-refused-1440.png`
- `onboarding-officer-390.png`, `onboarding-officer-1440.png`
- `onboarding-officer-submitted-390.png`, `onboarding-officer-submitted-1440.png`
- `onboarding-organisation-390.png`, `onboarding-organisation-1440.png`
- `onboarding-plan-390.png`, `onboarding-plan-1440.png`
- `onboarding-progress-390.png`, `onboarding-progress-1440.png`
- `onboarding-sector-390.png`, `onboarding-sector-1440.png`
- `onboarding-team-390.png`, `onboarding-team-1440.png`
- `organisation-paused-390.png`, `organisation-paused-1440.png`
- `second-factor-bad-address-390.png`, `second-factor-bad-address-1440.png`
- `second-factor-enrol-390.png`, `second-factor-enrol-1440.png`
- `second-factor-gate-set-up-390.png`, `second-factor-gate-set-up-1440.png`
- `second-factor-not-found-390.png`, `second-factor-not-found-1440.png`
- `second-factor-verify-390.png`, `second-factor-verify-1440.png`
- `sign-in-390.png`, `sign-in-1440.png`
- `sign-up-390.png`, `sign-up-1440.png`
- `sign-up-name-refused-390.png`, `sign-up-name-refused-1440.png`
- `sign-up-password-390.png`, `sign-up-password-1440.png`
- `team-reset-390.png`, `team-reset-1440.png`

### `api`

- `app-settings-api-390.png`, `app-settings-api-1440.png`
- `app-settings-api-read-only-390.png`, `app-settings-api-read-only-1440.png`
- `app-settings-api-recent-api-calls-390.png`, `app-settings-api-recent-api-calls-1440.png`
- `app-settings-api-reference-390.png`, `app-settings-api-reference-1440.png`
- `app-settings-api-reference-operation-390.png`, `app-settings-api-reference-operation-1440.png`
- `app-settings-api-reference-webhooks-390.png`, `app-settings-api-reference-webhooks-1440.png`
- `app-settings-api-webhooks-390.png`, `app-settings-api-webhooks-1440.png`
- `keys-empty-390.png`, `keys-empty-1440.png`
- `keys-empty-detail-390.png`, `keys-empty-detail-1440.png`
- `webhooks-empty-390.png`, `webhooks-empty-1440.png`
- `webhooks-empty-detail-390.png`, `webhooks-empty-detail-1440.png`

### `billing-hardening`

- `billing-portal-closed-390.png`, `billing-portal-closed-1440.png`
- `pricing-plans-390.png`, `pricing-plans-1440.png`
- `pricing-plans-detail-390.png`, `pricing-plans-detail-1440.png`
- `sign-up-developer-390.png`, `sign-up-developer-1440.png`

### `console`

- `admin-usage-chart-390.png`, `admin-usage-chart-1440.png`
- `audit-390.png`, `audit-1440.png`
- `call-standing-matches-390.png`, `call-standing-matches-1440.png` (calls pass: a match whose entry changed after its call, waiting again with the earlier call named)
- `call-standing-party-390.png`, `call-standing-party-1440.png`
- `call-standing-party-detail-390.png`, `call-standing-party-detail-1440.png`
- `call-standing-review-390.png`, `call-standing-review-1440.png`
- `audit-emergency-access-390.png`, `audit-emergency-access-1440.png`
- `billing-subscription-on-record-390.png`, `billing-subscription-on-record-1440.png`
- `console-390.png`, `console-1440.png`
- `decision-390.png`, `decision-1440.png`
- `decision-methods-none-excluded-390.png`, `decision-methods-none-excluded-1440.png`
- `decision-parties-390.png`
- `decision-payments-390.png`, `decision-payments-1440.png`
- `decision-raise-report-390.png`, `decision-raise-report-1440.png`
- `decision-raise-report-raise-390.png`, `decision-raise-report-raise-1440.png`
- `decision-risk-meter-390.png`, `decision-risk-meter-1440.png`
- `decision-country-risk-390.png`, `decision-country-risk-1440.png`
- `decision-country-risk-detail-390.png`, `decision-country-risk-detail-1440.png`
- `decision-risk-meter-detail-390.png`, `decision-risk-meter-detail-1440.png`
- `decision-send-link-390.png`, `decision-send-link-1440.png`
- `decision-send-link-ready-390.png`, `decision-send-link-ready-1440.png`
- `decision-send-owner-link-ready-390.png`, `decision-send-owner-link-ready-1440.png`
- `decisions-390.png`, `decisions-1440.png`
- `dense-more-columns-390.png`
- `home-greeting-reports-ready-390.png`, `home-greeting-reports-ready-1440.png`
- `home-new-deal-390.png`, `home-new-deal-1440.png`
- `home-views-390.png`, `home-views-1440.png`
- `home-waiting-on-client-390.png`, `home-waiting-on-client-1440.png`
- `inspection-history-table-390.png`, `inspection-history-table-1440.png`
- `inspection-history-table-detail-390.png`, `inspection-history-table-detail-1440.png`
- `match-review-390.png`, `match-review-1440.png`
- `matches-390.png`, `matches-1440.png`
- `matches-dense-390.png`, `matches-dense-1440.png`
- `monitoring-390.png`, `monitoring-1440.png`
- `parties-390.png`, `parties-1440.png`
- `party-390.png`, `party-1440.png`
- `party-company-390.png`, `party-company-1440.png`
- `party-documents-390.png`, `party-documents-1440.png`
- `party-documents-funds-390.png`, `party-documents-funds-1440.png`
- `party-documents-raise-390.png`, `party-documents-raise-1440.png`
- `party-country-risk-390.png`, `party-country-risk-1440.png`
- `party-country-risk-detail-390.png`, `party-country-risk-detail-1440.png`
- `party-country-limits-390.png`, `party-country-limits-1440.png` (country limits pass: the list's date and what it leaves out, beside the country reason)
- `party-country-limits-detail-390.png`, `party-country-limits-detail-1440.png`
- `party-reassess-390.png`, `party-reassess-1440.png` (a rating stored before the country list was read: needs a new assessment, the rating kept)
- `party-reassess-detail-390.png`, `party-reassess-detail-1440.png`
- `party-trust-group-form-390.png`, `party-trust-group-form-1440.png` (trusts on every surface pass, `trust-surfaces.spec.ts`, `TRUST_SHOTS`: a trust's ownership with its trustee and settlor, and the officer's form to record the beneficiaries as a group)
- `party-trust-group-form-detail-390.png`, `party-trust-group-form-detail-1440.png`
- `party-trust-group-390.png`, `party-trust-group-1440.png` (the same trust once the group is saved: the form is gone)
- `party-trust-group-detail-390.png`, `party-trust-group-detail-1440.png`
- `party-company-trust-group-390.png`, `party-company-trust-group-1440.png`, `party-company-trust-group-detail-390.png`, `party-company-trust-group-detail-1440.png` (trusts leftovers pass, `trust-surfaces.spec.ts`, `TRUST_SHOTS`: a company's ownership tree with the trust it holds, its trustee and its beneficiaries recorded as a group beneath it; the trust screens above now read "controls the trust by other means" and cite ER-058)
- `party-risk-meter-390.png`, `party-risk-meter-1440.png`
- `party-risk-meter-detail-390.png`, `party-risk-meter-detail-1440.png`
- `queue-390.png`, `queue-1440.png`
- `queue-dense-390.png`, `queue-dense-1440.png`
- `queue-reassess-390.png`, `queue-reassess-1440.png` (country limits pass: a rating to assess again in the officer queue)
- `queue-reassess-detail-390.png`, `queue-reassess-detail-1440.png`
- `risk-reassess-390.png`, `risk-reassess-1440.png` (ratings pass: a business risk sign-off with no recorded country list, "Needs a new look", kept in force, question 355)
- `risk-reassess-detail-390.png`, `risk-reassess-detail-1440.png`
- `risk-country-limits-390.png`, `risk-country-limits-1440.png` (country limits pass: the business risk page's country suggestion with the list's date and limits)
- `risk-country-limits-detail-390.png`, `risk-country-limits-detail-1440.png`
- `report-390.png`, `report-1440.png`
- `report-copy-view-390.png`, `report-copy-view-1440.png`
- `report-filed-goaml-day-390.png`, `report-filed-goaml-day-1440.png`
- `reports-390.png`, `reports-1440.png`
- `reports-dense-390.png`, `reports-dense-1440.png`
- `retention-panel-390.png`, `retention-panel-1440.png`

### `csp-auditors`

- `console-match-review-390.png`, `console-match-review-1440.png`
- `console-matches-390.png`, `console-matches-1440.png`
- `console-party-390.png`, `console-party-1440.png`
- `engagement-name-refused-390.png`, `engagement-name-refused-1440.png`
- `provider-auditors-390.png`, `provider-auditors-1440.png`
- `provider-closed-390.png`, `provider-closed-1440.png`
- `provider-csp-390.png`, `provider-csp-1440.png`
- `provider-engagement-spine-390.png`, `provider-engagement-spine-1440.png`
- `provider-engagement-spine-detail-390.png`
- `provider-engagements-id-auditors-390.png`, `provider-engagements-id-auditors-1440.png`
- `provider-engagements-id-csp-390.png`, `provider-engagements-id-csp-1440.png`
- `provider-engagements-id-csp-owners-390.png`, `provider-engagements-id-csp-owners-1440.png`
- `provider-engagements-new-csp-390.png`, `provider-engagements-new-csp-1440.png`
- `provider-officer-auditors-390.png`, `provider-officer-auditors-1440.png`
- `provider-officer-csp-390.png`, `provider-officer-csp-1440.png`
- `provider-officer-id-auditors-390.png`, `provider-officer-id-auditors-1440.png`
- `provider-officer-id-auditors-reporting-390.png`, `provider-officer-id-auditors-reporting-1440.png`
- `provider-officer-id-auditors-risk-390.png`, `provider-officer-id-auditors-risk-1440.png`
- `provider-officer-id-csp-390.png`, `provider-officer-id-csp-1440.png`
- `provider-officer-id-csp-reporting-390.png`, `provider-officer-id-csp-reporting-1440.png`
- `provider-officer-id-csp-risk-390.png`, `provider-officer-id-csp-risk-1440.png`
- `provider-officer-id-trust-390.png`, `provider-officer-id-trust-1440.png` (trusts on every surface pass: the provider officer's file for a trust client, with the group of beneficiaries)
- `provider-officer-id-trust-detail-390.png`, `provider-officer-id-trust-detail-1440.png`
- `provider-engagement-trust-roles-390.png`, `provider-engagement-trust-roles-1440.png` (the engagement's add owner form offering trustee, settlor, beneficiary and protector)
- `provider-engagement-trust-roles-detail-390.png`, `provider-engagement-trust-roles-detail-1440.png`
- `provider-risk-meter-390.png`, `provider-risk-meter-1440.png`
- `provider-risk-meter-detail-390.png`, `provider-risk-meter-detail-1440.png`
- `staff-engagements-empty-390.png`, `staff-engagements-empty-1440.png`
- `staff-engagements-empty-detail-390.png`, `staff-engagements-empty-detail-1440.png`
- `engagements-reassess-390.png`, `engagements-reassess-1440.png` (country limits review: an engagement whose client rating needs a new assessment, on the provider officer's list)
- `engagements-reassess-detail-390.png`, `engagements-reassess-detail-1440.png`


### `desk`

- `console-queue-dense-390.png`, `console-queue-dense-1440.png`
- `console-views-390.png`, `console-views-1440.png`
- `console-waiting-on-client-390.png`, `console-waiting-on-client-1440.png`
- `deal-send-link-390.png`, `deal-send-link-1440.png`
- `decision-send-owner-link-ready-390.png`, `decision-send-owner-link-ready-1440.png`
- `desk-390.png`, `desk-1440.png`
- `desk-client-390.png`, `desk-client-1440.png`
- `desk-client-hand-off-notes-390.png`, `desk-client-hand-off-notes-1440.png`
- `desk-clients-390.png`, `desk-clients-1440.png`
- `desk-console-390.png`, `desk-console-1440.png`
- `desk-decides-dealer-match-call-390.png`, `desk-decides-dealer-match-call-1440.png` (desk decisions pass, `desk-decides`, `DESK_DECIDES_SHOTS`)
- `desk-decides-dealer-waiting-390.png`, `desk-decides-dealer-waiting-1440.png`
- `desk-console-sale-officer-check-390.png`, `desk-console-sale-officer-check-1440.png`, `desk-console-sale-officer-check-detail-390.png`, `desk-console-sale-officer-check-detail-1440.png` (leftovers pass, `desk-decides`, `DESK_DECIDES_SHOTS`: the client console's sale while the client's officer approval waits for the platform check)
- `desk-console-decision-raise-report-390.png`, `desk-console-decision-raise-report-1440.png`
- `desk-console-decision-raise-report-raise-390.png`, `desk-console-decision-raise-report-raise-1440.png`
- `desk-console-greeting-reports-ready-390.png`, `desk-console-greeting-reports-ready-1440.png`
- `desk-console-party-documents-390.png`, `desk-console-party-documents-1440.png`
- `desk-console-party-documents-funds-390.png`, `desk-console-party-documents-funds-1440.png`
- `desk-console-party-documents-raise-390.png`, `desk-console-party-documents-raise-1440.png`
- `desk-console-reused-390.png`, `desk-console-reused-1440.png`
- `desk-console-risk-empty-390.png`, `desk-console-risk-empty-1440.png`
- `desk-console-risk-filled-390.png`, `desk-console-risk-filled-1440.png`
- `desk-home-sectors-390.png`, `desk-home-sectors-1440.png` (sector pass, `sector-words`, `SECTOR_SHOTS`: each client card in its sector's colour and name)
- `desk-inspection-history-table-390.png`, `desk-inspection-history-table-1440.png`
- `desk-inspection-history-table-detail-390.png`, `desk-inspection-history-table-detail-1440.png`
- `desk-queue-390.png`, `desk-queue-1440.png`
- `desk-sector-dealer-decision-390.png`, `desk-sector-dealer-decision-1440.png`
- `desk-sector-dealer-match-new-call-390.png`, `desk-sector-dealer-match-new-call-1440.png`
- `desk-sector-provider-match-earlier-version-390.png`, `desk-sector-provider-match-earlier-version-1440.png`
- `desk-sector-provider-party-390.png`, `desk-sector-provider-party-1440.png`
- `new-deal-390.png`, `new-deal-1440.png`
- `queue-dense-390.png`, `queue-dense-1440.png`
- `queue-reassess-390.png`, `queue-reassess-1440.png` (ratings pass: a provider client's rating to assess again in the desk's client console queue, linked to the desk's party page)
- `queue-reassess-detail-390.png`, `queue-reassess-detail-1440.png`
- `party-reassess-390.png`, `party-reassess-1440.png` (ratings pass: the desk's shared party page for that client, "Needs a new assessment" beside the kept rating)
- `party-reassess-detail-390.png`, `party-reassess-detail-1440.png`
- `queue-cross-reassess-390.png`, `queue-cross-reassess-1440.png` (stale pass: the desk's cross-client queue, a rating to assess again at the dealer client, named by client and kind only)
- `queue-cross-reassess-detail-390.png`, `queue-cross-reassess-detail-1440.png`
- `dealer-party-reassess-390.png`, `dealer-party-reassess-1440.png` (stale pass: opened from that queue, the desk's shared party page for the dealer customer, "Needs a new assessment" beside the kept rating)
- `dealer-party-reassess-detail-390.png`, `dealer-party-reassess-detail-1440.png`
- `dealer-queue-reassess-390.png`, `dealer-queue-reassess-1440.png` (stale pass: the same customer's item in the dealer client's console queue, linked to that page)
- `dealer-queue-reassess-detail-390.png`, `dealer-queue-reassess-detail-1440.png`

### `developer`

- `file-spine-390.png`, `file-spine-1440.png`
- `home-projects-390.png`, `home-projects-1440.png`
- `projects-counts-390.png`, `projects-counts-1440.png`

### `doors`

- `coming-next-limited-390.png`, `coming-next-limited-1440.png`
- `contact-limited-390.png`, `contact-limited-1440.png`
- `deal-no-officer-agent-390.png`, `deal-no-officer-agent-1440.png`
- `deal-no-officer-owner-390.png`, `deal-no-officer-owner-1440.png`
- `deal-officer-check-owner-390.png`, `deal-officer-check-owner-1440.png`
- `invite-accept-limited-390.png`, `invite-accept-limited-1440.png`
- `invite-join-limited-390.png`, `invite-join-limited-1440.png`
- `invite-limited-390.png`, `invite-limited-1440.png`
- `link-created-expiry-390.png`, `link-created-expiry-1440.png` (doors pass, second round: the box shown right after a link is created names that link's own expiry; `ADDRESS_SHOTS=1` in `e2e/address.spec.ts`)

### `dpms`

- `record-sale-countries-390.png`, `record-sale-countries-1440.png`, `record-sale-countries-detail-390.png`, `record-sale-countries-detail-1440.png` (countries pass, `countries`, `COUNTRY_SHOTS`: the sale asks the customer's country of residence and nationality)
- `sale-officer-check-390.png`, `sale-officer-check-1440.png`, `sale-officer-check-detail-390.png`, `sale-officer-check-detail-1440.png` (leftovers pass, `desk-decides`, `DESK_DECIDES_SHOTS`: the sales desk's sale page while nobody may decide)
- `call-standing-customer-390.png`, `call-standing-customer-1440.png` (calls pass: "Needs a new call" with the earlier call on the customer file)
- `call-standing-customer-detail-390.png`, `call-standing-customer-detail-1440.png`
- `call-standing-supplier-390.png`, `call-standing-supplier-1440.png`
- `call-standing-supplier-detail-390.png`, `call-standing-supplier-detail-1440.png`
- `customer-matches-390.png`, `customer-matches-1440.png`
- `customer-matches-detail-390.png`, `customer-matches-detail-1440.png`
- `customer-risk-meter-390.png`, `customer-risk-meter-1440.png`
- `customer-risk-meter-detail-390.png`, `customer-risk-meter-detail-1440.png`
- `customer-trust-390.png`, `customer-trust-1440.png` (trusts on every surface pass: the dealer officer's file for a trust customer, each role in words and the group of beneficiaries)
- `customer-trust-detail-390.png`, `customer-trust-detail-1440.png`
- `dealer-390.png`, `dealer-1440.png`
- `dealer-customers-390.png`, `dealer-customers-1440.png`
- `dealer-officer-390.png`, `dealer-officer-1440.png`
- `dealer-officer-customers-390.png`, `dealer-officer-customers-1440.png`
- `dealer-officer-sales-id-390.png`, `dealer-officer-sales-id-1440.png`
- `dealer-officer-sales-id-officer-report-390.png`, `dealer-officer-sales-id-officer-report-1440.png`
- `dealer-officer-sales-waiting-390.png`, `dealer-officer-sales-waiting-1440.png`
- `dealer-officer-suppliers-390.png`, `dealer-officer-suppliers-1440.png`
- `dealer-officer-suppliers-id-390.png`, `dealer-officer-suppliers-id-1440.png`
- `dealer-officer-suppliers-id-supplier-documents-390.png`, `dealer-officer-suppliers-id-supplier-documents-1440.png`
- `dealer-officer-suppliers-id-supplier-requirements-390.png`, `dealer-officer-suppliers-id-supplier-requirements-1440.png`
- `dealer-sales-id-390.png`, `dealer-sales-id-1440.png`
- `dealer-sales-new-390.png`, `dealer-sales-new-1440.png`
- `match-review-390.png`, `match-review-1440.png`
- `sale-name-refused-390.png`, `sale-name-refused-1440.png`
- `supplier-matches-390.png`, `supplier-matches-1440.png`
- `supplier-matches-detail-390.png`, `supplier-matches-detail-1440.png`
- `supplier-risk-meter-390.png`, `supplier-risk-meter-1440.png`
- `supplier-risk-meter-detail-390.png`, `supplier-risk-meter-detail-1440.png`
- `supplier-spine-390.png`, `supplier-spine-1440.png`
- `supplier-spine-detail-390.png`, `supplier-spine-detail-1440.png`
- `queue-reassess-390.png`, `queue-reassess-1440.png` (country limits review: a customer whose rating needs a new assessment, in the dealer's customers to review)
- `queue-reassess-detail-390.png`, `queue-reassess-detail-1440.png`
- `suppliers-reassess-390.png`, `suppliers-reassess-1440.png` (ratings pass: a supplier whose rating needs a new assessment, in the supplier list)
- `suppliers-reassess-detail-390.png`, `suppliers-reassess-detail-1440.png`
- `supplier-reassess-390.png`, `supplier-reassess-1440.png` (ratings pass: the supplier file's meter, "Needs a new assessment")
- `supplier-reassess-detail-390.png`, `supplier-reassess-detail-1440.png`

### `files`

- `console-parties-id-buyer-file-390.png`, `console-parties-id-buyer-file-1440.png`
- `developer-390.png`, `developer-1440.png`
- `developer-brokers-390.png`, `developer-brokers-1440.png`
- `developer-files-id-390.png`, `developer-files-id-1440.png`
- `developer-projects-390.png`, `developer-projects-1440.png`
- `developer-search-empty-390.png`, `developer-search-empty-1440.png`
- `developer-settings-390.png`, `developer-settings-1440.png`
- `developer-verify-390.png`, `developer-verify-1440.png`
- `developer-verify-refused-390.png`, `developer-verify-refused-1440.png`
- `developer-verify-verified-390.png`, `developer-verify-verified-1440.png`
- `f-error-390.png`, `f-error-1440.png`
- `f-file-number-390.png`, `f-file-number-1440.png`
- `f-unknown-390.png`, `f-unknown-1440.png`

### `hardening`

- `desk-legal-hold-390.png`, `desk-legal-hold-1440.png`
- `developer-checks-confirmed-390.png`, `developer-checks-confirmed-1440.png`
- `developer-checks-waiting-390.png`, `developer-checks-waiting-1440.png`

### `inspection`

- `history-empty-390.png`, `history-empty-1440.png`
- `history-empty-detail-390.png`, `history-empty-detail-1440.png`
- `inspection-empty-390.png`, `inspection-empty-1440.png`
- `inspection-empty-exported-packs-390.png`, `inspection-empty-exported-packs-1440.png`
- `inspection-empty-what-a-pack-holds-390.png`, `inspection-empty-what-a-pack-holds-1440.png`
- `inspection-filled-390.png`, `inspection-filled-1440.png`
- `inspection-filled-exported-packs-390.png`, `inspection-filled-exported-packs-1440.png`
- `inspection-filled-what-a-pack-holds-390.png`, `inspection-filled-what-a-pack-holds-1440.png`
- `inspection-history-dense-390.png`, `inspection-history-dense-1440.png`
- `inspection-history-dense-detail-390.png`, `inspection-history-dense-detail-1440.png`
- `inspection-owner-390.png`, `inspection-owner-1440.png`
- `inspection-pack-390.png`, `inspection-pack-1440.png`
- `inspection-pack-inspection-access-390.png`, `inspection-pack-inspection-access-1440.png`
- `inspection-pack-inspection-integrity-390.png`, `inspection-pack-inspection-integrity-1440.png`
- `owner-export-390.png`, `owner-export-1440.png`

### `link`

- `link-identity-countries-390.png`, `link-identity-countries-1440.png`, `link-owner-form-countries-390.png`, `link-owner-form-countries-1440.png` (countries pass, `countries`, `COUNTRY_SHOTS`: a company's link asks where it is based on the identity step, and where an owner lives and a person owner's nationality)
- `dealer-consent-390.png`, `dealer-consent-1440.png`, `dealer-funds-390.png`, `dealer-funds-1440.png`, `dealer-identity-390.png`, `dealer-identity-1440.png`, `dealer-welcome-390.png`, `dealer-welcome-1440.png` (sector pass, `sector-words`, `SECTOR_SHOTS`: a dealer's customer on the shared link, in the dealer's words and saffron)
- `footer-runs-on-390.png`, `footer-runs-on-1440.png`
- `link-consent-390.png`, `link-consent-1440.png`
- `link-consent-missing-390.png`, `link-consent-missing-1440.png`
- `link-done-390.png`, `link-done-1440.png`
- `link-funds-empty-390.png`, `link-funds-empty-1440.png`
- `link-funds-form-390.png`, `link-funds-form-1440.png`
- `link-funds-listed-390.png`, `link-funds-listed-1440.png`
- `link-identity-390.png`, `link-identity-1440.png`
- `link-identity-passed-390.png`, `link-identity-passed-1440.png`
- `link-identity-retry-390.png`, `link-identity-retry-1440.png`
- `link-owner-form-errors-390.png`, `link-owner-form-errors-1440.png`
- `link-owners-empty-390.png`, `link-owners-empty-1440.png`
- `link-owners-listed-390.png`, `link-owners-listed-1440.png`
- `link-review-390.png`, `link-review-1440.png`
- `link-unavailable-390.png`, `link-unavailable-1440.png`
- `link-welcome-390.png`, `link-welcome-1440.png`
- `link-welcome-owner-390.png`, `link-welcome-owner-1440.png` (sector link timing pass, `buyer-time`, `LINK_TIME_SCREENS`: an owner a company named, on their own link, told "about 6 minutes")
- `link-trust-welcome-390.png`, `link-trust-welcome-1440.png`, `link-trust-owners-390.png`, `link-trust-owners-1440.png` (trusts pass, `buyer-time`, `LINK_TIME_SCREENS`: a trust's own link, its welcome told "about 15 minutes" with "Confirm the trust" and "Tell us who is behind the trust", and its owners step with a trustee and a settlor by role, each with their own link, and the beneficiaries recorded as a group)
- `link-identity-country-missing-390.png`, `link-identity-country-missing-1440.png` (parity pass, `parity`, `PARITY_SHOTS`: a company with no country on record refused at its identity step in local mode, as in production, and pointed to "Where the company is based" on the same screen)
- `status-page-390.png`, `status-page-1440.png`

### `m1`

- `design-en-390.png`, `design-en-1440.png`
- `design-en-1440-shell-collapsed.png`
- `design-en-390-rail-sheet.png`
- `design-match-states-390.png`, `design-match-states-1440.png`
- `design-ring-not-needed-390.png`, `design-ring-not-needed-1440.png`
- `design-logo-390.png`, `design-logo-1440.png`
- `design-index-tabs-390.png`, `design-index-tabs-1440.png`
- `design-developer-portal-390.png`, `design-developer-portal-1440.png`
- `design-shell-summary-390.png`, `design-shell-summary-1440.png`
- `design-wizard-stepper-390.png`, `design-wizard-stepper-1440.png`
- `design-upload-image-390.png`, `design-upload-image-1440.png`
- `design-record-kinds-390.png`, `design-record-kinds-1440.png`
- `design-card-states-390.png`, `design-card-states-1440.png`
- `design-buyer-footer-390.png`, `design-buyer-footer-1440.png` (copy pass, 11 December 2026: the buyer flow section of `/design`, its sample now drawing the link's own footer, "Runs on identlayer", in place of "Verified with identlayer"; `catalogue.spec.ts`, `CATALOGUE_SHOTS=1`, the `#buyer` section only)
- `design-risk-meter-states-390.png`, `design-risk-meter-states-1440.png`

### `m2`

- `admin-home-390.png`, `admin-home-1440.png`
- `billing-390.png`, `billing-1440.png`
- `buyer-link-390.png`, `buyer-link-1440.png`
- `console-home-390.png`, `console-home-1440.png`
- `console-not-for-you-390.png`, `console-not-for-you-1440.png`
- `desk-home-390.png`, `desk-home-1440.png`
- `developer-home-390.png`, `developer-home-1440.png`
- `marketing-home-390.png`, `marketing-home-1440.png`
- `not-found-390.png`, `not-found-1440.png`
- `sign-in-390.png`, `sign-in-1440.png`
- `status-390.png`, `status-1440.png`
- `workspace-home-390.png`, `workspace-home-1440.png`

### `not-found`

- `address-not-readable-390.png`, `address-not-readable-1440.png`
- `address-not-readable-signed-in-390.png`, `address-not-readable-signed-in-1440.png`
- `admin-record-390.png`, `admin-record-1440.png`
- `console-390.png`, `console-1440.png`
- `desk-390.png`, `desk-1440.png`
- `site-390.png`, `site-1440.png`
- `site-signed-in-390.png`, `site-signed-in-1440.png`
- `workspace-390.png`, `workspace-1440.png`

### `programme`

- `policies-390.png`, `policies-1440.png`
- `policies-dense-390.png`, `policies-dense-1440.png`
- `policies-dense-detail-390.png`, `policies-dense-detail-1440.png`
- `policies-empty-390.png`, `policies-empty-1440.png`
- `policies-empty-policy-register-390.png`, `policies-empty-policy-register-1440.png`
- `policies-filled-390.png`, `policies-filled-1440.png`
- `policies-filled-policy-register-390.png`, `policies-filled-policy-register-1440.png`
- `policies-topic-390.png`, `policies-topic-1440.png`
- `policies-topic-policy-versions-390.png`, `policies-topic-policy-versions-1440.png`
- `policy-versions-empty-390.png`, `policy-versions-empty-1440.png`
- `policy-versions-empty-detail-390.png`, `policy-versions-empty-detail-1440.png`
- `risk-390.png`, `risk-1440.png`
- `risk-empty-390.png`, `risk-empty-1440.png`
- `risk-empty-builder-390.png`, `risk-empty-builder-1440.png`
- `risk-filled-390.png`, `risk-filled-1440.png`
- `risk-filled-builder-390.png`, `risk-filled-builder-1440.png`
- `risk-versions-2-390.png`, `risk-versions-2-1440.png`
- `risk-versions-dense-390.png`, `risk-versions-dense-1440.png`
- `risk-versions-dense-detail-390.png`, `risk-versions-dense-detail-1440.png`
- `training-390.png`, `training-1440.png`
- `training-course-390.png`, `training-course-1440.png`
- `training-course-course-people-390.png`, `training-course-course-people-1440.png`
- `training-courses-empty-390.png`, `training-courses-empty-1440.png`
- `training-courses-empty-detail-390.png`, `training-courses-empty-detail-1440.png`
- `training-dense-390.png`, `training-dense-1440.png`
- `training-dense-detail-390.png`, `training-dense-detail-1440.png`
- `training-empty-390.png`, `training-empty-1440.png`
- `training-empty-courses-390.png`, `training-empty-courses-1440.png`
- `training-empty-training-team-390.png`, `training-empty-training-team-1440.png`
- `training-filled-390.png`, `training-filled-1440.png`
- `training-filled-training-courses-390.png`, `training-filled-training-courses-1440.png`
- `training-filled-training-team-390.png`, `training-filled-training-team-1440.png`

### `reuse`

- `console-reused-390.png`, `console-reused-1440.png`
- `l-token-390.png`, `l-token-1440.png`
- `l-token-consent-390.png`, `l-token-consent-1440.png`
- `l-token-consent-missing-390.png`, `l-token-consent-missing-1440.png`
- `l-token-done-390.png`, `l-token-done-1440.png`
- `l-token-shared-390.png`, `l-token-shared-1440.png`

### `site-sectors`

- `auditors-and-accountants-390.png`, `auditors-and-accountants-1440.png`
- `auditors-and-accountants-guide-link-390.png`, `auditors-and-accountants-guide-link-1440.png`
- `coming-next-390.png`, `coming-next-1440.png`
- `corporate-service-providers-390.png`, `corporate-service-providers-1440.png`
- `corporate-service-providers-guide-link-390.png`, `corporate-service-providers-guide-link-1440.png`
- `corporate-service-providers-nominees-390.png`, `corporate-service-providers-nominees-1440.png`
- `corporate-service-providers-trusts-390.png`, `corporate-service-providers-trusts-1440.png`
- `global-error-390.png`, `global-error-1440.png`
- `home-sectors-390.png`, `home-sectors-1440.png`
- `home-sectors-detail-390.png`, `home-sectors-detail-1440.png`
- `inspection-390.png`, `inspection-1440.png`
- `nav-sectors-390.png`, `nav-sectors-1440.png`
- `precious-metals-and-stones-390.png`, `precious-metals-and-stones-1440.png`
- `precious-metals-and-stones-gold-390.png`, `precious-metals-and-stones-gold-1440.png`
- `precious-metals-and-stones-guide-link-390.png`, `precious-metals-and-stones-guide-link-1440.png`
- `precious-metals-and-stones-parties-390.png`, `precious-metals-and-stones-parties-1440.png`
- `security-390.png`, `security-1440.png`

### `site-v2`

- `about-390.png`, `about-1440.png`
- `coming-next-390.png`, `coming-next-1440.png`
- `contact-390.png`, `contact-1440.png`
- `guides-390.png`, `guides-1440.png`
- `guides-accountants-in-scope-390.png`, `guides-accountants-in-scope-1440.png`
- `guides-accountants-in-scope-drawing-390.png`, `guides-accountants-in-scope-drawing-1440.png`
- `guides-beneficial-owners-25-percent-390.png`, `guides-beneficial-owners-25-percent-1440.png`
- `guides-company-service-providers-in-scope-390.png`, `guides-company-service-providers-in-scope-1440.png`
- `guides-company-service-providers-in-scope-drawing-390.png`, `guides-company-service-providers-in-scope-drawing-1440.png`
- `guides-dealer-report-55000-dirhams-390.png`, `guides-dealer-report-55000-dirhams-1440.png`
- `guides-dealer-report-55000-dirhams-drawing-390.png`, `guides-dealer-report-55000-dirhams-drawing-1440.png`
- `guides-enhanced-checks-high-risk-countries-390.png`, `guides-enhanced-checks-high-risk-countries-1440.png`
- `guides-enhanced-checks-high-risk-countries-drawing-390.png`, `guides-enhanced-checks-high-risk-countries-drawing-1440.png`
- `guides-politically-exposed-persons-390.png`, `guides-politically-exposed-persons-1440.png`
- `guides-politically-exposed-persons-drawing-390.png`, `guides-politically-exposed-persons-drawing-1440.png`
- `guides-real-estate-activity-report-390.png`, `guides-real-estate-activity-report-1440.png`
- `guides-record-keeping-five-years-390.png`, `guides-record-keeping-five-years-1440.png`
- `guides-sanctions-screening-390.png`, `guides-sanctions-screening-1440.png`
- `guides-source-of-funds-390.png`, `guides-source-of-funds-1440.png`
- `guides-str-and-sar-390.png`, `guides-str-and-sar-1440.png`
- `guides-str-and-sar-drawing-390.png`, `guides-str-and-sar-drawing-1440.png`
- `guides-tipping-off-390.png`, `guides-tipping-off-1440.png`
- `guides-tipping-off-drawing-390.png`, `guides-tipping-off-drawing-1440.png`
- `guides-who-supervises-real-estate-brokers-390.png`, `guides-who-supervises-real-estate-brokers-1440.png`
- `home-390.png`, `home-1440.png`
- `home-film-390.png`, `home-film-1440.png`
- `home-owners-390.png`, `home-owners-1440.png`
- `home-readers-390.png`, `home-readers-1440.png`
- `home-record-390.png`, `home-record-1440.png`
- `how-it-works-390.png`, `how-it-works-1440.png`
- `how-new-deal-wizard-390.png`, `how-new-deal-wizard-1440.png`
- `how-new-deal-wizard-detail-390.png`, `how-new-deal-wizard-detail-1440.png`
- `inspection-390.png`, `inspection-1440.png`
- `inspection-record-390.png`, `inspection-record-1440.png`
- `not-found-390.png`, `not-found-1440.png`
- `pricing-390.png`, `pricing-1440.png`
- `privacy-390.png`, `privacy-1440.png`
- `real-estate-390.png`, `real-estate-1440.png`
- `real-estate-buyer-390.png`, `real-estate-buyer-1440.png`
- `real-estate-guide-links-390.png`, `real-estate-guide-links-1440.png`
- `real-estate-report-guides-390.png`, `real-estate-report-guides-1440.png`
- `real-estate-report-guides-detail-390.png`, `real-estate-report-guides-detail-1440.png`
- `security-390.png`, `security-1440.png`
- `site-error-390.png`, `site-error-1440.png`
- `site-layout-error-390.png`, `site-layout-error-1440.png`
- `terms-390.png`, `terms-1440.png`

### `site-v2/og`

- `og-about.png`
- `og-auditors-and-accountants.png`
- `og-coming-next.png`
- `og-contact.png`
- `og-corporate-service-providers.png`
- `og-guides-accountants-in-scope.png`
- `og-guides-beneficial-owners-25-percent.png`
- `og-guides-company-service-providers-in-scope.png`
- `og-guides-dealer-report-55000-dirhams.png`
- `og-guides-enhanced-checks-high-risk-countries.png`
- `og-guides-politically-exposed-persons.png`
- `og-guides-real-estate-activity-report.png`
- `og-guides-record-keeping-five-years.png`
- `og-guides-sanctions-screening.png`
- `og-guides-source-of-funds.png`
- `og-guides-str-and-sar.png`
- `og-guides-tipping-off.png`
- `og-guides-who-supervises-real-estate-brokers.png`
- `og-guides.png`
- `og-how-it-works.png`
- `og-inspection.png`
- `og-precious-metals-and-stones.png`
- `og-pricing.png`
- `og-privacy.png`
- `og-real-estate.png`
- `og-security.png`
- `og-terms.png`

### `site-v2/seo`

- `contact-390.png`, `contact-1440.png`
- `guides-source-of-funds-390.png`, `guides-source-of-funds-1440.png`
- `privacy-390.png`, `privacy-1440.png`
- `real-estate-390.png`, `real-estate-1440.png`

### `spacing`

- `console-home-390.png`, `console-home-1440.png`
- `deal-search-390.png`, `deal-search-1440.png`
- `developer-file-search-390.png`, `developer-file-search-1440.png`
- `party-search-390.png`, `party-search-1440.png`
- `red-flag-picker-search-390.png`, `red-flag-picker-search-1440.png`
- `status-390.png`, `status-1440.png`

### `surfaces`

- `admin-home-390.png`, `admin-home-1440.png`
- `desk-queue-selected-390.png`, `desk-queue-selected-1440.png`
- `error-page-390.png`, `error-page-1440.png`
- `global-error-page-390.png`, `global-error-page-1440.png`
- `matches-selected-390.png`, `matches-selected-1440.png`
- `queue-selected-390.png`, `queue-selected-1440.png`
- `sign-in-390.png`, `sign-in-1440.png`

### `sumsub`

- `monitoring-alerts-390.png`, `monitoring-alerts-1440.png`
- `provider-panel-390.png`, `provider-panel-1440.png`

### `team`

- `desk-officer-not-recorded-390.png`, `desk-officer-not-recorded-1440.png`, `desk-officer-not-recorded-detail-390.png`, `desk-officer-not-recorded-detail-1440.png`, `desk-officer-waiting-390.png`, `desk-officer-waiting-1440.png`, `desk-officer-waiting-detail-390.png`, `desk-officer-waiting-detail-1440.png` (leftovers pass, `desk-decides`, `DESK_DECIDES_SHOTS`: the dealer owner's managed desk officer section before and after the upload)
- `admin-billing-events-390.png`, `admin-billing-events-1440.png`
- `billing-open-checkout-390.png`, `billing-open-checkout-1440.png`
- `invite-join-390.png`, `invite-join-1440.png`
- `invite-withdrawn-390.png`, `invite-withdrawn-1440.png`
- `team-invitations-390.png`, `team-invitations-1440.png`
- `team-resend-390.png`, `team-resend-1440.png`

### `workspace`

- `add-party-countries-390.png`, `add-party-countries-1440.png`, `add-party-countries-detail-390.png`, `add-party-countries-detail-1440.png`, `new-deal-parties-countries-390.png`, `new-deal-parties-countries-1440.png`, `new-deal-parties-countries-detail-390.png`, `new-deal-parties-countries-detail-1440.png` (countries pass, `countries`, `COUNTRY_SHOTS`: Add a party and the new-deal wizard ask the country of residence and a person's nationality)
- `deal-390.png`, `deal-1440.png`
- `deal-expected-methods-390.png`, `deal-expected-methods-1440.png`
- `deal-viewer-390.png`, `deal-viewer-1440.png`
- `deals-390.png`, `deals-1440.png`
- `deals-empty-search-390.png`, `deals-empty-search-1440.png`
- `deals-new-390.png`, `deals-new-1440.png`
- `home-390.png`, `home-1440.png`
- `new-deal-name-refused-390.png`, `new-deal-name-refused-1440.png`
- `new-deal-parties-390.png`, `new-deal-parties-1440.png`
- `new-deal-payment-390.png`, `new-deal-payment-1440.png`
- `new-deal-property-390.png`, `new-deal-property-1440.png`
- `new-deal-review-390.png`, `new-deal-review-1440.png`
- `parties-390.png`, `parties-1440.png`
- `party-390.png`, `party-1440.png`
- `party-identity-not-confirmed-390.png`, `party-identity-not-confirmed-1440.png`
- `settings-390.png`, `settings-1440.png`
- `team-390.png`, `team-1440.png`

### `workspace-settings`

- `admin-approvals-desk-officer-390.png`, `admin-approvals-desk-officer-1440.png`, `admin-approvals-desk-officer-detail-390.png`, `admin-approvals-desk-officer-detail-1440.png` (leftovers pass, `desk-decides`, `DESK_DECIDES_SHOTS`: the platform's check of an outsourced desk officer replacing an approved officer)
- `admin-create-organisation-390.png`, `admin-create-organisation-1440.png`
- `admin-desks-390.png`, `admin-desks-1440.png`
- `admin-operator-390.png`, `admin-operator-1440.png`
- `buyer-link-logo-390.png`, `buyer-link-logo-1440.png`
- `deals-cards-390.png`, `deals-cards-1440.png`
- `deals-table-390.png`, `deals-table-1440.png`
- `developer-settings-390.png`, `developer-settings-1440.png`
- `red-flag-picker-390.png`, `red-flag-picker-1440.png`
- `settings-390.png`, `settings-1440.png`
- `sign-up-390.png`, `sign-up-1440.png`
