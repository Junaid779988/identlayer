# Architecture

## Shape

One pnpm workspace, three packages.

| Package | Holds | Depends on |
|---|---|---|
| `packages/core` | Sector packs, the rule engine, and sector-neutral platform modules | `zod`, `node:crypto` |
| `packages/ui` | Design tokens, the Tailwind theme, React components | Radix, Lucide, TanStack Table |
| `apps/compliance` | Every surface: marketing, buyer link, workspace, console, developer portal, admin, `/design` | both packages, Next.js 16 |

The marketing site lives in the same Next.js app as the platform. One deployment, one design system, one set of message files. If marketing ever needs its own release cycle it can move to `apps/marketing` without touching the packages.

`supabase/` holds migrations and database tests. `scripts/` holds the build gates. `docs/` holds the brief, the regulatory map and the record of each milestone.

## Where logic lives

- **Rules are data.** `packages/core/src/sectors` holds one `SectorPack` per sector. A pack lists required checks, report triggers, risk factors, red flags and the retention rule, and every one of them carries a source. Three more packs exist as empty stubs so the interface is proven against more than one sector.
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

## Evidence

- **Events** are appended, never changed. Each carries the hash of the one before it, per organisation. The database assigns the sequence under a lock and computes the hash; `packages/core` can recompute it.
- **Issued files** (buyer files, inspection packs) carry a manifest: every entry's path, size and SHA-256, and a root hash. Before a file is served, the manifest is recomputed against storage and against the root hash recorded at issue. Any difference refuses the download and names the entry.
- **Retention** is five years from the latest of five events. The date is recomputed when an inspection or judgment is recorded. The purge job skips anything under a legal hold and logs what it removed.

## Data modes

| Mode | Storage | Network | Use |
|---|---|---|---|
| `local` | In memory, optionally a JSON file under `.data/` | None | Demo, tests, offline walkthrough. All data is synthetic. |
| `supabase` | Postgres with row-level security, private storage | Supabase, Sumsub, Resend, Stripe | Production |

Both modes implement the same `Store` interface and enforce the same access rules. `IDENTLAYER_DATA_MODE` selects the mode; it defaults to `local`.

## Integrations

- **Sumsub:** identity and company verification, and its own sanctions screening. The client signs every request and implements only endpoints read on docs.sumsub.com, each with the page address in a comment. Level names come from environment variables. Webhooks are verified with a timing-safe comparison and duplicates are dropped by a hash of the raw body, because Sumsub documents no unique delivery id. In local mode a simulator stands in for Sumsub and says so on screen.
- **Our own screening:** a second check against list snapshots, each stored with a version hash. A download with fewer than 80% of the previous entries is refused. No real list is wired in until its official source is confirmed.
- **Resend and Stripe:** behind small interfaces. Plans and prices live in config, never in code.

## Design system

`packages/ui/tokens.css` is the single source of every colour, size and radius. `theme.css` exposes the tokens to Tailwind v4 and removes Tailwind's default palette, radii and shadows, so nothing outside the system is reachable from a class name. `scripts/check-contrast.mjs` gates the build. Fonts ship from npm packages, so a build needs no network.

Layout uses logical properties throughout. Arabic is the same component tree with `dir="rtl"`.

## Build gates

`pnpm check` runs, in order: the contrast check, the regulatory map check, type checking, and every test. `scripts/db-test.sh` runs the database suite against a throwaway local Postgres.

## What is deliberately absent

Direct submission to goAML. Automatic decisions. Real sanctions list parsers. Country risk data. Prices. Each waits on a source or a decision recorded in `docs/OPEN_QUESTIONS.md`.
