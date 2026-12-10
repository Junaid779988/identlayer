# Screenshots

Filed by surface, not by milestone: one folder per surface of the app, each screen saved as `<name>-390.png` and `<name>-1440.png` (device scale factor 2, under 1.5 MB, English only). Brief 6.12 asks for `docs/screens/<milestone>/`; only M1 and M2 were filed that way. Why the build departed from it is in `docs/ARCHITECTURE.md` ("Screenshots") and `docs/STATUS.md` ("Screenshots"); the owner has not signed off yet (open question 217 in `docs/OPEN_QUESTIONS.md`).

A retake replaces a file in place, so each folder holds the latest of each screen once. Which pass took or retook a file is in `docs/CHANGELOG.md`, which names the files each pass saved.

## Folders and the milestones they evidence

Milestones are those of brief section 18, as `docs/STATUS.md` ("Milestones") states them. M0 (the map) and M15 (a written comparison) have no screens. M11 (Arabic) was dropped by the owner's decision of 9 December 2026. No `m3` to `m5` folder was ever made; those milestones are evidenced by the surface folders below.

| Folder | Milestone it evidences | What it holds |
|---|---|---|
| `m1` | M1. Core and design foundation | The `/design` style guide, the shell with the rail collapsed and the phone rail sheet, and the risk meter states (risk pass). |
| `m2` | M2. Data and access | Each surface's home behind sign-in (marketing, sign-in, buyer link, workspace, console, developer, desk, admin, billing, status), the "not for you" page and the 404, as first built. |
| `link` | M3. Buyer and seller link | Every step of the party link: welcome, consent, identity (passed and retry), source of funds, owners, review, done, unavailable, the status page and the "verified with" footer. |
| `sumsub` | M3 (verification), shown on M4's console | The party's identity provider section and the monitoring alerts (Sumsub screens pass). The local demo uses the simulator. |
| `console` | M4. Compliance console | Home and its views, queue, matches, parties and party, decision (deal) page, reports, the copy view, the goAML filing day, monitoring, audit with emergency access, dense mode, the retention panel, the risk meter; also the admin usage chart and billing with a subscription on record (M6). `PAIRS.md` names the two phone-only screens and their 1440 counterpart. |
| `workspace` | M4. Brokerage workspace | The agent's home, deals, the four-step new deal wizard, a deal (with expected payment methods, as a viewer, not available), parties, settings and team. |
| `workspace-settings` | M4 and M6 (workspace pass) | Deals as cards and as a table, workspace settings, the buyer link with a logo, sign-up, developer settings, the red flag picker; admin: create an organisation, desks (M9), the operator queue. |
| `files` | M5. Buyer files and the developer portal | The buyer file on the console, the developer portal (home, brokers, projects, a file, a file not available, search, settings), the public file check (verified and refused), and the public file pages (`f-*`). |
| `developer` | M5. Developer portal | The file spine on a shared file, the project cards with files this month, the project counts. |
| `account` | M6. Launch (accounts) | Sign-in, sign-up, the second factor screens, onboarding with the officer approval, plan and team, a paused organisation, billing; the platform admin (approvals, lists, packs, plans, usage, organisation) and emergency access (brief 5, outside the milestones); the desk's home, client and queue as first built (M9). |
| `billing-hardening` | M6. Launch (billing) | Billing with the portal closed, sign-up with a developer chosen, the pricing plans. |
| `team` | M6. Launch (team) | The join page, a withdrawn invitation, the team's invitations and resend, an open checkout, unmatched billing events. |
| `site-v2` | M6. Launch (marketing site) | Every marketing address at 390 and 1440, the ten guides and their drawings; `og/` holds the social share images; `seo/` holds four pages (contact, a guide, privacy, real estate) at both widths, which no spec in `e2e` writes and no changelog entry names. |
| `site-sectors` | M6. Launch (marketing site), sector pages for M12 and M13 | The three sector pages beside real estate, coming next, the sectors list and phone menu, security, inspection, the home's sectors and the global error page. |
| `inspection` | M7. Inspection pack | The pack page empty and filled, what a pack holds, exported packs and their history, the pack preview with integrity and access, the owner's view and export, and the history as a dense table (lists pass). |
| `programme` | M8. Compliance programme | Business risk assessment (builder, versions), policies (register, versions), training (courses, team), each empty and filled; the register, the team and the versions as dense tables, and the course and policy version empty states with their jump buttons (lists pass, `LISTS_SHOTS=1` in `dense-lists.spec.ts`). |
| `desk` | M9. Managed service desk | The desk, its clients, queue and hand-off notes, and the client console (decisions, raising a report, documents, reused identities, risk, the greeting and "Reports ready", views, dense mode, new deal and links). |
| `hardening` | M5 and M9 (platform hardening pass) | The developer's checks waiting and confirmed, and the desk's legal hold panel. |
| `reuse` | M10. Reusable identity | The buyer's reuse step in all its states and the console's reused identities. |
| `dpms` | M12. Dealer workspace | The dealer's home, customers, sales and new sale, and the officer's customers, sales (waiting, report), suppliers (documents, requirements, spine, screening matches and the supplier risk meter, sumsub pass) and the customer risk meter. |
| `csp-auditors` | M13. Corporate service providers and auditors | Provider homes (open and closed), engagements (new, a file, owners, the staff spine, the staff list empty with "Open engagement", lists pass), the officer's list and file (reporting, risk, the risk meter). |
| `api` | M14. Public API and webhooks | API settings (keys, webhooks, recent calls, read only, empty states) and the API reference (an operation, the webhooks section). |
| `not-found` | No single milestone: every surface (record-level gaps pass) | The framed 404 inside each surface (console, desk, workspace, admin record), the site's 404 signed out and in, and an address that cannot be read. |

## How they are taken

- `e2e/gallery.spec.ts` (`GALLERY=empty`, `filled` or `recent`) writes the M7 to M14 surfaces and the later ones it lists to `docs/screens/<surface>/`.
- The surface specs write their own folders behind a switch named at the top of each file, for example `RISK_SHOTS=1` (`risk-meter.spec.ts`), `PARITY_SHOTS=1` (`surface-parity.spec.ts`), `CONSOLE_VIEWS_SHOTS=1` and `CONSOLE_SHOTS=1` (console views and dense mode), `LISTS_SHOTS=1` (`dense-lists.spec.ts`).
- A key screen is the whole window at 390 by 844 or 1440 by 900 CSS px, device scale factor 2, shell included. A shot of one card or section alone is an extra detail, named `<name>-detail-<width>.png`, beside its key screen (polish pass, `e2e/key-screen.ts`). The helper sets the card's section heading just under the top bar and fails a key screen with no rail or top bar in the window, or with a heading cut at the top (polish review). Retaken that way: `console/party-risk-meter` and `decision-risk-meter`, `dpms/customer-risk-meter`, `supplier-risk-meter`, `supplier-matches` and `supplier-spine`, `csp-auditors/provider-risk-meter`, `api/keys-empty` and `webhooks-empty`, `inspection/history-empty`. Layout polish pass (10 December 2026): the rest were retaken the same way, each with its `-detail`: the dense tables, `programme/training-courses-empty` and `policy-versions-empty` and `csp-auditors/staff-engagements-empty` (`dense-lists.spec.ts`), `csp-auditors/provider-engagement-spine` at 390 and the two `site-v2` sections `how-new-deal-wizard` and `real-estate-report-guides` (`surface-parity.spec.ts`), `site-sectors/home-sectors` (`site.spec.ts`), `billing-hardening/pricing-plans` (`billing.spec.ts`, whose shots are now 390 by 844 and scale 2). `m1/design-risk-meter-states` is a section of the `/design` style guide and stays one.
- `e2e/screens.spec.ts` writes its list of pages to `docs/screens/$MILESTONE/` (default `m2`).
- `e2e/workspace-settings.spec.ts` (`SHOTS=1`) takes its full pages at device scale factor 2 since the polish review (they were at 1), each checked for size and width.
- `e2e/polish.spec.ts` (`POLISH_SHOTS=1`) writes the inspection history as a dense table on the console and the desk (`console/inspection-history-table` and `desk/desk-inspection-history-table`, each a key screen with its `-detail`).

## Icon strokes

Icons moved to brief 6.9 (Lucide at stroke 1.75, 20 px, 16 px only beside dense text) in the polish pass, after most screens were taken. The layout polish pass retook every folder a spec can still write on a production build in local mode: the gallery's three runs (`GALLERY=empty`, `filled`, `recent`) and the programme pages (`PROGRAMME_SCREENS`), and the shot switches of the surface specs named above and in `docs/CHANGELOG.md` ("Layout polish"). A file whose date is older than `packages/ui/src/icons.ts` may still show the old 16 px marks at stroke 2 or 2.5; the changelog entry lists the folders that kept such files and why (no spec writes them, or they record a milestone as first built: `m1`, `m2`).
