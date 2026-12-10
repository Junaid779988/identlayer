# App guide: how to build in `apps/compliance`

Read this before adding a page, an action or a use-case. It describes what exists and the conventions to keep. The brief (`docs/BUILD_BRIEF.md`) says what to build. This says how it fits together.

English only (owner decision, 9 December 2026). There is no second language, no right-to-left layout and no language switch. Logical properties (`ps-`, `pe-`, `ms-`, `me-`, `start-`, `end-`) stay the rule, because the design system is written that way.

## The one path to data

```
page            -> getPageContext(surface)     src/server/context.ts   runs the gate, returns { ctx, user } or null
server action   -> runAction({ surface }, ...) src/server/action.ts    runs the gate through getContext(), which throws
buyer link      -> getLinkContext(token) / runLinkAction(token, ...)
  -> use-case(ctx, input)           src/server/usecases     validates, authorises, reads and writes, emits events
  -> ctx.store                      already scoped to the person asking
```

**Every page gates itself. The layout is not a gate.** Next renders a page even when its layout decides not to show it, and what the page rendered is sent to the browser inside the document's data. The review found "Reports is not built yet" in the HTML an agent received from `/console/reports`, behind the calm "This area is for compliance officers" page. So every `page.tsx` under `/app`, `/console`, `/developer`, `/desk` and `/admin` starts like this, and `src/test/boundaries.test.ts` fails if one does not:

```tsx
export default async function ReportsPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  const reports = await reportsForOfficer(page.ctx)
  ...
}
```

- A page, layout, route handler or component never imports `src/server/data`, the local store, `scopeStoreToCaller`, a gateway, or a use-case helper (files starting with `_`). `src/test/boundaries.test.ts` fails the build if one does.
- A page never reads `ctx.store` itself. If a page needs something no use-case returns, add a use-case.
- `getStore()` in `src/server/data.ts` returns the bare store. It is for `src/server` only.

### Ctx

`Ctx` (`src/server/usecases/_ctx.ts`) is `{ store, caller, orgId, now, gateways, system, baseUrl, random? }`.

- `caller` is a `UserActor` (a signed-in person: the core `Caller` plus `kind: 'user'`), a `LinkActor` (the holder of a party link) or a `SystemActor` (a webhook or job inside one organisation).
- `store` is scoped before the use-case sees it (`src/server/ctx-factory.ts`): `scopeStoreToCaller` from core for a person, then `maskOfficerMaterial` (in core, `packages/core/src/platform/officer-mask.ts`, re-exported from `src/server/org-store.ts`) for anyone who is not an officer, deputy or owner; `scopeStoreToOrg` and then `maskOfficerMaterial`, always, for link and system actors. On top of every one of them sits `guardDecidedStatus`: a deal or party can be written as `cleared` or `declined` only when the latest recorded decision on it went that way.
- `orgId` is the person's own organisation. Only someone from the managed service can name another one, and `buildUserCtx` refuses anyone else before anything is read.
- `system` is the `SystemPort` (`src/server/system.ts`): the few operations that need more than the caller's own rights, each one narrow. Add to it rarely, and never return officer-only content from it.
- `now` is the time of the request. Use-cases never read the clock.
- `emergencyReader` (optional) is set only for platform owners and admins (`mayHoldEmergencyAccess`). It returns core's `scopeStoreToEmergencyAccess` over the base store for one organisation: it checks the live grant and the person's platform role on every read, refuses every write and writes every read to that organisation's access log. Without a live grant it reads nothing. It is the only way platform staff read a customer's reports, filings or events: `scopeStoreToCaller` closes those to anyone who cannot read the organisation.

Ways to get one:

| Call | For |
|---|---|
| `getPageContext('console')` | A signed-in page. Returns `{ ctx, user }`, or null when the gate fails: the page then returns null. The desk passes `{ orgId }` to work on a client; on every other surface `orgId` is ignored. |
| `runAction({ surface: 'console' }, (ctx) => ...)` | A server action. It calls `getContext(surface)`, which throws `not_permitted` if the gate fails, and turns the result into an `ActionResult`. |
| `getLinkContext(token)` | The buyer link pages. Returns `{ ok: false, reason }` for a link that does not open. Rate limited: 20 tries a minute per address and 600 a minute for everyone together. |
| `runLinkAction(token, { revalidate }, (ctx) => ...)` | A server action on a buyer link page. Checks the token again on every call. |
| `getSystemContext(orgId, name)` | Webhooks and jobs. |

## Writing a use-case

One file per use-case in `src/server/usecases`, exported from `index.ts`. Each one:

1. Takes `(ctx, input)`. Exports its zod schema as `<name>Input` and its input type.
2. Authorises first with `requireUser`, `requireWriter`, `requireOfficer`, `await requireNamedOfficer` or `seesOfficerOnly` from `_ctx.ts`. The store checks again. A use-case a link holder may call says so with `if (ctx.caller.kind === 'user') requireWriter(ctx)`; one a link holder must not call uses `requireWriter(ctx)` alone.
3. Parses with `parse(schema, input)`, which throws `UseCaseError('invalid_input')`.
4. Looks things up with `dealFor` and `partyFor`, which apply "own deals only" for agents and answer `not_found` for anything the caller may not see.
5. Writes through `ctx.store`, then calls `emit(ctx, ...)` so there is an event for everything. An event about a report, a match or a risk reason sets `officerOnly: true`.
6. Returns plain data. Never return more to an agent than to an officer by accident: build agent views from `agentDealView`.

Errors are `UseCaseError` with a code: `invalid_input`, `not_permitted`, `not_found`, `blocked`, `conflict`, `not_configured`. A screen shows its own words for a code, from the message files. The error's `message` and `details` are plain English fallbacks and, for `blocked`, the engine's blocker texts.

Rules that hold in every use-case:

- The software recommends and a named officer decides. `recordDecision`, `recordMatchDecision`, `flagSuspicion`, `markReportReady`, `markReportFiled`, `verifySourceOfFunds` and `shareBuyerFile` record a human decision. All start with `await requireNamedOfficer(ctx)`: an officer or deputy of the brokerage, or a managed officer the client names as its officer. A managed officer who is only assigned may read the queue and prepare (`assessPartyRisk`, `recordEnhancedCheck`, `issueBuyerFile` use `requireOfficer`), and may not decide. Any new use-case that records a judgement uses `requireNamedOfficer`.
- Never write `status: 'cleared'` or `'declined'` yourself. `recordDecision` does it after appending the decision, and the store refuses it from anyone else. `completePartyLink` moves a party to `submitted` only from `invited` or `in_progress`.
- No tipping off. Anything an agent, buyer, seller or developer can receive must hold no report id, type, count or wording. `recordPayment` shows the pattern: the report draft is synced through `ctx.system.syncReportDrafts`, which returns nothing, and if that step fails the failure goes to an officer-only event (`report.draft_sync_failed`) while the agent gets the same answer as always. Extend the sweep "no tipping off, for everyone outside compliance" in `src/server/review.test.ts` when you add a return value an agent, viewer, link holder or developer can get, and add the route to `paths()` in `e2e/review.spec.ts` when you add a page.
- Screening runs on every party: `submitLinkFlow` screens the party as it sends (through `runScreening`) and answers the same whatever screening finds. A failure there goes to an officer-only event (`screening.failed`). Screening rows are written by the server only, through `ctx.system.recordScreening` (in supabase mode nobody signed in may insert one); `runScreening` and `rescreenParties` look the party up for the person first. Identity check rows and a party's provider reference are the same: `startVerification` and `applyVerificationResult` write them through `ctx.system.recordVerificationStart` and `recordVerificationResult`, after `partyFor`, each in one `ctx.system.atomically` with its event (the provider call stays outside). Because the system port skips the scoped store's role checks, `applyVerificationResult` checks the writer itself (`if (ctx.caller.kind === 'user') requireWriter(ctx)`).
- Consent is personal. `recordConsent` takes a consent only through the link of the party it is about.
- Links: only `issuePartyLink` (a signed-in writer) and `addOwner` create one, both through `createPartyLink` in `_links.ts`. A link holder cannot issue a link.
- Uploads go through `uploadPartyDocument` and nothing else: PDF, JPEG or PNG, checked against the file's first bytes, at most 10 MB (our limit, not a rule), stored at `uploads/<org>/<party>/<sha256>.<ext>`. The browser's file name is never used. `submitSourceOfFunds` accepts only paths of that form for the same party. Only compliance reads them back, through `partyDocumentForOfficer` (console) or `deskPartyDocument` (desk): the reader must see the console of the organisation (`requireOfficerView`; on the desk, the client's named officer or approved deputy), the document must be one this party's own source of funds names at this organisation's and this party's path, and its bytes must match the hash in its name (`blocked` otherwise). Each read is written first as an officer-only `document.read` event on the party (open question 105: not in the access log, which holds reads of issued files). Anyone else, another organisation's party and a document that was never given get the same `not_found`.
- Every view of a shared file by a developer appends to the brokerage's access log (`sharedFilesForDeveloper` does it; `sharedFileForDeveloper` must too). A withdrawn share (a `file.share_withdrawn` event about it) opens nothing: not in the use-cases, not in core's `scopeStoreToCaller`, not in the database (`20261209150200_withdrawn_shares.sql`).
- A write of several rows that must stand or fall together runs inside `ctx.system.atomically(async () => ...)`: in supabase mode every statement of every store during it joins one database transaction (`atomically` in `packages/db/src/sql.ts`); in local mode the local store's own transaction (`localStoreAtomically` in `packages/core/src/platform/local-store.ts`): its writes reach the file only when it succeeds, every row and event it wrote is taken back when it throws, and writes from other requests wait until it ends (reads do not). Nested calls join the outer one, with no savepoint of their own. Never put a call to an outside service (an invitation, an email) inside it. When such a call came first and a later step fails, take back what it made with the helpers in `_undo.ts` (`takeBackAccount`, `settleInvitedOfficer`): each removal is tried `UNDO_ATTEMPTS` times, a person who belongs to any organisation is never removed, and what still fails goes to `ctx.system.recordOperatorTask` (an `operator.*` event on the platform organisation's chain, and the server log), never dropped. `submitOfficerApproval`, `signUpOrganisation` and `signUpWithSupabase` show the pattern; `requestEmergencyAccess` (the grant and the platform's record of it) and `exportInspectionPack` (the pack, its ZIP, the access log row and the export event) are one write each the same way, with the stored bytes put first, and so are a check row and its event in `startVerification` and `applyVerificationResult`; `src/server/usecases/integrity.test.ts` and `src/server/integrity.postgres.test.ts` test it.
- Every use-case that writes a row and an event writes the row inside `ctx.system.atomically` with the event, and so does every such method of the system port (`syncReportDrafts`, `createOrganisation`, `addFirstOwner`, `recordOfficerApprovalCheck`). A test in `src/test/boundaries.test.ts` ("writes of a row and its event") reads every use-case and the system port and fails on a row write outside it in a function that also writes an event. The test also fails on the other half: an event written outside `atomically` in a function that writes a row inside it. An event on its own may stand outside only in a `catch` clause (a failure record, `report.draft_sync_failed`), in a helper the function defines and calls inside the transaction, or in the two functions the test names: a consent recorded before an outside call (`shareReusedIdentity`) and the platform's return of an officer upload (`recordOfficerApprovalCheck`). Report drafts after a payment (`recordPayment`, `syncSaleReports`) are their own write after the payment's, so the payment stays when they fail and the officer's record says so. Work through the desk (`throughDesk` in `deskConsole.ts`) is one write with the desk's own line.
- One officer approval upload waits for the platform's check per organisation: the local store refuses a second with `OfficerApprovalWaitingError` (checked and written with no await between), the database with the unique key `officer_approval_one_waiting` (`20261210170000_one_waiting_officer_approval.sql`), and `submitOfficerApproval` answers `conflict` either way.
- Time comes from `ctx.now` only, including the `sentAt` of an email.
- Deadlines come from the sector pack. Where the pack has none, return `{ kind: 'not_confirmed' }` and show "Deadline not confirmed". Never invent a date.
- Every use-case has tests in `src/server/usecases/*.test.ts`, written against `seededHarness()` from `src/test/harness.ts`.

## Writing a server action

```ts
'use server'
import { runAction } from '@/server/action'
import { recordDecision, type RecordDecisionInput } from '@/server/usecases'

export async function recordDecisionAction(input: RecordDecisionInput) {
  return runAction({ surface: 'console', revalidate: ['/console'] }, (ctx) => recordDecision(ctx, input))
}
```

`runAction` authorises (the surface gate), runs the use-case (which validates), revalidates the paths, and returns an `ActionResult`: `{ ok: true, data }` or `{ ok: false, code, message, details }`. An unexpected error becomes a plain `error` with no detail, so nothing from a record reaches the browser. Keep the action file next to the page that uses it. An action keeps its name through the flow: "Record decision" produces the toast "Decision recorded".

A server action is a public endpoint. Anyone signed in can call it with any arguments, whatever the page showed them. So an action never takes a user id, a role or an organisation id from its arguments (the desk's client id is the one exception, and the scoped store checks the assignment), and never trusts a hidden field. Ids of deals, parties and reports are fine: the use-case looks them up with `dealFor` and `partyFor`, which answer `not_found` for anything the person may not see.

On a buyer link page use `runLinkAction(token, { revalidate }, (ctx) => useCase(ctx, input))`. For an upload, read the file in the action and pass `bytes` and `contentType` to `uploadPartyDocument`. Next limits a server action's body to 1 MB by default, so the upload needs either `experimental.serverActions.bodySizeLimit` in `next.config.ts` or a route handler that calls `getLinkContext`.

## Sessions and role gates

- `src/server/access.ts` holds the rules as pure functions: `surfaceAllows`, `roleRequiresMfa`, `mfaSatisfied`, `gateFor`, `homePathFor`, `aalFromClaim`. Change who may open a surface there, and in `access.test.ts`.
- `homePathFor` is the one rule for a person's home: where sign-in lands, and where "Go to my home" leads. A brokerage-type organisation whose sector has its own workspace goes there when it is open to it (`/dealer` and `/dealer/officer` for `ae.dpms`; `/provider` and `/provider/officer` for `ae.csp` and `ae.auditors`; officers and deputies to the officer page, everyone else to the staff page), and otherwise to `/app` or `/console`. It reads `sectorPackId` from the session (the organisation's first sector pack). Personas carry no home of their own. `access.test.ts` checks every persona's home, and every role's home in every demo organisation, is a built page.
- `src/server/session.ts`: `getCaller()` and `requireRole(surface)`. Local mode reads the persona cookie `il_persona`. Supabase mode reads the Supabase session (`readSupabaseSession`, `src/server/auth`): the person and the assurance level from the sign-in provider, the membership from the database.
- Every surface layout renders `<SurfaceFrame surface=... sections=...>`. It redirects a signed-out visitor to `/sign-in`, shows the calm "This area is for ..." page (`NotForYou`) for a wrong role, and otherwise renders the shell. This decides what is shown. It does not stop the page from rendering, so the page gates itself with `getPageContext` (see the top of this guide).
- A surface nested in another (billing inside the workspace) renders `<NotForYou embedded />` from its page, so there is one `main` on the page.
- Local mode: the cookie names one of the personas in `src/server/personas.ts` and nothing else. No value of it signs anyone in as a person of Demo Estates. Supabase mode without sign-in settings throws `NotConfiguredError`, so every gated page fails closed. With them, `/sign-in` takes an email and password (or emails a link), and `pathAfterSignIn` (`src/server/access.ts`) sends every role that needs the second factor to `/auth/second-factor` first. A surface reached at `aal1` shows `NotForYou` with "Enter your code".
- Supabase mode: a signed-in person's use-cases run on a store bound to them (`personBase()` in `src/server/context.ts`, `src/server/auth/bound-store.ts`): every read and write of a table as that person with their session's assurance level, under row-level security, wrapped by the same scoping as in local mode. Events are still appended as the service role (the database computes the chain); the app's guards decide what a person may append. The system port stays on the service role. Local mode is unchanged.

| Surface | Path | Who |
|---|---|---|
| workspace | `/app` | Everyone in a brokerage |
| console | `/console` | Brokerage officer, deputy, owner (owner reads, cannot decide) |
| billing | `/app/billing` | Brokerage owner |
| developer | `/developer` | Anyone in a developer organisation |
| desk | `/desk` | Managed service owner, admin, officer, deputy |
| admin | `/admin` | Platform owner, admin |

The sector workspaces built after M6 reuse these gates rather than adding surfaces: `/dealer` (dealer sales, M12) and `/provider` (engagement staff, M13) render `SurfaceFrame surface="workspace"`; `/dealer/officer` and `/provider/officer` render `surface="console"`. Each page also checks `workspaceOpenFor` (`src/config/availability.ts`): the dealer, CSP and auditor workspaces open only for demo organisations (`DEMO_ONLY_WORKSPACES`), and everyone else gets the calm "not open" page. `AVAILABILITY` in the same file is the one list the site and sign-up read: only `ae.real_estate` is `open`. A pack's `status` never decides what is open.

### A page for one record answers 404 before anything streams

A `loading.tsx` starts the response with status 200 before the page can call `notFound()`, so an unknown id would get the not-found page with status 200. So no `loading.tsx` sits above a page for one record:

- The console keeps its list pages and `loading.tsx` in `src/app/console/(main)` and its record pages (`decisions/[dealId]`, `inspection/[id]`, `matches/[partyId]/[reference]`, `parties/[id]`, `policies/[topic]`, `reports/[id]`, `risk/versions/[version]`, `training/[courseId]`) in `src/app/console/(detail)`. Addresses are unchanged.
- The workspace, developer, dealer, desk, admin, onboarding and provider surfaces keep their list pages and `loading.tsx` in a `(main)` group (`src/app/app/(main)`, `src/app/developer/(main)`, `src/app/dealer/(sales)/(main)`, `src/app/dealer/officer/(main)`, and so on); their record pages (`/app/deals/[id]`, `/app/parties/[id]`, `/developer/files/[id]`, `/dealer/sales/[id]`, `/dealer/customers/[id]`, `/dealer/officer/sales/[id]`, `/dealer/officer/customers/[id]`, `/dealer/officer/suppliers/[id]`, `/desk/clients/[orgId]`, `/desk/console/...`, `/admin/organisations/[id]`, `/onboarding/[step]`, `/provider/engagements/[id]`, `/provider/officer/[id]`) sit outside it. Addresses are unchanged.
- An unknown id and an id the viewer may not see get the same answer: `notFound()`, a real 404 with the shared not-found page. A use-case answers `not_found` alike for both, and `recordOrNull` (`src/components/shell/record.ts`) turns that (and a malformed id) into null for the page. No record page renders a "not found" card of its own.
- Read the id from the address with `recordId(segment)` (same file), never `decodeURIComponent`: a segment such as `%25` reaches the page as `%`, decoding it again throws, and the answer would be a 500 instead of the 404 any other unknown id gets. `recordId` passes a broken escape on as it is and the use-case answers `not_found`. `src/test/boundaries.test.ts` fails if a page, route handler or console screen calls `decodeURIComponent`.
- The route-level skeleton lives inside the page instead: after the `notFound()` check, the page hands the rest of its work to `<RecordSuspense>` (`src/components/shell/RecordSuspense.tsx`), which streams it under a shared skeleton. Never call `notFound()` inside it: by then the response has started.

```tsx
const view = await recordOrNull(partyForAgent(page.ctx, { partyId }))
if (view === null) notFound()
return <RecordSuspense>{async () => { const t = await getTranslations('workspace'); return <div>...</div> }}</RecordSuspense>
```

- `src/test/boundaries.test.ts` finds every page under a dynamic segment and fails if one sits under a `loading.tsx`, does not call `notFound()`, renders its own "not found" card, or lacks `<RecordSuspense>` after its last `notFound()`. The console and desk console record pages do the same through their shared screen (see below).

### One set of console screens for the console and the desk

The console's pages and the desk's client console show the same screens. The body of each one lives in `src/components/console/screens/<Name>Screen.tsx` and takes a `ConsoleScope` (`src/components/console/scope.ts`): the context the page already gated, the base path its links start from (`/console` or `/desk/console`), the banner to show on top (the desk's client banner, nothing on the console), the lists the surface has (a back link to a missing list goes to the console home) and the server actions its forms post to. The page does the rest:

```tsx
export default async function DeskPartyPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await getPageContext('desk', await deskClientInSession())
  if (page === null) return null
  const open = await openDeskConsole(page.ctx)          // named officer only; otherwise the calm "closed" page
  if (open.scope === null) return open.unavailable
  const render = await PartyScreen({ scope: open.scope, params: await params })  // reads the record
  if (render === null) notFound()
  return <RecordSuspense>{render}</RecordSuspense>                                  // renders under the skeleton
}
```

- The console builds its scope with `consoleScope(ctx)` (`src/app/console/scope.ts`), the desk with `openDeskConsole(ctx)` (`src/app/desk/console/parts.tsx`). A screen never reads the session, never builds a context and never picks its surface.
- A record screen reads its record and returns null for one the reader may not see, or a render function. The page answers `notFound()` for null and opens `<RecordSuspense>` with the render function, so the 404 comes before anything streams. A list screen renders in one call.
- The desk's actions (`src/app/desk/console/actions.ts`) run in the client in the session and call the `desk*` use-cases, never the console's directly. A new form on a shared screen needs an entry in `ConsoleActions` and both an action on the console and one on the desk.
- "Raise a report" is on the reports list (`raiseReport`, the subject chosen in the form) and on the decision and party pages (`RaiseReportSection` in `src/components/console/RaiseReport.tsx`, posting to `raiseReportAbout` with the page's own deal or party bound in). Both run `flagSuspicion` on the console and `deskFlagSuspicion` on the desk, so the gates are the same. The section shows only to someone who may decide (`reportTypesForOfficer`).
- The desk's activity lines (`deskConsole`, `deskClientService`) are filtered in the use-case: lines about a report (`DESK_REPORT_ACTIONS`: drafted, made ready, filed) reach only the client's named officer or approved deputy. An officer who only assists at the client gets the other lines and no gap where a report line was. The client's last activity time they see (`serviceFor`) is read from the client's events without the officer-only ones, so report work does not move it. Whether they should see the desk's activity at all is open question 101.
- Links inside a screen start from `scope.base`. Shared parts take a base too: `matchHref`, `queueHref`, `PackRows`, `ExportForm`, `PolicyEditor`, `BuyerFilePanel`.

## Pages, shells and the rail

- `src/config/nav.ts` lists every rail item per surface, with `built: true | false`. A rail item that is not built is served by the surface's `[...rest]/page.tsx` as a "not built yet" page. When you build one: add `page.tsx` at its path and set `built: true`.
- `src/components/shell/SurfaceShell.tsx` is the one client component of the shell (rail, footer for the 248px and the 72px rail, command palette). It takes every word as a prop.
- The rail (`AppShell` in `packages/ui`) is as tall as the window. Only its nav scrolls: the brand above it and the footer below it (search, the person, sign out) stay in view on a short screen. `e2e/smoke.spec.ts` checks this at 1440 by 900.
- A rating (low, medium, high) shows `LevelIcon` (`src/components/shell/LevelIcon.tsx`), three rising bars, beside its words. Lucide's `SignalLow` read as a comma at 16px.
- A summary row is 6 + 3 + 3 of twelve columns (`md:grid-cols-12`, `md:col-span-6`, `md:col-span-3`), never identical tiles (brief 6.5). Cards sit 24 apart (`gap-6`).
- `src/components/BrandMark.tsx` is the only place the logo is rendered from.
- Use components from `@identlayer/ui` and theme utilities only. Status is an icon plus a label. One shadow, `shadow-floating`, for floating layers.
- Touch targets (brief 6.11, `--site-target`): a `Button` or `IconButton` of size `sm` is drawn 32px and takes touches on an invisible area 44px tall (44 by 44 for the icon button), centred on it, on every pointer (`smallHitArea` in `packages/ui/src/cx.ts`). Its look stays small. Keep 12px clear above and below a small button so the area does not reach over a neighbour, and do not put one inside a parent that clips (`overflow-hidden`). Sizes `md` and `lg` grow to 44px on coarse pointers. `e2e/targets.spec.ts` checks it.

## Copy

- All copy is in `src/messages/en/<surface>.json`: `marketing`, `link`, `workspace`, `console`, `developer`, `files`, `desk`, `admin`, `billing`, `auth`, `onboarding`, `system`, `common`, `inspection`, `programme`, `api`, `reuse`, `dealer`, `csp`, `auditors`. `src/i18n/messages.test.ts` also fails on a key written twice in one object, which `JSON.parse` would hide. (`buyer.json`, the M2 placeholder for the link page, was removed when `link.json` replaced it.)
- Keys are typed (`src/i18n/types.d.ts`). A missing key fails `tsc`. Use `getTranslations('<surface>')` in server components.
- Only `common` and `system` are sent to the browser (`clientMessages`). A client component that needs other words takes them as props. This keeps console wording away from people who must not see it.
- No key contains a dot. Sentence case, plain words, no em dashes, no exclamation marks. `src/i18n/messages.test.ts` checks these.
- Numbers, money and dates are formatted in code with `src/i18n/format.ts` and passed in. A message never uses `#` or `{x, number}`. Plurals: `t('key', plural(count))` with a message of the form `{count, plural, one {One deal} other {{n} deals}}`.
- A null price is shown as "Price not set" (`common.money.notSet`). Prices live in `src/config/plans.ts` and nowhere else.
- Email copy is in `system.json` under `email`, filled in by the use-case that sends it (`_links.ts` shows how). The page title and description are under `system.meta`.

## Gateways

`src/server/gateways`. Use-cases reach them through `ctx.gateways`.

| Gateway | Local mode | Production |
|---|---|---|
| identity | Simulator: deterministic, scripted per party (`pass`, `fail`, `partial_match`), everything labelled "Simulated check" | Sumsub client from core. Needs `SUMSUB_APP_TOKEN`, `SUMSUB_SECRET_KEY`, `SUMSUB_LEVEL_<KIND>_<TIER>`. Screening returns `not_available` (seam) |
| lists | The demo list snapshot from core | Seam: returns no snapshots until list sources are confirmed |
| email | Outbox file, shown at `/dev/outbox` | Resend. Needs `RESEND_API_KEY`, `EMAIL_FROM` |
| storage | Files under the data directory. Written only by `uploadPartyDocument` and `issueBuyerFile` | Seam (`createSupabaseStorage`) |
| billing | Plans from config, checkout closed | Same. Seam for Stripe |

Webhook: `POST /api/webhooks/sumsub`. Logic in `src/server/webhooks/sumsub.ts`. Needs `SUMSUB_WEBHOOK_SECRET`; without it the route answers 503. A body over 1 MB is refused with 400 before it is read as a webhook. The signature is checked over the raw text, duplicates are dropped by the hash of the body, and nothing from the body is logged. It never answers a failure of its own with 401, 403 or 404.

## Data modes and the seed

- `IDENTLAYER_DATA_MODE`: `local` (default) or `supabase` (the Postgres store and Supabase Auth; throws `NotConfiguredError` without their settings, see `docs/SUPABASE.md`).
- Local mode keeps everything in `.data` (or `IDENTLAYER_DATA_DIR`): `local.json`, `seed.json`, `outbox.json`, `simulator.json`, `uploads/`. It seeds itself on first use.
- `pnpm --filter @identlayer/compliance seed:reset` deletes the data directory and seeds again. `IDENTLAYER_SEED_CLOCK` pins the seed's "today". The seed is deterministic for a given clock.
- The seed (`src/server/seed.ts`) goes through the use-cases, so every row has its events. Demo people are in `src/server/personas.ts`. Names contain "Demo", references start with `DEMO-`.

## Tests

| Command | What it runs |
|---|---|
| `pnpm --filter @identlayer/compliance typecheck` | `tsc`, including `e2e` and `scripts` |
| `pnpm --filter @identlayer/compliance test` | Vitest: use-cases, the review's tests (`src/server/review.test.ts`), seed, gates, gateways, webhook, messages, nav, boundaries |
| `pnpm --filter @identlayer/compliance build` | Production build |
| `E2E_PORT=3206 E2E_DATA_NAME=story-e2e E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3206' node_modules/.bin/playwright test --project=story` | One deal across every surface (`e2e/story.spec.ts`), against the build already made. Each surface's own spec (`link`, `console`, `workspace`, `files`, `account`) runs the same way; see the top of each file |
| `pnpm --filter @identlayer/compliance e2e` | Playwright, `e2e/smoke.spec.ts` and `e2e/review.spec.ts`, against a production build on port 3217, local mode, fresh seed, own data directory. The review file fetches every rail path as each person outside compliance and searches the HTML and the router payload for report ids, types and wording; it reads the report ids and the outbox from the run's own data directory (`E2E_DATA_NAME`) and fails if it finds no report id |
| Each surface's own spec (`link`, `console`, `workspace`, `files`, `account`, `story`, `inspection`, `desk`, `programme`, `api`, `site`, `reuse`, `csp-auditors`, `dealer`, `store`, `second-factor`, `emergency`) | `E2E_PORT=<port> E2E_DATA_NAME=<name> E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p <port>' node_modules/.bin/playwright test --project=<name>`, against the build already made. The top of each spec gives its own variant: `link` adds its fixtures script, `desk` seeds with `IDENTLAYER_SEED_DESK_DEMO=1`, `reuse` starts a second server (`E2E_REUSE_OFF_URL` points the flag-off test at it when it is not on 3116), `store` and `second-factor` need a Postgres server (see the top of `e2e/store.spec.ts` and `e2e/second-factor.spec.ts`); `second-factor` uses the fake sign-in provider |
| `operator` and `targets` | `E2E_PORT=<port> E2E_DATA_NAME=<name> NEXT_DIST_DIR=<dir> E2E_SERVER_COMMAND='IDENTLAYER_SEED_OPERATOR_DEMO=1 IDENTLAYER_SEED_DESK_DEMO=1 node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p <port>' node_modules/.bin/playwright test --project=operator --project=targets`. `operator` is the operator queue; `targets` checks every small button (`size="sm"`) on every screen that draws one, at 390 and 1440: drawn 32px, a touch area at least 44 by 44 that answers as the button at its top, middle and bottom. A new screen with a small button goes in its `SCREENS` list |
| Streamed pages in e2e | React holds each streamed part of a page in a hidden `<div hidden id="S:n">` and reveals it up to 300 ms later. On a loaded machine the client can render the part first, so for that moment the page holds a second, hidden copy and a strict locator finds two. Every spec calls `streamed(page)` from `e2e/helpers.ts` after each `goto` and `reload`, which waits for the hidden holders to go (`signInAs` does it after the sign-in page and after landing home). Do the same in a new spec: `src/test/e2e-streamed.test.ts` fails on a `goto` or `reload` not followed by it, except one that only reads the status |
| Build directories | Every run builds into its own `NEXT_DIST_DIR`. `next build` and `next typegen` rewrite `next-env.d.ts` to point at that directory: put it back to `.next` afterwards (`next typegen` with no `NEXT_DIST_DIR` refreshes `.next/types`), or `tsc` fails once the directory is deleted |
| Times on the Postgres store | The database stamps `created_at` with its own clock, not `ctx.now` (`TEST_CLOCK`). A `*.postgres.test.ts` that needs a new row inside a period or time window builds the window from the real date and runs the use-case at that time (`asAt(who, new Date())`), as the emergency access and inspection pack tests of `bound-coverage.postgres.test.ts` do. A window fixed on the test clock passes on the day it was written and fails the day after |
| `MILESTONE=m3 pnpm --filter @identlayer/compliance screens` | Screenshots at 1440 and 390 into `docs/screens/m3/`. Add pages in `e2e/screens.spec.ts` |
| `GALLERY=empty`, `GALLERY=filled` or `GALLERY=recent` with `--project=gallery` | Screenshots of the M7 to M14 surfaces (inspection, programme, desk, API settings, reuse, dealer, provider) at 390 and 1440, scale 2, into `docs/screens/<surface>/`: the first screen of each page and its key sections, not one tall full page. A section named in the spec that is not on the page fails the run. `GALLERY_DIR` writes elsewhere, so a check run does not rewrite `docs/screens`. The empty run is on a fresh desk seed; the filled run adds `--project=programme --project=inspection` before it. See the top of `e2e/gallery.spec.ts`. `GALLERY=recent`, on a fresh desk seed, takes the surfaces added after M14: emergency access (`account/admin-emergency*`), the audit page's emergency access section, "Raise a report" and the document read on the decision and party pages of the console and the desk, and the framed 404s (`not-found/`). `SECOND_FACTOR_SHOTS=docs/screens/account` on `e2e/second-factor.spec.ts` (Postgres) writes sign-up, the second factor steps, the framed 404 and 400 before it and the reset approval on `/app/team`, with the secret and QR code masked |

## Routes that exist

| Route | Reads |
|---|---|
| `/` | `SECTOR_PACKS`, `PLANS` |
| `/sign-in`, `/sign-up` | Demo personas (local mode); `signInWithPasswordAction`, `sendMagicLinkAction` (supabase mode, `/sign-in`); `signUpWithSupabaseAction` (supabase mode with a sign-in service, `/sign-up`) |
| `/l/[token]`, `POST /l/[token]/upload` | `getLinkContext`, `linkFlowView`, `giveLinkConsent`, `runIdentityCheck`, `declareOwner`, `declareSourceOfFunds`, `uploadLinkDocument`, `submitLinkFlow` |
| `/app/deals`, `/app/deals/new`, `/app/deals/[id]`, `/app/parties`, `/app/parties/[id]`, `/app/team`, `/app/settings` | `agentWork`, `dealStatusForAgent`, `createDeal`, `addParty`, `issuePartyLink`, `recordPayment`, `workspaceTeam`; on `/app/team` an owner also sees and approves second factor resets (`secondFactorResetsForOwner`, `approveSecondFactorReset`, supabase mode) |
| `/console/queue`, `/console/matches`, `/console/matches/[partyId]/[reference]`, `/console/parties`, `/console/parties/[id]`, `/console/decisions`, `/console/decisions/[dealId]`, `/console/reports`, `/console/reports/[id]`, `/console/monitoring`, `/console/audit` | The console use-cases (`_console.ts` helpers). "Raise a report" on the decision and party pages: `reportTypesForOfficer`, then `flagSuspicion` through `raiseReportAboutAction` |
| `/console/parties/[id]/documents/[sha256]`, `/desk/console/parties/[id]/documents/[sha256]` (route handlers) | `partyDocumentForOfficer`, `deskPartyDocument`. A download (`attachment`, `nosniff`, `sandbox`), never shown inside the app; an empty 404 for everyone else; 409 with the console's words for a document that no longer matches its hash. A HEAD gets 405: Next would otherwise answer it with the GET and log a read that sent nothing |
| `/developer/files/[id]`, `/developer/files/[id]/pdf`, `/developer/verify`, `/developer/projects`, `/developer/brokers`, `/developer/settings`, `/app/files/[id]/pdf`, `/f/[fileNumber]` | `buyerFiles`, `developerPortal`, `publicFileCheck` |
| `/onboarding`, `/onboarding/[step]`, `POST /onboarding/upload`, `/admin/*`, `/desk/queue`, `/desk/clients/[orgId]` | `onboarding`, `officerApproval`, `platformAdmin`, `desk`, `deskAccount`, `billingAccount` |
| `/contact` (marketing) | `requestWalkthrough` (no Ctx: takes its parts, like `signUpOrganisation`) |
| `/app` | `dealsForAgent` |
| `/app/billing` | `plansForBilling` |
| `/console` | `queueForOfficer` |
| `/developer` | `sharedFilesForDeveloper` |
| `/desk` | `clientsForDesk` |
| `/admin` | `organisationsForPlatform` |
| `/status` | `getHealth`, `getSystemStatus` |
| `/dev/outbox` | `listOutbox` (local mode only, 404 otherwise) |
| `/api/webhooks/sumsub` | `handleSumsubWebhook` |
| `/console/inspection`, `/console/inspection/[id]`, `/console/inspection/[id]/zip`, `/console/inspection/[id]/pdf` (M7) | `inspectionPageForOfficer`, `exportInspectionPack`, `inspectionPackForOfficer`, `downloadInspectionPack`. Named officer or deputy only; the pack includes the business risk assessment, policies and training once they are held (`programmeRecordsHeld` in core). The independent audit is always listed as not held. `record/access-log.json` lists every read of an issued file and every read made under emergency access, by time, each row's `kind` saying which (`file_read`, `emergency_read`); an emergency read names what was read by kind and id only, with its grant (holder, reason, start, end), never a report's content |
| `/console/risk`, `/console/risk/versions/[version]`, `/console/policies`, `/console/policies/[topic]` (and its `save` and `document/[version]` route handlers), `/console/training`, `/console/training/[courseId]` (M8) | `businessRisk*`, `saveBusinessRiskDraft`, `signOffBusinessRisk`, `policiesForOfficer`, `policyForOfficer`, `savePolicyVersion`, `approvePolicy`, `policyDocumentForOfficer`, `trainingForOfficer`, `courseForOfficer`, `saveCourse`, `recordTrainingCompletion` |
| `/desk`, `/desk/queue`, `/desk/clients/[orgId]`, `/desk/console`, `/desk/console/decisions/[dealId]`, `/desk/console/matches/[partyId]/[reference]`, `/desk/console/reports/[id]`, `/desk/console/reused` (M9, M10) | `deskConsole.ts`: `openDeskClient`, `deskConsole`, `deskRecordDecision`, `deskRecordMatchDecision`, `deskFlagSuspicion`, `deskMarkReportReady`, `deskMarkReportFiled`, `deskRunScreening`, `deskAssessPartyRisk`, `deskServiceView`, `orderDeskQueue`. Every desk action is written to the desk's record |
| `/desk/console/parties`, `/desk/console/parties/[id]` (and `files/[id]/pdf`), `/desk/console/monitoring`, `/desk/console/audit`, `/desk/console/inspection`, `/desk/console/inspection/[id]` (and its `zip` and `pdf` handlers), `/desk/console/risk`, `/desk/console/risk/versions/[version]`, `/desk/console/policies`, `/desk/console/policies/[topic]` (and its `save` and `document/[version]` handlers), `/desk/console/training`, `/desk/console/training/[courseId]` (M9, with M7 and M8) | The console's own read use-cases, through the shared screens, and the desk's work use-cases: `deskVerifySourceOfFunds`, `deskRecordEnhancedCheck`, `deskRecordSourceOfWealth`, `deskRescreenParties`, `deskIssueBuyerFile`, `deskShareBuyerFile`, `deskWithdrawBuyerFileShare`, `deskBuyerFilePdf`, `deskPartyDocument`, `deskExportInspectionPack`, `deskDownloadInspectionPack`, `deskSaveBusinessRiskDraft`, `deskSignOffBusinessRisk`, `deskSavePolicyVersion`, `deskApprovePolicy`, `deskPolicyDocument`, `deskSaveCourse`, `deskRecordTrainingCompletion`. Each checks the officer is the client's named officer or approved deputy, runs the console's use-case (which writes the client's record, access log and officer-only events), then writes the desk's record |
| `/desk/console/decisions`, `/desk/console/matches`, `/desk/console/reports` (desk lists) | The console's `decisionsForOfficer`, `matchesForOfficer`, `reportsForOfficer` and `reportSubjects`, through the shared `DecisionsScreen`, `MatchesScreen` and `ReportsScreen`. "Raise a report" posts to `deskRaiseReportAction`, which calls `deskFlagSuspicion`: the client's named officer or approved deputy only (an officer who only assists gets `not_permitted`), then `flagSuspicion` with its own gates (`requireNamedOfficer`, the officer approval), its officer-only draft and `report.draft_created` event in the client's record, then an officer-only `desk.report_raised` line on the desk's record with the report id and never the grounds. A refusal writes nothing on either record |
| `/l/[token]` reuse step, `/console/reused` (M10) | `reuseOfferForLink`, `shareReusedIdentity`, `withdrawReuseConsent`, `reusedIdentitiesForOfficer`. Behind the `reusableIdentity` flag (`src/config/flags.ts`), demo organisations only |
| `/dealer`, `/dealer/sales/new`, `/dealer/sales/[id]`, `/dealer/customers`, `/dealer/customers/[id]`, `/dealer/officer`, `/dealer/officer/sales/[id]`, `/dealer/officer/customers`, `/dealer/officer/customers/[id]`, `/dealer/officer/suppliers`, `/dealer/officer/suppliers/[id]` (M12) | `dealerSales.ts`, `dealerOfficer.ts`, `dealerSuppliers.ts`. A sale is a deal row of sector `ae.dpms` (open question 87) |
| `/provider`, `/provider/engagements/new`, `/provider/engagements/[id]`, `/provider/officer`, `/provider/officer/[id]` (M13) | `engagements.ts`, `engagementReview.ts`. An engagement is a deal row of sector `ae.csp` or `ae.auditors` (open question 88) |
| `/app/settings/api`, `/app/settings/api/reference`, `/api/v1/*` (M14) | `apiKeys.ts`, `apiWebhooks.ts`, `apiDeals.ts`. Every `/api/v1` route goes through `serveOperation` (`src/server/api/serve.ts`): key, scope, rate limit, idempotency, then the use-case with an API context that acts as an agent on a masked store. `openapi.json`, the `[...rest]` not-found answer and the scheduler's `jobs/webhooks` (needs `IDENTLAYER_JOBS_SECRET`) are the only exceptions, each pinned in `src/test/boundaries.test.ts`. See `docs/API.md` |
| `/auth/callback` (store work) | `src/server/auth/callback.ts`. Supabase mode only |
| `/auth/second-factor` (store work) | `src/server/auth/second-factor.ts`, `startSecondFactorAction`, `verifySecondFactorAction`, `requestSecondFactorResetAction`. Set up an authenticator app or enter its code, or ask for a reset. Supabase mode only |
| `/design` | The style guide (owned by the design system work) |
| `/about`, `/how-it-works`, `/real-estate`, `/inspection`, `/coming-next`, `/pricing`, `/security`, `/guides`, `/guides/[slug]`, `/privacy`, `/terms` (marketing) | Copy in `marketing.json` and `src/components/marketing`. `/pricing` reads `PLANS` (prices not set). The three old sector addresses redirect to `/coming-next` (`next.config.ts`) |
| `/admin/approvals`, `/admin/plans`, `/admin/usage`, `/admin/packs`, `/admin/lists`, `/admin/emergency`, `/admin/organisations/[id]` | `approvalsForPlatform`, `plansForPlatform`, `usageForPlatform`, `packsForPlatform`, `listsForPlatform`, `emergencyForPlatform` (suspend, read only, reinstate, each with a written reason), `platformOrganisation` |
| `/admin/operator` (the operator queue, open question 114) | `operatorQueueForPlatform`, `markOperatorTaskDone` (`src/server/usecases/operatorQueue.ts`). Platform owners and admins only (`requirePlatformStaff`). Each `operator.remove_account` and `operator.remove_membership` task on the platform's chain (`recordOperatorTask`, written by `_undo.ts`), with how many times the app tried it (kept in the task's summary, "Tried 3 times"; null for a task written before tries were kept), the person by display name and id, and the organisations they belong to now. "Record as done" writes a new `operator.task_done` event on the platform's chain through the system port, its subject the task's id (`operatorTaskId`: a uuid derived from the kind, the person and the time); the task's own event is never changed. A second "done" for the same task is a conflict, also when two are pressed at the same moment: the read and the write are one `atomically`, and the database keeps one `operator.task_done` per task (`events_operator_task_done_once`, `20261210190000_operator_queue_events.sql`). Nobody signed in may write an `operator.*` event or one about an `operator_task` (the events insert policy); only the server does. A membership task also shows where to take the person out: the organisations where they are officer with no approval on record (`officerWithoutApproval`), read live, since an event's summary may hold no identifier. `IDENTLAYER_SEED_OPERATOR_DEMO=1` seeds two tasks |
| `/admin/emergency` (emergency access, brief section 5), `/admin/emergency/[id]`, the emergency access section of `/console/audit` | `requestEmergencyAccess`, `emergencyAccessForPlatform`, `emergencyRecordForPlatform`, `emergencyAccessForOfficer` (`src/server/usecases/emergencyAccess.ts`). A platform owner or admin opens one customer organisation with a written reason (10 to 500 characters) for 1, 4, 8 or 24 hours. One live grant per person per organisation: two requests at the same moment give one grant and one `conflict` (the local store's check, and the exclusion constraint `emergency_access_one_live_grant` in supabase mode). The grant is written by the system port (`grantEmergencyAccess`) and the database stamps its start; the grant and the platform's own `platform.emergency_access.granted` event are one transaction in supabase mode, so no grant stands that the platform's chain does not show. `/admin/emergency/[id]` opens only the holder's own live grant and reads through `ctx.emergencyReader` (core `scopeStoreToEmergencyAccess`): read only, report metadata but no payload or grounds, the newest 50 events of the chain (`EMERGENCY_RECORD_EVENTS`) with the total, and every read is written to the customer's access log. The customer's named officer, deputy and owner see each grant, its reason, its time limit and what was read on `/console/audit`; nobody else does. Open questions 106 to 110 |
| Any other address (marketing catch-all `(marketing)/[...missing]`) | The site's calm 404, signed in or not; signed in, its one link is "Go to my home" |
| Any other address under a surface (`[...rest]` in `/app`, `/console`, `/developer`, `/desk`, `/admin`, `/dealer`, `/dealer/officer`, `/provider`, and `/provider/officer/[id]/[...rest]`) | The surface's own `not-found.tsx`: the 404 inside the rail, leading to the person's own home (see "404 pages" below) |
| `/address-not-readable` | Where `src/proxy.ts` sends an address Next cannot decode, with status 400 (see "404 pages" below) |

## 404 pages

- Inside a surface, a 404 keeps the frame. Every surface layout (`/app`, `/console`, `/developer`, `/desk`, `/admin`, `/onboarding`, `/dealer`, `/dealer/officer`, `/provider`, `/provider/officer`) has a `not-found.tsx` beside it that renders `<SurfaceNotFound />` (`src/components/shell/NotFound.tsx`): the rail stays, and the one action is "Go to my home" (`homePathFor`). An unknown record, a record the person may not see and an address no page serves all read the same, word for word. `src/components/shell/not-found.test.ts` checks every layout has one.
- The surfaces' catch-alls (`[...rest]`) are dynamic and call `notFound()` for anything that is not a rail item still to build, after the page's own gate. Someone the surface is not for gets the layout's calm "This area is for" page, and a signed-out visitor is sent to sign in, as on every other address of the surface. `/provider/officer` cannot have a catch-all beside its `[id]` record page (Next does not allow one), so its catch-all sits beneath it, `provider/officer/[id]/[...rest]`, gated as the console: `/provider/officer/a/b` gets the officer frame's 404, and staff get its calm "This area is for" page. A single unknown segment is the record page's own 404.
- Outside every surface, an unknown address is the marketing site's calm 404, signed in or not. The catch-all `(marketing)/[...missing]` has its own `not-found.tsx`, which reads the session (`callerForNotFound`) and gives a signed-in person "Go to my home" (`notFoundFrameFor`) in place of the site's home page. `(marketing)/not-found.tsx` and the marketing layout read nothing, so every other marketing page stays static; `not-found.test.ts` pins both. `src/app/not-found.tsx` is the 404 of last resort (for example `/dev/outbox` outside local mode): calm when signed out, and inside the quiet signed-in frame (brand, person, sign out) with "Go to my home" when signed in.
- An address with a broken percent escape (`%E0%A4%A`, a lone `%`) made Next's router throw before any of our code ran: a raw 500. `src/proxy.ts` runs before that step, only on paths with a `%`, and rewrites such an address to `/address-not-readable` with status 400: the same calm page, framed for a signed-in person, naming nothing from the address. A well formed escape passes through untouched. Under `/api/v1` the proxy answers the API's own JSON error instead (400 `invalid_request`, `x-request-id`, `no-store`), never a page. `src/proxy.test.ts` and `e2e/smoke.spec.ts` check both.
- A person whose role needs the second factor and who has not given it yet (`aal1`) meets a signed-in 404 that names neither them nor their organisation and leads to `/auth/second-factor`, as the "Enter your code" page does (`notFoundFrameFor` in `src/components/shell/not-found-frame.ts`, checked in `not-found.test.ts`).

## Routes still to build

Every rail item is built (`built: true` in `src/config/nav.ts` for all of them since M8), and every route the earlier tables listed now exists (see "Routes that exist"). What is left is not a new address but work behind addresses that exist:

| Where | What is missing | Waiting on |
|---|---|---|
| `/app/billing` | Checkout, seats, verification bundles and invoices through Stripe behind `ctx.gateways.billing`. Today the page shows the plans from `src/config/plans.ts` and says checkout is closed | Prices (`PLANS` has none set) |
| Supabase mode | Supabase Auth itself is untested; the use-cases have run on the bound store, the API and reusable identity on the Postgres store (`docs/SUPABASE.md`); the API's own records and the reuse provider are still seams (see "Seams") | A hosted project |

## Seams

| Seam | Where | Waiting on |
|---|---|---|
| Supabase store | `getSupabaseStore()` in `src/server/data.ts`: the Postgres store in `packages/db` on `SUPABASE_DB_URL`. Signed-in people get a store bound to them (every statement as that person, with their session's assurance level, under row-level security), wrapped by `scopeStoreToCaller` and `maskOfficerMaterial`. Supplier files, programme records and engagement entries are stored (`20261209110000_append_order.sql`) and officers write them on a bound store (`20261209130100_officer_records_and_recovery.sql`). Only the platform accepts an officer approval or writes its own events (`20261209120000_platform_records.sql`). The main use-cases, the desk, the developer workspace, the admin screens, the team page, billing, the inspection pack, onboarding, screening and the dealer, provider and auditor workspaces have run on the bound store, and the API and reusable identity on the Postgres store (`bound-usecases.postgres.test.ts`, `bound-coverage.postgres.test.ts`, `bound-sectors.postgres.test.ts`, `bound-api-reuse.postgres.test.ts`). A sale's status for sales staff is read from the sale, not from decision rows they cannot read; a deal the API starts is the API client's (`deals.api_client`). The plan is written through `ctx.system.recordPlanChoice`, screening rows through `ctx.system.recordScreening` | A hosted project, open questions 19 and 20. See `docs/SUPABASE.md` |
| Supabase sign-in and MFA | `readSupabaseSession()` in `src/server/session.ts` and `src/server/auth`: provider, session mapping, sign-up, `/auth/callback`, `/sign-in`, `/auth/second-factor`. Tested against a fake provider (`fake-provider.ts`) only. Sign-up screen and a second factor reset (requested on `/auth/second-factor`, approved by another owner on `/app/team`, both run end to end with the fake provider in `e2e/second-factor.spec.ts`). The accounts gateway invites people through the Auth admin API and takes an invitation back when the membership or the approval after it fails, trying three times and then recording it for an operator (`src/server/auth/accounts.ts`, `src/server/usecases/_undo.ts`), tested against a stand-in only; it looks people up by email from `auth.users` in the database (open question 111). An invited officer sets no password (open question 112) | A hosted project, open questions 102, 103 and 104 |
| API store in Supabase | `getSupabaseApiStore()`: every API call answers 503 `not_configured` in supabase mode | Open question 75 |
| Webhook job scheduler | `POST /api/v1/jobs/webhooks` exists; nothing calls it on a schedule | Open question 74 |
| Sumsub reusable identity sharing | Not configured; only the simulator shares | Open questions 80 and 81 |
| Supabase storage | `createSupabaseStorage()` | Same |
| Sumsub screening | `screen()` in `identity-sumsub.ts` | Open question 22c |
| Confirmed sanctions lists | `createConfirmedListsGateway()` | List sources (open questions on lists) |
| Stripe checkout | `createBillingGateway().startCheckout` | Prices |
| Webhook seen-store in the database | `getSumsubWebhookDeps()` | Supabase store |
| Link rate limit across processes | `getLinkContext()` | A shared counter. The address comes from `x-real-ip`, then `x-forwarded-for`: confirm which header the host sets and cannot be spoofed before launch |
| Logging the read of an uploaded document in the access log | `partyDocumentForOfficer` writes an officer-only `document.read` event; the access log holds reads of issued files only | Open question 105 |
