# Architecture

## Shape

One pnpm workspace: three packages and one app.

| Package | Holds | Depends on |
|---|---|---|
| `packages/core` | Sector packs, the rule engine, and sector-neutral platform modules | `zod`, `node:crypto` |
| `packages/ui` | Design tokens, the Tailwind theme, React components | Radix, Lucide, TanStack Table, cmdk, clsx |
| `packages/db` | The Postgres store (the `Store` interface on the schema in `supabase/migrations`), the API's records, the file checksum ledger | core, postgres.js |
| `apps/compliance` | Every surface: marketing, buyer link, workspace, console, developer portal, desk, admin, dealer, provider, `/design`; the public API, webhooks and scheduled jobs | the three packages, Next.js 16 |

The marketing site lives in the same Next.js app as the platform. One deployment, one design system, one set of message files. If marketing ever needs its own release cycle it can move to `apps/marketing` without touching the packages.

`supabase/` holds migrations and database tests. `scripts/` holds the build gates. `docs/` holds the brief, the regulatory map and the record of each milestone.

## Where logic lives

- **Rules are data.** `packages/core/src/sectors` holds one `SectorPack` per sector. A pack lists required checks, report triggers, risk factors, red flags and the retention rule, and every one of them carries a source. Four packs are built: `ae.real_estate`, and the dealer (`ae-dpms.ts`), corporate service provider (`ae-csp.ts`) and auditor (`ae-auditors.ts`) packs, whose workspaces open for demo organisations only until their open questions are answered. Where a source does not settle a rule, the pack says "not confirmed" rather than inventing one.
- **The engine is pure.** `packages/core/src/engine` takes a pack and facts and returns findings: fired triggers, a risk rating with reasons, missing checks, required reports, a retention date, and what blocks "proceed". It never reads a clock, never touches storage, and never decides. Time is always an argument.
- **The platform modules are shared plumbing.** `packages/core/src/platform`: canonical hashing, the hash-chained event log, file manifests, name matching, list snapshots, the signed Sumsub client, link tokens, and the `Store` interface.
- **The app arranges, it does not judge.** Pages and server actions call the engine and the store. A rule in a React component is a bug.

## The officer decides

No function in the engine returns an approval. `canProceed` returns blockers and the choices open to an officer. A decision exists only as a row appended by a caller whose officer role is confirmed against the membership data, in the local store and again by a database trigger. Suspicious transaction and activity reports are created only when an officer flags suspicion.

## No tipping off

Three layers, so a mistake in one does not leak:

1. **Database:** `reports` and `report_filings` have no policy at all for agents, viewers or developer organisations. Events about reports are marked officer-only and hidden by policy.
2. **Store:** report methods confirm the caller's role against stored memberships and return nothing to blocked callers. Blocked writes fail with the same error whether or not the row exists. `scopeStoreToCaller` wraps the store for every signed-in request.
3. **Events:** an event about a report must be officer-only or it is refused. Events everyone can read are refused if they mention goAML or a report type. For blocked roles the sequence numbers and hashes are stripped, so a gap cannot hint at a hidden entry.

Agents see three states only: "With compliance", "Cleared", "Declined".

Two checks sit outside the three layers, on what leaves the app or is drawn from events:

- **Email:** every email to a buyer, seller, agent, officer or developer passes core `assertNoTippingOff` when it is written and again in `sendTemplated`, the only way it reaches Resend. The subject, text, HTML words and the attribute values a reader sees are read for report words; each link must be one of our own paths (`EMAIL_LINK_PATHS`) and is taken out before the words are read, so a link's random token never stops an email and no address carries a word. A listed link followed straight away by more address (`<link>.x`) is read as an unlisted address, and a bare domain in the words is refused. The names a reader knows (organisation, deal community and unit, a dealer's goods, an engagement's title) are taken out only when they pass core `nameRefusal`, which is also applied where each is saved (`savedName`); a name stored before that is read like any other word (214). `IDENTLAYER_BASE_URL` must be a bare http or https origin with no refused word in its host (core `checkBaseUrl`), checked when a production server starts (`src/instrumentation.ts`) and on every use. A party link's email is checked before the link is stored. The walkthrough request, to our own inbox, is the one email not checked.
- **Staff file spine (providers):** the provider staff engagement page reads events through the store bound to the person, which refuses officer-only events, and core `engagementStaffSpine` keeps only fixed kinds on the right subjects, the first screening run of each person, and a decision only as the finished outcome staff already see, named "Compliance" (open question 199). A check or screening compliance started is left off, and its answer shows, as identlayer's, only when it changes the answer last shown for that person (surfaces pass and its review); the page's own identity status still moves when compliance runs a check (211).

## Evidence

- **Events** are appended, never changed. Each carries the hash of the one before it, per organisation. The database assigns the sequence under a lock and computes the hash; `packages/core` can recompute it.
- **Issued files** (buyer files, inspection packs) carry a manifest: every entry's path, size and SHA-256, and a root hash. Before a file is served, the manifest is recomputed against storage and against the root hash recorded at issue. Any difference refuses the download and names the entry.
- **Retention** dates come from the pack's rule (five years from the latest of its events for real estate). The date is recomputed when an investigation, inspection or judgment is recorded, and the named officer places and releases legal holds. No purge runs today: `app.retention_purge` exists in supabase mode only, is off until the owner approves (open question 137), refuses anything under a hold or not yet due, logs every call, and clears personal fields of the deal or party rows. It does not remove stored files or events (126). Local mode has no purge.

## Data modes

| Mode | Storage | Network | Use |
|---|---|---|---|
| `local` | In memory, optionally a JSON file under `.data/` | None | Demo, tests, offline walkthrough. All data is synthetic. |
| `supabase` | Postgres with row-level security, private storage | Supabase, Sumsub, Resend, Stripe | Production |

Both modes implement the same `Store` interface and enforce the same access rules. Holds follow the database's rules in both: the local store keeps a hold beside the status (core `status-holds.ts`) as the database does (`app.keep_hold_off_status`, `app.status_as_seen`): someone reading under emergency access reads `on_hold` in both, and both refuse an outcome status (`cleared`, `declined`) from any writer, the server included, unless the latest decision went that way (`status_needs_decision`; core `statusNeedsDecision`, error `IL003`). A suspended or read only organisation is refused by the app in both modes; in supabase mode the database also refuses its members' writes through the Data API (`app.refuse_write_when_held`, `ILT02`), except appending ordinary events (open question 161) and, while read only, logging a read. Team invitations are a row with a hashed single-use token in both modes (`app.invitations`, the local store's `invitations` collection); the seat count and the new row are one step under a lock in both. Both withdraw a sender's waiting invitations when the sender leaves or stops being an owner or admin, write an invitation only for a sender who may send it at that moment, keep an officer or deputy row an officer role for signed-in people, and refuse any change to a deal's expected payment methods once written (`scopeStoreToCaller` follows the database's membership policies). One ZIP per inspection pack in both (the local store's check, the database's `files_one_zip_per_pack`), and a filing's `filed_at` is the store's own clock in both, with the goAML day the officer types kept beside it (`goamlFiledOn`, never after the Dubai day of `filed_at`). Business dates are Dubai dates in both: `today(ctx)` is core `dubaiDate`, and the database's retention purge uses `app.business_date()`. A webhook attempt is recorded only by the dispatch still holding the delivery's lease, as one conditional write in both (`deliveries.recordAttempt`). Rate limits are counted in the database in supabase mode (`app.rate_limit_hit`) and per process in local mode. `IDENTLAYER_DATA_MODE` selects the mode; it defaults to `local`.

## Integrations

- **Sumsub:** identity and company verification. The client signs every request and implements only endpoints read on docs.sumsub.com, each with the page address in a comment. Level names come from environment variables. Webhooks are verified with a timing-safe comparison and duplicates are dropped by a hash of the raw body, because Sumsub documents no unique delivery id (in supabase mode the hashes are kept in `app.webhook_deliveries_seen`, so every instance sees them; in memory in local mode). Monitoring answers carry the time we read them, and the store refuses one older than the answer it holds (core `providerScreeningIsStale`, the trigger `app.screenings_provider_order`), since the AML case has no version (147). The gateway also reads the applicant's AML case and files its hits as candidates for the officer, but claims no pack list as covered until `SUMSUB_SCREENING_LISTS` names one (open question 132), so Sumsub does not replace our own screening. An owner link Sumsub made whose "owner linked" event could not be written is recorded later by the daily re-screening job or "Screen again" (`reconcileOwnerLinks`), which reads the company's beneficiaries with no transaction open and writes each event once under the organisation's lock (`recordOwnerLinkOnce`); the event's payload no longer hashes Sumsub's beneficiary id (202). None of this has run against the sandbox or a live account: it is tested against a fake server built from the documented shapes. In local mode a simulator stands in for Sumsub and says so on screen.
- **Our own screening:** a second check against list snapshots, each stored with a version hash. A download with fewer than 80% of the previous entries is refused. No real list is wired in until its official source is confirmed.
- **Resend and Stripe:** behind small interfaces. A brokerage's logo goes with its emails as an inline attachment with a content id, written from the installed resend SDK's types only, since resend.com could not be reached (189); no email has been sent through Resend. Stripe billing (checkout, portal, webhook, seats, overage) is built on the installed SDK's types and tested with a fake HTTP client; it stays closed until keys and price ids are set (128). No price is in code: amounts come from Stripe, and the config holds only the names of the price id settings.
- **Supabase Storage:** private buckets for files, written by the server only, with a checksum ledger checked on every read. Work through the desk that stores files (a buyer file, an inspection export, a policy PDF, a copy of the provider's documents) holds its writes (`holdStorageWrites`) until the desk's line is written, so a refused line stores nothing; the console's own copy of the provider's documents holds its files too and puts them after its events in the same write (hardening pass); a write that fails part way still leaves the files already put, with no row. Tested against a fake storage server; not run on a hosted project (124, 125).

## Design system

`packages/ui/tokens.css` is the single source of every colour, size and radius. `theme.css` exposes the tokens to Tailwind v4 and removes Tailwind's default palette, radii and shadows, so nothing outside the system is reachable from a class name. `scripts/check-contrast.mjs` gates the build. Fonts ship from npm packages, so a build needs no network.

Layout uses logical properties throughout. The product is English only (owner decision, 9 December 2026): there is no right-to-left layout and no language switch.

## Libraries the brief names, and what was chosen

Brief section 10 lists "react-hook-form with zod; TanStack Table; Recharts, coloured from the tokens; a React PDF renderer for buyer files". What the build does with each:

- **TanStack Table: used.** `DataTable` in `packages/ui` is the dense table of brief 6.7. It backs the deals table in the workspace and dense mode on the console's lists (home queue, queue, matches, parties, decisions, reports, monitoring, audit, reused identities) on the console and the desk's client console, and on the dealer and provider officer lists (`src/components/console/DenseMode.tsx`, `dense.tsx`). The switch sits in the page header; the choice is a cookie per person (`il_console_view`, `il_deals_view`; core `workspace-settings.ts`), never a record. Cells are rendered on the server from the same rows as the cards, so the table never holds more than the cards do.
- **react-hook-form: not used; server actions instead.** Every form posts to a Next server action through `runAction` (`src/server/action.ts`), and the use-case validates its input with zod on the server, where the rules are enforced anyway. The forms (`OfficerForm`, `AccountForm` and the workspace forms) show the use-case's field errors under each field. A client form library would add a second, client-side copy of each schema that could drift from the server's and would decide nothing. The packages `react-hook-form` and `@hookform/resolvers` (the latter pinned to 7.0.12, the version the lockfile had resolved for `latest`, in the docs pass) are still in `apps/compliance/package.json`; nothing imports either (checked in the docs pass, 10 December 2026: no source, test, config or script names them). Removing them is pending question 174. It is not done yet because taking a dependency out of `package.json` also needs the lockfile rewritten by `pnpm install`, which this build does not run; once the owner signs off on 174, remove both from `package.json` and run `pnpm install` to rewrite the lockfile (not tried here, so whether it reaches the network is not known).
- **@react-pdf/renderer: not used; a deterministic writer instead.** Buyer files and inspection pack indexes are drawn by `packages/core/src/platform/pdf.ts`: the same input gives the same bytes on any machine (standard PDF fonts, uncompressed page streams, image bytes carried as they arrive, no random id, dates from the caller), which the file manifest and its root hash depend on. A React renderer embeds fonts and metadata that change between versions and machines, and needs a browser-like layout step on the server. The package is still installed (`^4.9.2` in `apps/compliance/package.json`) and imported nowhere; removing it waits on question 175.
- **Recharts: used once, where a chart helps.** The admin usage page shows identity checks and screenings per month for the last six months (`src/components/account/UsageChart.tsx`, data from `usageHistoryForPlatform`): a grouped column chart, two series of one unit on one axis, coloured from the tokens (cobalt-600 and lagoon-500, checked for colour-vision separation and contrast), a legend of swatches with text in ink, a tooltip per month, a written summary for screen readers, and the same figures in a table under it.

Where there is deliberately no chart:

- **List health** (`/admin/lists`): each list has one snapshot in use and, at most, the previous accepted one, so the 80 per cent rule is a comparison of two numbers. The page states both and the rule's result as a status with an icon and a label. A line of two points would say less than the sentence. Once `app.list_snapshots` keeps a history of accepted lists (139), entries over time is the chart to add.
- **The console** (home counts, queue, matches, decisions, reports): every number is a count the officer acts on, or a deadline. Summary cards and deadline chips answer "what is due"; a chart would compete with them and has nothing to compare over time that an officer needs.
- **Usage cost**: unit costs are not set (61), so no cost is charted.

## Build gates

`pnpm check` runs, in order: the contrast check, the regulatory map check, type checking, and every test. `scripts/db-test.sh` runs the database suite against a throwaway local Postgres. The Playwright projects in `apps/compliance/playwright.config.ts` run each surface against its own server and data directory.

## Screenshots

Brief 6.12 asks for each milestone's screenshots in `docs/screens/<milestone>/`. The build files them by surface instead, `docs/screens/<surface>/` (`console`, `desk`, `link`, `workspace`, `dpms`, `csp-auditors` and so on), and only M1 and M2 have milestone folders (`m1`, `m2`), from before the change. Why: the brief's surfaces outlive its milestones. The console was built in M4 and then changed by M7, M9, M10 and some twenty passes; filing by milestone would keep several copies of one screen in different folders, or leave the latest in a folder named after a milestone that did not build it. Filed by surface, each retake replaces the file in place, so a folder always holds the latest of each screen once, and the specs that take them (`e2e/gallery.spec.ts` and the per-surface specs with their `*_SHOTS` switches) write to one predictable place. `docs/screens/README.md` maps each folder to the milestones it evidences. Each screen is saved at 390 and 1440 wide, device scale factor 2, under 1.5 MB, English only. The owner has not signed off on the departure (open question 217).

## What is deliberately absent

Direct submission to goAML. Automatic decisions. Real sanctions list downloads and parsers (the list job applies the 80 per cent rule only). Country risk beyond the three jurisdictions named by circular MoET/AML/002/2026 (`packages/core/src/sectors/data/ae-high-risk-countries.ts`; no grey list). Prices. Each waits on a source or a decision recorded in `docs/OPEN_QUESTIONS.md`.
