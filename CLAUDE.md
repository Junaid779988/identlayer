# identlayer

Compliance platform for UAE designated non-financial businesses, real estate brokers first. Read `docs/BUILD_BRIEF.md` before any work, and `docs/REGULATORY_MAP.md` Part A before touching a rule.

## Rules that are never broken

1. The software recommends; a named officer decides. No code path approves a party or deal, or files a report, without a recorded human decision.
2. Evidence is append-only: events, issued files, report filings, access logs.
3. No tipping off: agents, buyers, sellers and developers never learn that a report exists or is being considered. Enforced in the data layer, not only the UI.
4. Every rule in a sector pack cites its source. Never invent a regulatory fact, endpoint, list URL, schema or price. Unknowns go in `docs/OPEN_QUESTIONS.md`.
5. Demo data is fake: names contain "Demo", ID numbers start with `DEMO-`.
6. Business logic lives in `packages/core` as pure functions with tests.
7. Copy: sentence case, plain words, no em dashes, no jargon labels.
8. English only (owner decision, 9 December 2026). No Arabic, no right-to-left layouts, no language switch. All copy lives in `apps/compliance/src/messages/en`.

## Layout

- `packages/core`: sector packs (`src/sectors`), engine (`src/engine`), shared platform modules (`src/platform`). No React, no network at import time.
- `packages/ui`: `tokens.css` (single source of design values), `theme.css` (Tailwind v4 theme), React components in `src`.
- `apps/compliance`: Next.js 16 app router. Holds every surface including marketing and `/design`.
- `docs/`: brief, regulatory map, open questions, schema proposal, changelog, screenshots.

## Design

Section 6 of the brief governs. Use only theme utilities (`bg-canvas`, `text-ink-2`, `rounded-index`, `text-card`, spacing steps 1, 2, 3, 4, 6, 8, 12, 16, 24, 32 and 7 for card padding). Logical properties only (`ps-`, `pe-`, `ms-`, `me-`, `start-`, `end-`, `border-s`), never left/right. Status is icon plus label, never colour alone. One shadow exists: `shadow-floating`, for floating layers only.

## Commands

- `pnpm check`: contrast, regulatory map, typecheck, tests.
- `pnpm --filter @identlayer/core test`
- `pnpm --filter @identlayer/compliance build`
- `pnpm dev`

TypeScript is strict with `noUncheckedIndexedAccess`. Tests use vitest.
