# identlayer: build brief for the full platform

This is the owner's brief, saved on 8 December 2026. It governs the build.

**Owner decision, 9 December 2026: English only.** Every mention of Arabic, right-to-left, a language switch or Eastern Arabic numerals below is withdrawn (sections 4, 6.2, 6.4, 6.10, 6.12, 7.3, 17, 18 M3 and M11). The product ships in English with `lang="en"` and `dir="ltr"`. Logical CSS properties stay the rule, so a second script can be added later without rework.

**Owner direction, 9 December 2026: the public site.** A full marketing site for identlayer.com, with the logo in `docs/brand`, generous white space and a calm, Apple-like finish. World-class design is the bar: original graphics, considered animation, a hero film and a hero page. On the marketing site this overrides section 6.8 ("one orchestrated moment per surface") and section 7.5's single motion moment: marketing pages may use scroll-driven and staged animation and rich illustration. The colour, type, spacing and card tokens of section 6 still apply, motion still respects `prefers-reduced-motion`, and the product surfaces (console, workspace, buyer link) keep section 6's restraint. Where `docs/REGULATORY_MAP.md` corrects a regulatory statement here, the map wins. The repository was empty when the build started, so references to an existing tanker app (`apps/identlayer`) and existing `packages/core` files do not apply: the shared modules are written new.

## 0. How to work

- Never guess. Do not invent regulatory facts, API endpoints, list URLs, report schemas or prices. Anything a source does not state goes into `docs/OPEN_QUESTIONS.md`; then carry on with what does not depend on it.
- Build in order, phase by phase and milestone by milestone (section 18). Each milestone ends with passing tests, updated screenshots in `docs/screens/`, and a note in `docs/CHANGELOG.md`.
- Section 6 overrides any default design guidance: this brief deliberately asks for cards, colour and generous white space.

## 1. The product in one page

What it is. A compliance platform for UAE businesses the law requires to check their customers: designated non-financial businesses and professions (DNFBPs). The software runs the checks, keeps the record and drafts the reports. A named compliance officer makes every decision.

Who it serves, in order:

1. Real estate brokerages: first, and the whole of phase 1.
2. Developers that sell through those brokerages.
3. Dealers in precious metals and stones, including supplier checks for refiners.
4. Corporate service providers, then auditors and accountants.
5. Other countries, through the same sector-pack mechanism.

Why it wins: the law forces the purchase, and the Ministry of Economy and Tourism fines brokerages that fail. Developers already require their brokers to be compliant. Today's supply is consultants with templates. We replace the templates with a living record.

What success looks like:

- A brokerage signs up, gets its compliance officer approved inside the product, and sends its first buyer link in under 15 minutes.
- An overseas buyer finishes on a phone in under 10 minutes.
- On inspection day, the officer exports a complete inspection pack in one click.

## 2. Ground rules (non-negotiable)

1. The software recommends; a named officer decides. No code path approves a party or a deal, or files a report, without a recorded human decision.
2. Evidence is append-only. Evidence events, issued files, report filings and access logs cannot be updated or deleted. Enforce this at the database level.
3. No tipping off. Agents, buyers, sellers and developers can never see that a suspicious transaction or activity report exists or is being considered. Enforce this with row-level security, not just the UI.
4. Every rule cites its source. Every rule in a sector pack carries its source (URL, section, short quote). A test fails if any rule lacks one.
5. Demo data is always fake. No real people, companies, IDs or property records in demo data. Synthetic names contain "Demo"; synthetic ID numbers start with `DEMO-`.
6. Logic lives in `packages/core`. Business logic goes there as pure functions with tests.
7. Copy: sentence case, plain words, no em dashes, no jargon labels.

## 3. Regulatory foundation

See `docs/REGULATORY_MAP.md` (645 sourced requirements, and Part A which corrects this brief's research) and `docs/OPEN_QUESTIONS.md`.

## 4. Platform map

| Surface | Who | Purpose |
|---|---|---|
| Marketing site | Prospects | Explain, prove trust, start a trial, publish plain-language guides to the rules |
| Buyer and seller link | Buyers, sellers, company owners | Prove identity and ownership, show source of funds, in English or Arabic |
| Brokerage workspace | Agents, managers | Start deals, send links, track progress |
| Compliance console | Officer, deputy officer | Review, decide, draft and track reports, monitor, prepare for inspection |
| Developer portal | Developer sales and compliance teams | Receive buyer files, see each broker's compliance status |
| Managed service desk | Our own compliance officers | Run compliance for client brokerages on the managed plan, with scoped access |
| Platform admin | Us | Organisations, plans, usage, Sumsub cost, sector packs, list health |
| Style guide (`/design`) | Builders | A living catalogue of every token and component |

## 5. Roles and permissions

Roles per organisation: `owner`, `admin`, `officer`, `deputy_officer`, `agent`, `viewer`. Organisation types: `brokerage`, `developer`, `managed_service`, `platform`.

| Can… | Agent | Officer and deputy | Owner | Developer | Our managed officer |
|---|---|---|---|---|---|
| Create deals, send links | Yes | Yes | Yes | No | Yes |
| See parties and checks | Own deals | All in org | All in org | Shared files only | Assigned orgs |
| Decide on a party or deal | No | Yes | No | No | Yes, if named as the officer |
| See or draft reports | No | Yes | Yes | No | Assigned orgs |
| Export the inspection pack | No | Yes | Yes | No | Assigned orgs |
| Billing and team | No | No | Yes | Own org | No |

- Officer, deputy, owner, admin and managed-officer accounts must use multi-factor sign-in.
- Platform admins cannot read officer-only content except through a time-limited emergency access flow. The flow requires a written reason and writes to the audit log.

## 6. Design system

### 6.1 Concept: files in daylight

Compliance work is files. Every deal, party and report is a file someone may one day be asked to show a regulator. The interface treats each one as a card with an index tab: a small coloured tab rising from the card's top edge, like the tab on a paper folder.

The tab's colour says what the card belongs to (its sector), and its label says what it is. The workspace around the cards is bright, quiet and spacious, so colour always means something and never decorates.

This index tab is the one signature element. Everything else stays disciplined around it.

### 6.2 Principles

1. White space carries the hierarchy. Separate sections with space before reaching for lines or boxes. When in doubt, add space.
2. Colour means something. Each sector has a colour, each status has a colour, and actions are cobalt. Nothing gets colour for decoration.
3. One question per card. Each card answers one thing ("Is this buyer cleared?", "What is due today?"). If a card answers two, split it.
4. Show the reason, not just the result. Every score, flag and status links to the evidence behind it.
5. The record is the product. The file spine (section 6.7) appears on every deal and party. It is the page an inspector reads.
6. Two scripts, one voice. English and Arabic have equal standing. Layouts mirror correctly; nothing is translated as an afterthought.
7. Calm for buyers, fast for officers. The buyer flow is one task per screen. The console is keyboard-friendly and has a dense mode.

### 6.3 Colour

Every colour is a CSS variable in `packages/ui/tokens.css`, exposed to Tailwind. Text on a tint always uses that family's 700 shade. `scripts/check-contrast.mjs` checks every text/background pair against WCAG 2.2 AA and fails the build on any miss. Adjust shades rather than break contrast.

Neutrals: `canvas` #FFFFFF (card faces, buyer flow background); `mist` #F5F7FA (app background behind cards); `line` #E6E9EF (hairlines, card borders); `ink` #15203A (primary text); `ink-2` #56607A (secondary text); `ink-3` #8A93A8 (hints, placeholders, disabled).

Brand and actions: cobalt 50 #EEF2FF, 100 #DDE5FF, 500 #3B5BFD, 600 #2E48D6, 700 #2238B8. Primary buttons are cobalt-600 with white text. Links are cobalt-700. Focus rings are cobalt-500.

Sector colours (the index tabs, sector headers and sector summary cards):

| Sector | Token | 50 | 100 | 500 | 700 |
|---|---|---|---|---|---|
| Real estate | lagoon | #E7F8F5 | #C8EEE7 | #0FA38F (shipped as #0E9D8A) | #0A6B5E |
| Precious metals and stones | saffron | #FFF8DF | #FFEBB3 | #D9A400 (shipped as #B48800) | #7A5C00 |
| Corporate services | iris | #F3F0FF | #E4DBFF | #7B5CF5 | #4B32B3 |
| Auditors and accountants | rose | #FFEEF4 | #FFD6E2 | #E64980 | #A3264F |

Status colours:

| Status | Token | 50 | 500 | 700 | Icon |
|---|---|---|---|---|---|
| Cleared | cleared | #EAF8EF | #1F9D55 | #13693A | check-circle |
| On hold | hold | #FFF1E6 | #F76707 (shipped as #E96107) | #A8460A | pause-circle |
| Declined | declined | #FFEDED | #E03131 | #A51D1D | x-circle |
| In progress | cobalt | #EEF2FF | #3B5BFD | #2238B8 | loader |

- Status is never shown by colour alone: always icon plus label.
- Brokerage branding: the buyer flow uses the brokerage's own accent colour on its welcome card and primary button. If that colour fails contrast against white text, fall back to cobalt and tell the brokerage owner why in settings.

### 6.4 Type

- One family for both scripts: Readex Pro (variable, Latin and Arabic). If it is unavailable, use IBM Plex Sans with IBM Plex Sans Arabic.
- Identifiers only: IBM Plex Mono, for IDs, references, hashes and amounts in tables.
- Scale (ratio 1.25 from a 16px base):

| Role | Size | Weight | Line height |
|---|---|---|---|
| Display (marketing hero only) | 61 | 600 | 1.05, tracking -0.02em |
| Page title | 39 | 600 | 1.15 |
| Section title | 25 | 600 | 1.25 |
| Card title | 20 | 600 | 1.3 |
| Body | 16 | 400 | 1.6 |
| UI label | 14 | 500 | 1.4 |
| Caption | 12 | 500 | 1.4 |

- Big numbers on summary cards: 49px, weight 600, tabular figures.
- Reading width: at most 68 characters for any paragraph. Arabic gets +0.1 line height.
- No all-caps labels, no eyebrow text above headings, and no single highlighted word in a headline.

### 6.5 Space and layout

- Spacing scale (px): 4, 8, 12, 16, 24, 32, 48, 64, 96, 128. Use only these.
- Page padding: 48 on desktop, 32 on tablet, 20 on mobile.
- Spacing rules: 64 between page sections (96 on marketing pages); 24 between cards; 28 to 32 inside index and summary cards.
- Layout: a 12-column grid with 24px gutters, content up to 1280px, forms and reading columns up to 680px.
- App shell: left rail at 248px, collapsing to 72px, on mist; each rail section shows its sector colour as a 3px dot, not a stripe; page header with title, a one-line subtitle in ink-2, and the primary action on the trailing side; command palette on Cmd/Ctrl+K.
- Avoid uniform grids. Summary rows use varied widths (8+4, 6+3+3), never four identical tiles.
- Use logical CSS properties (`margin-inline-start`, `inset-inline-end`) everywhere, so right-to-left works without overrides.

### 6.6 The card family

Cards differ on purpose. Radius and treatment follow the card's role, so the screen reads as a hierarchy, not a grid of identical boxes.

| Card | Use | Face | Radius | Padding | Edge |
|---|---|---|---|---|---|
| Index card | Deals, parties, buyer files, reports | canvas with 1px line | 20 | 28 | Index tab in the sector colour |
| Summary card | Counts and key facts at the top of a page | Sector or status 50 tint, no border | 24 | 32 | None |
| Decision card | Where the officer must act | cobalt-50 | 20 | 28 | None; one primary button, one secondary |
| Row card | Queue items, list rows | canvas | 14 | 16 to 20 | 4px status dot at the leading edge |
| Evidence card | Inside the file spine | canvas | 12 | 16 | Connected to the spine line |
| Floating layer | Menus, dialogs, toasts | canvas | 16 | 24 | The only shadow in the product: 0 12px 32px rgba(21,32,58,0.12) |

Index tab: 22px tall, 10px top radius, sitting 24px in from the leading edge, 6px above the card. Filled with the sector's 100 shade, labelled in its 700 shade at 12px/500: for example "Real estate", "Buyer file", "Report draft". Mirrors to the trailing side in right-to-left.

Interaction: hover deepens the border to ink-3; no lift, no shadow. Selected adds a 2px cobalt-500 outline. Cards are never nested more than one level deep.

### 6.7 Components

Build each in `packages/ui` and show every state on `/design`.

- Status pill: icon plus label on the status 50 tint, text in 700.
- Risk meter: a segmented bar (low, medium, high) with the active segment filled. Below it, the top three reasons in plain words, each linking to its evidence.
- File spine: a vertical line in `line`, with an evidence card for every event (check, match decision, upload, decision, report, share). Each shows time, actor, a one-line summary, and an 8-character hash in mono that expands to the full hash. The newest entry is at the top. It appears on every deal and party page, and on the buyer file.
- Progress ring: party checklist progress on index cards: identity, owners, source of funds, screening.
- Stepper: for the buyer flow and the new-deal wizard only, since both really are sequences.
- Upload tile: a large dashed-border drop area on mist, with file type hints and inline preview.
- Deadline chip: shows business days remaining; turns to the hold tint at 2 days and declined at 0.
- Empty states: one abstract illustration (section 6.9), one sentence on what belongs here, one button to create it.
- Tables: dense mode only, for officers who prefer it (toggle in the page header), built with TanStack Table, in mono for amounts and IDs.
- Toasts: bottom trailing corner, auto-dismiss after 5 seconds, always stating what changed ("Decision recorded").

### 6.8 Motion

One orchestrated moment per surface, nothing scattered.

- Console: when an officer records a decision, the deal's status pill changes colour over 240ms and the new entry slides into the top of the file spine (200ms, ease-out).
- Buyer flow: on completion, a check mark draws in 600ms on the final card.
- Respect `prefers-reduced-motion`: replace motion with an instant state change.

### 6.9 Illustration and icons

- Icons: Lucide at 1.75px stroke, 20px in UI and 24px in empty states.
- Illustrations: abstract geometry only (overlapping circles, arcs and folder-tab shapes) in sector 100 and 500 shades, drawn as inline SVG. No stock photos, no people, no 3D renders, no gradients.
- Marketing pages: may use larger versions of the same geometry, with one sector colour per section.

### 6.10 Arabic and right-to-left

- Every surface ships in English and Arabic from phase 1 (the console may follow in phase 2).
- Use next-intl with message files per surface.
- Numerals: Western Arabic digits by default; Eastern Arabic as a user setting.
- Mirror icons that imply direction; never mirror logos, charts or mono identifiers.

### 6.11 Accessibility

- WCAG 2.2 AA contrast.
- Visible focus rings (2px cobalt-500, 2px offset).
- 44px minimum touch targets on mobile.
- Every form field has a visible label and an error message saying how to fix it.
- Full keyboard paths through the console.

### 6.12 Design QA

- The `/design` route shows every token, type style, card and component state, in English and Arabic.
- Each milestone adds Playwright screenshots of its key screens at 1440px and 390px wide, in English and Arabic, saved to `docs/screens/<milestone>/`.
- Review each screenshot against section 6 and fix drift before marking the milestone done. Before finishing a screen, remove one decorative element you do not need.

## 7. Screens

Wireframes show structure only; section 6 governs the look. `[tab: X]` marks an index tab.

### 7.1 Compliance console: home

```
+------+---------------------------------------------------------------------------+
| rail |  Good morning, Sara                                     [ New deal ]      |
|      |  Four things need you today                                               |
|      |                                                                           |
|      |  +------------------------------------------+  +-----------+ +---------+ |
|      |  | Due today            (hold tint, 8 cols) |  | Cleared   | | Reports | |
|      |  | 2 partial matches                        |  | this week | | ready   | |
|      |  | 1 high-risk buyer awaiting a decision    |  | 18        | | 3       | |
|      |  +------------------------------------------+  +-----------+ +---------+ |
|      |                                                                           |
|      |  Queue                              Today   This week   Waiting on client |
|      |  +---------------------------------------------------------------------+ |
|      |  | o Marina Gate 2, unit 1804                          3 business days  | |
|      |  |   Demo Holdings Ltd, partial match on the UN list          Review    | |
|      |  +---------------------------------------------------------------------+ |
|      |  | o Creek Vista, unit 702                              5 business days | |
|      |  |   Cash payment of AED 60,000 recorded, REAR draft ready    Open      | |
|      |  +---------------------------------------------------------------------+ |
+------+---------------------------------------------------------------------------+
```

### 7.2 Deal page

```
+------+---------------------------------------------------------------------------+
| rail |  Marina Gate 2, unit 1804                      [ Record decision ]        |
|      |  Sale, AED 3,450,000, agent Demo Agent                                    |
|      |                                                                           |
|      |  +---------------------------------------+  +---------------------------+ |
|      |  | [tab: Buyer]                          |  | File spine                | |
|      |  | Demo Holdings Ltd     (progress ring) |  |  | 10:42 Partial match    | |
|      |  | Owners traced, 2 of 2                 |  |  |  UN list, a91f03c2     | |
|      |  | Source of funds: received             |  |  | 10:40 Screening run    | |
|      |  | Risk: medium    (risk meter)          |  |  | 10:31 Identity checked | |
|      |  +---------------------------------------+  |  | 09:58 Link sent        | |
|      |  +---------------------------------------+  |                           | |
|      |  | [tab: Seller]                         |  +---------------------------+ |
|      |  | Demo Seller           cleared         |                                |
|      |  +---------------------------------------+                                |
|      |  +---------------------------------------+                                |
|      |  | Payments                              |                                |
|      |  | Bank transfer   AED 3,390,000         |                                |
|      |  | Cash            AED 60,000   REAR     |                                |
|      |  +---------------------------------------+                                |
+------+---------------------------------------------------------------------------+
```

Left: 8 columns of index cards. Right: 4 columns, the sticky file spine. The agent's version shows "With compliance" in place of any report information.

### 7.3 Buyer link: mobile

```
+------------------------------+
|  [Brokerage logo]   EN | AR  |
|                              |
|  Step 2 of 4                 |
|  Prove who you are           |
|                              |
|  +------------------------+  |
|  | Takes about 3 minutes. |  |
|  | You will need your     |  |
|  | passport and a camera. |  |
|  |                        |  |
|  | Why we ask: UAE law    |  |
|  | requires your broker   |  |
|  | to confirm who you are |  |
|  | before a sale.         |  |
|  +------------------------+  |
|                              |
|  [   Start identity check  ] |
|  Verified with identlayer    |
+------------------------------+
```

The steps, in order: (1) welcome and consent; (2) identity: the Sumsub WebSDK; (3) company and owners (companies only; each owner gets their own link); (4) source of funds, then review and submit. After submitting, the buyer gets a status page.

### 7.4 Developer portal

```
+------+---------------------------------------------------------------------------+
| rail |  Buyer files                                                              |
|      |  +------------------------+ +------------------------+ +-----------------+ |
|      |  | [tab: Real estate]     | | [tab: Real estate]     | | Brokers          | |
|      |  | Creek Vista            | | Marina Gate 2          | | 41 compliant     | |
|      |  | 12 files this month    | | 7 files this month     | | 3 need attention | |
|      |  +------------------------+ +------------------------+ +-----------------+ |
|      |  Recent files                                                             |
|      |  +---------------------------------------------------------------------+ |
|      |  | o Unit 1804, Demo Holdings Ltd, via Demo Realty, cleared     Open   | |
|      |  +---------------------------------------------------------------------+ |
+------+---------------------------------------------------------------------------+
```

### 7.5 Marketing home

- Hero (left 7 columns). Headline: "Every buyer checked. Every report drafted. Every record kept." Subline: "Compliance for UAE real estate brokers, built on the rules the Ministry enforces." Buttons: "Start free" and "Book a walkthrough".
- Hero (right 5 columns): a live, synthetic file spine filling in entry by entry (the one motion moment on the page).
- Sections, in order: sector cards, one per sector colour, with sectors not yet live labelled "Coming next"; how it works: three numbered steps, because it is a sequence; what an inspector sees: a preview of the inspection pack; security and data handling; pricing, read from config; guides: plain-language explainers of each rule, each citing its source.

### 7.6 Full screen inventory

| Surface | Screens |
|---|---|
| Marketing | Home, one page per sector, pricing, security and data, guides index and guide pages, sign up, sign in |
| Buyer link | Welcome and consent, identity, company and owners, source of funds, review, done, status |
| Brokerage workspace | Home, deals (cards and table), deal page, new deal wizard, parties, party page, team, settings (branding, link defaults, notifications) |
| Compliance console | Home and queue, match review, party review, decisions, reports (drafts, ready, filed), monitoring alerts, risk assessment builder, policies, training tracker, inspection pack, audit log |
| Developer portal | Buyer files, file page, projects, broker network status, settings |
| Managed service desk | Client list with health, cross-client queue, per-client console (scoped) |
| Platform admin | Organisations, officer approvals, plans, usage and Sumsub cost, sector pack versions, list health, emergency access log |
| Billing | Plan, seats, verification bundles, invoices (Stripe) |
| System | `/design` style guide, status page, 404 and error pages in the same visual language |

## 8. Core flows

Agent: creates a deal (sale or purchase, property: emirate, community, unit, permit or title reference; price in AED; expected payment methods; parties). Sends each party a link by email (Resend), or copies it for WhatsApp. Watches each party's progress ring. Sees only "With compliance", "Cleared" or "Declined".

Buyer or seller: follows the steps in 7.3. Links are single-purpose, expire, and are rate limited. Uploads go to private storage, so the evidence sits in our record.

Compliance officer: works the queue ordered by deadline. Decides each name match (false positive, partial or confirmed) with a written reason. Calls are keyed by party and list entry so they survive re-screening. Reviews risk and records enhanced checks. Decides: proceed, proceed after enhanced checks, decline, or exit the relationship. Report drafts appear automatically when a trigger fires (REAR), or when the officer flags suspicion (STR or SAR). Files in goAML themselves, then records the goAML reference and date.

Developer: receives buyer files only with the buyer's consent. Every view is written to the append-only access log.

Managed service (phase 2): our officers are named as a client's compliance officer and work from a cross-client queue. Access is scoped per client, and every action is logged under the client's audit trail.

Inspection pack (phase 2): one export containing policies, risk assessment, training log, officer approval, every party file, the decision log, the report log with goAML references, and list versions used. Delivered as a zip with a manifest and a root hash.

## 9. Sector packs

`packages/core/src/sectors/` holds a typed `SectorPack`. Each pack holds: id, jurisdiction, supervisor, version, effective date; required checks per party type; report triggers (condition, report type, deadline, source); risk factors with weights and reasons; red flags; the retention rule; the colour token; the sources.

Build order: phase 1 `ae.real_estate`; phase 3 `ae.dpms`, including supplier checks for refiners under the responsible-sourcing regulations; phase 4 `ae.csp` and `ae.auditors`. Create typed stubs for the later packs in phase 1, so the interface is proven against more than one sector. Fill them only after reading their own sources.

Engine functions (pure, tested):

- `evaluateTriggers(deal, payments, pack)`, including linked payments for the AED 55,000 cash rule. Define "linked" exactly as the guidance does, or list it as an open question.
- `assessRisk(subject, pack)`, returning score, rating and reasons.
- `cddCompleteness(party, pack)`, returning the missing items.
- `requiredReports(deal, decisions, pack)`.
- `retentionUntil(record, pack)`.

## 10. Architecture and stack

- `apps/compliance`: the platform. Next.js app router, TypeScript, deployed on Vercel. The marketing site may share the same Next.js app if simpler; say which in `docs/ARCHITECTURE.md`.
- `packages/ui`: tokens, Tailwind preset and components, built on Radix primitives and styled entirely from section 6. Nothing should look like an unstyled component library.
- `packages/core`: sector-neutral shared code: the signed Sumsub client; name screening; list snapshots and their hashes; manifest hashing; the store interface; the append-only helpers.
- Supabase: Postgres with row-level security on every table; private storage with signed URLs that expire in minutes; auth with multi-factor sign-in for privileged roles.
- Jobs: Vercel cron for list refresh, daily re-screening, deadline reminders, link expiry and the retention purge (honouring legal holds).
- Other services: Resend for email, Stripe for billing (plans and prices in config, never in code).
- Libraries: react-hook-form with zod; TanStack Table; Recharts, coloured from the tokens; a React PDF renderer for buyer files.
- Data modes: two: `local` (JSON file, synthetic data, no network) and `supabase`.

## 11. Data model

See `docs/SCHEMA_PROPOSAL.md`, which starts from the brief's list and changes it where the sources require.

## 12. Integrations

Sumsub: individual applicants, company applicants with associated parties, WebSDK links per party, applicant data and document retrieval, ongoing AML monitoring events. Use exact endpoints from https://docs.sumsub.com only. Level names come from environment variables, per party type and risk tier. Webhook HMAC check and duplicate dropping. Reusable KYC Share sits behind a feature flag. Store Sumsub's applicant id and the hash of each result. Copy documents into our storage only where the sector pack requires it.

Screening: Sumsub's AML screening runs on every party. Our own screening runs as a second check, storing each list's version hash. Add the UN Consolidated List and the UAE Local Terrorist List once their official sources are confirmed. Refuse any list download with fewer than 80% of the previous entries.

Stripe: plans per organisation, with seats and included verifications, plus metered overage. A flag for the managed service plan.

Resend: buyer links, agent updates, officer deadline reminders, developer file notifications. Email uses the same design tokens and the brokerage's branding.

## 13. Risk scoring

Driven by data in the sector pack. Each factor returns a weight and a plain-English reason. Starting factors, to be confirmed against the guidance: customer type, and layered or nominee ownership; politically exposed persons; residence or nationality in high-risk or increased-monitoring jurisdictions (dated data with a source); payment method: cash, virtual assets, third-party payer; partial sanctions matches; red flags such as pressure to finish unusually fast or to skip checks. A high rating blocks "proceed" until enhanced checks are recorded.

## 14. Reports

Each report type gets a typed draft containing every field the goAML form requires, filled from the record, with gaps highlighted. If the FIU publishes an XML schema for that report type, generate XML and validate it. If not, show a field-by-field copy view. Never submit automatically. The officer files in goAML, then records the reference. Deadlines come from the sector pack and drive the queue, the deadline chips and the reminders.

## 15. Records, retention, integrity

`events` are hash-chained per organisation. Buyer files and inspection packs use a manifest: recompute the hash before serving, and refuse a file that no longer matches. `retain_until` comes from the sector pack. The purge job honours legal holds and logs what it removed.

## 16. Security and privacy

Row-level security tests for every role and table. The most important: agents and developers cannot read reports. Private buckets, short-lived signed URLs, no personal data in logs, rate limits on public links, multi-factor sign-in for privileged roles, and the emergency access flow for platform admins. `docs/DATA.md` covers what we store and why, where it is processed, retention, and the basis for any cross-border transfer.

## 17. Copy and voice

Plain, warm, exact. Explain why a step exists before asking for it. Buttons say what happens: "Send link", "Record decision", "Mark as filed in goAML", "Share with developer", "Export inspection pack". An action keeps its name through the whole flow: "Record decision" produces the toast "Decision recorded". Errors say what went wrong and how to fix it: "This passport photo is blurred. Retake it in good light." Empty states invite the next step: "No deals yet. Start one and send your first buyer link." Arabic copy is written, not machine-translated. Mark every string for review in `docs/COPY_REVIEW.md` until a native speaker signs it off.

## 18. Phases and milestones

Phase 1: real estate core

- M0. Map. Deliver `docs/REGULATORY_MAP.md`, `docs/OPEN_QUESTIONS.md`, the schema proposal, and the token file.
- M1. Core and design foundation. Deliver the sector pack interface, `ae.real_estate`, the engine, the shared modules, `packages/ui` with tokens, and the `/design` page. Accepted when: tests cover every trigger, including linked cash and virtual assets; every rule has a source; the contrast script passes.
- M2. Data and access. Deliver migrations, row-level security, append-only triggers, roles, multi-factor sign-in, and a local demo seed ("Demo Realty"). Accepted when: an agent cannot select, insert or update reports; updates and deletes on events, files and access_log fail in the database.
- M3. Buyer link and verification. Deliver the full buyer and seller flow in English and Arabic, Sumsub for individuals and companies, source of funds, and screening. Accepted when, end to end against the Sumsub sandbox, a company buyer with two owners is verified and screened, with every step in events.
- M4. Console and brokerage workspace. Deliver the queue, match review, risk view, decisions, report drafts with deadlines, and the agent screens. Accepted when: an AED 60,000 cash payment creates a REAR draft; a partial match creates a five-business-day deadline; a high rating blocks "proceed" until enhanced checks are recorded.
- M5. Files and the developer portal. Deliver the buyer file PDF and web view, consented sharing, the developer portal, and the access log. Accepted when a tampered file is refused on download.
- M6. Launch. Deliver the marketing site, sign-up and onboarding (including officer approval upload), Stripe, the admin view with Sumsub cost per organisation, and an offline demo. Accepted when a new brokerage can go from sign-up to its first buyer link without help, in under 15 minutes.

Phase 2: depth. M7 inspection pack export. M8 risk assessment builder, policies and training tracker, once their requirements are confirmed. M9 managed service desk. M10 reusable buyer profile across brokerages, with consent, through Sumsub Reusable KYC Share. M11 Arabic for the console.

Phase 3: precious metals and stones. M12 the `ae.dpms` pack, dealer workspace and refiner supplier files, after reading the responsible-sourcing regulations and the dealer guidance.

Phase 4: more sectors, API, other countries. M13 `ae.csp` and `ae.auditors` packs. M14 a public REST API and webhooks for CRMs. M15 the first non-UAE pack, chosen by a written comparison of each candidate's rules and enforcement.

## 19. Out of scope until stated otherwise

Direct submission to goAML. Bank-style transaction monitoring. Native mobile apps. Dark mode (keep the tokens ready for it). Any feature that lets software make the compliance decision.
