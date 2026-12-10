# Status

Where the platform stands on 10 December 2026, for the owner. The detail is in `docs/CHANGELOG.md`, `docs/APP_GUIDE.md` and `docs/SUPABASE.md`. Numbers in brackets are questions in `docs/OPEN_QUESTIONS.md`.

## Milestones

| Milestone | State | Notes |
|---|---|---|
| M0. Map | Built (documents) | Regulatory map (2,214 requirements, every one sourced), open questions, schema proposal, design tokens, the two check scripts. |
| M1. Core and design foundation | Built | Sector pack interface, `ae.real_estate`, the engine, shared modules, `packages/ui`, `/design`. |
| M2. Data and access | Built | 21 migrations, row-level security, append-only evidence, roles, second factor, the local demo seed. Not yet run on a hosted Supabase project. |
| M3. Buyer link and verification | Built | The link flow, source of funds, uploads and screening. Identity checks run on the simulator until Sumsub keys are given. |
| M4. Console and brokerage workspace | Built | Queue, matches, risk, decisions, report drafts with deadlines from the pack (or "Deadline not confirmed"), the agent screens. |
| M5. Files and the developer portal | Built | Buyer file PDF and web view, consented sharing, the developer portal, the access log, the public file check. |
| M6. Launch | Built, with seams | Marketing site, sign-up, onboarding with the officer approval upload, admin, offline demo. Stripe checkout is closed until prices are set; Supabase Auth is tested only against a stand-in. |
| M7. Inspection pack | Built | ZIP with manifest and PDF index, including reads made under emergency access. |
| M8. Compliance programme | Built | Business risk assessment, policies, training. Review and training intervals are the officer's dates, not rules (69, 70). |
| M9. Managed service desk | Built | The desk, its queue and the full client console. No service level targets set (73). |
| M10. Reusable identity | Built behind a flag | `IDENTLAYER_FLAG_REUSABLE_IDENTITY=demo`, demo organisations only. Waits on the Sumsub contract and endpoints (21, 80, 81) and legal review of the consent (82). |
| M11. Arabic for the console | Not built, dropped | Owner decision of 9 December 2026: English only. |
| M12. Dealer workspace | Built, demo organisations only | Opens only for demo organisations until the dealer questions (40 to 46, 86, 87) are answered. |
| M13. Corporate service providers and auditors | Built, demo organisations only | Same gate. Questions 36 to 39 and 47 to 51, 88. |
| M14. Public API and webhooks | Built, local mode only | In supabase mode every API call answers 503 until the API's tables are decided (75). Nothing calls the webhook job on a schedule (74). |
| M15. First non-UAE pack | Documentation only | `docs/M15_COMPARISON.md` ranks Saudi Arabia first and Kuwait second. No pack until questions 89 to 96 are answered from primary texts. |

Also built outside the milestones: emergency access for platform staff (brief section 5), with one live grant per person and organisation enforced in the database, and every read shown to the organisation's owner and officers.

## Waiting on the owner

Keys and accounts:
- A hosted Supabase project, and its region (19, 20). Then the settings in `docs/SUPABASE.md` ("Setting up a project"). Check that the `btree_gist` extension can be created (113).
- Sumsub: app token, secret, level names, webhook secret, and what the contract allows (21, 22). Unit costs for the admin usage page (61).
- Resend: API key and the sending address. Where walkthrough requests should go (66).
- Stripe: account and keys.

Prices:
- Every plan price is unset (`src/config/plans.ts`), so pricing shows "Price not set" and checkout is closed.

Hosting and company:
- Domain, hosting and where data is held.
- Company legal name, address, licence and governing law for the privacy notice and terms, and a lawyer's review of both (65). Legal review of the link consent (52) and the reuse consent (82).
- A trademark search for the name and logo.

Policy questions that change what the app does:
- Emergency access: how long a grant may last, whether someone must approve it, whether the organisation is told, what may be read, who may end it early (106 to 110). Whether the list of reads on the audit page may be shortened (119).
- Sign-in: invited officers and passwords (112), a sole owner who loses their authenticator app (102), reset timing (103), people in more than one organisation (104), reading `auth.users` on the hosted project (111).
- The operator queue: who works it and whether anyone is told of a new task (114; the screen is `/admin/operator`), and how long to retry (115).
- Regulatory gaps the sources do not settle, among them the REAR deadline (4), linked cash payments (3), goAML schema and fields (9, 10), the high-risk country list (12), the dealer report deadline (40). The app shows "Deadline not confirmed" where a source is missing.
- Whether every officer of a managed desk may read the desk's report lines, or only the client's named officer (101). Today only the app keeps them apart; the database lets every desk officer read them.
- Owner may draft reports or only read them (97). Agents' view of checks (M2 entry in the changelog).

## How to run it

- Install once: `pnpm install`.
- Local demo: `pnpm dev`, then open `/sign-in` and pick a demo person. Data lives in `apps/compliance/.data`; `pnpm --filter @identlayer/compliance seed:reset` starts again. `IDENTLAYER_SEED_DESK_DEMO=1` adds the managed desk demo; `IDENTLAYER_SEED_OPERATOR_DEMO=1` adds two operator queue tasks.
- Checks: `pnpm check` (contrast, regulatory map, typecheck, every unit test).
- Database tests: `scripts/db-test.sh` (needs Postgres 16 installed; starts and stops its own server).
- Production build: `pnpm --filter @identlayer/compliance build`, then `next start`.
- End-to-end tests: one Playwright project per surface, each on its own port and data directory; the command for each is at the top of its file in `apps/compliance/e2e`.
- Supabase mode: set `IDENTLAYER_DATA_MODE=supabase` and the settings in `docs/SUPABASE.md`. Without them every signed-in page fails closed.

## Not done, still buildable

- Work through the desk (`throughDesk`) holds its transaction open while it calls the screening provider and puts files in storage. In local mode that holds every other write; in supabase mode it holds a connection. A refused desk line leaves a stored file with no row.
- Local mode transactions: a transaction whose final file write fails puts memory back after other writers may have gone on, so their rows go too. Reads are not held, and a nested call has no savepoint. The API key and webhook file is outside them.
- The fake accounts backend (tests and the supabase-mode e2e stand-in) lets two sign-ups with the same email at the same moment both succeed.
- The boundaries test does not follow a helper into another function.
- An older waiting officer upload that the migration did not carry over (not the latest of its organisation) can no longer be accepted or returned. The app only checks the latest.
- The demo seed's membership task in the operator queue names an agent, not an officer without an approval, so the demo page says there is nowhere to take them out.
- The touch-target spec does not cover `/auth/second-factor` or the webhook redeliver button.
- 19 screenshots in `docs/screens/m1` and `site-v2` were reduced to 256 colours to get under 1.5 MB, not retaken.
