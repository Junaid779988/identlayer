/**
 * Lint-style rules, as tests, so `pnpm test` fails when a page reaches past
 * the use-cases. Pages, layouts, route handlers and components get data one
 * way only: getContext() (or getLinkContext()) and then a use-case.
 */
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const src = path.resolve(import.meta.dirname, '..')

function files(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return files(full)
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : []
  })
}
const rel = (file: string): string => path.relative(src, file).split(path.sep).join('/')
const isTest = (file: string): boolean => /\.test\.tsx?$/.test(file)

/** Everything that renders or answers a request. The style guide is another team's and holds no data. */
const ui = [...files(path.join(src, 'app')), ...files(path.join(src, 'components'))].filter((file) => !isTest(file) && !rel(file).startsWith('app/design/'))

const BANNED: [RegExp, string][] = [
  [/from ['"][^'"]*server\/data['"]/, 'imports the store (server/data). Use getContext() and a use-case.'],
  [/from ['"][^'"]*server\/(local-host|org-store|ctx-factory|system|seed)['"]/, 'imports store plumbing. Use getContext() and a use-case.'],
  [/\b(getStore|openLocalStore|getSupabaseStore|createLocalStore|createLocalHost|scopeStoreToCaller|scopeStoreToOrg|createSystemPort)\b/, 'touches the store directly.'],
  [/from ['"][^'"]*platform\/local-store['"]/, 'imports the local store from core.'],
  [/\bctx\.store\b|\.store\.(deals|parties|reports|events|decisions|screenings|payments|links)\b/, 'reads a store collection. That belongs in a use-case.'],
  [/from ['"][^'"]*server\/usecases\/_/, 'imports a use-case helper. Import use-cases from server/usecases.'],
  [/from ['"][^'"]*server\/gateways(\/[^'"]*)?['"]/, 'imports a gateway. Gateways are reached through a use-case.'],
]

describe('pages and components', () => {
  it('finds the files to check', () => {
    expect(ui.length).toBeGreaterThan(20)
    expect(ui.some((file) => rel(file) === 'app/console/(main)/page.tsx')).toBe(true)
    expect(ui.some((file) => rel(file) === 'app/console/(detail)/parties/[id]/page.tsx')).toBe(true)
  })

  it('never import the store, its plumbing or a gateway', () => {
    const problems: string[] = []
    for (const file of ui) {
      const text = fs.readFileSync(file, 'utf8')
      for (const [pattern, why] of BANNED) if (pattern.test(text)) problems.push(`${rel(file)} ${why}`)
    }
    expect(problems).toEqual([])
  })

  it('catches a bare store import when one is written', () => {
    const bad = "import { getStore } from '@/server/data'\nconst deals = await (await getStore()).deals.list(orgId)"
    expect(BANNED.some(([pattern]) => pattern.test(bad))).toBe(true)
    expect(BANNED.some(([pattern]) => pattern.test("import { queueForOfficer } from '@/server/usecases'"))).toBe(false)
  })

  it('use logical properties only, never left or right', () => {
    const physical = /(?<![\w-])(?:[mp][lr]|left|right|border-[lr]|rounded-[lr]|rounded-[tb][lr]|text-left|text-right|float-left|float-right)-(?:\d|\[|px|auto)|(?<![\w-])text-(?:left|right)(?![\w-])/
    const problems = ui.filter((file) => physical.test(fs.readFileSync(file, 'utf8'))).map(rel)
    expect(problems).toEqual([])
  })

  it('hold no em dashes and no hard-coded shadow', () => {
    const everything = files(src).filter((file) => !rel(file).startsWith('app/design/') && !rel(file).startsWith('design-demo/'))
    const dashes = everything.filter((file) => /[\u2014]/.test(fs.readFileSync(file, 'utf8'))).map(rel)
    expect(dashes).toEqual([])
    const shadows = ui.filter((file) => /\bshadow-(?!floating\b)[a-z0-9[]/.test(fs.readFileSync(file, 'utf8'))).map(rel)
    expect(shadows).toEqual([])
  })
})

describe('pages under a surface', () => {
  /*
   * Next renders a page even when its layout decides not to show it, and the
   * page's output travels to the browser in the document's data. So the
   * layout's gate protects nothing by itself: every page gates itself.
   */
  const SURFACE_DIRS = ['app/app/', 'app/console/', 'app/developer/', 'app/desk/', 'app/admin/', 'app/onboarding/', 'app/dealer/', 'app/provider/']
  const pages = ui.filter((file) => /\/page\.tsx$/.test(rel(file)) && SURFACE_DIRS.some((dir) => rel(file).startsWith(dir)))
  /* Route handlers under a surface (PDFs, documents) answer data too: each one gates itself the same way. */
  const routes = ui.filter((file) => /\/route\.ts$/.test(rel(file)) && SURFACE_DIRS.some((dir) => rel(file).startsWith(dir)))

  it('each gate themselves with getPageContext(), or are the gated "not built yet" page', () => {
    expect(pages.length).toBeGreaterThanOrEqual(40)
    for (const dir of SURFACE_DIRS) expect(pages.some((file) => rel(file).startsWith(dir)), dir).toBe(true)
    const problems = pages
      .filter((file) => {
        const text = fs.readFileSync(file, 'utf8')
        /* Either "return null" or, for onboarding, a redirect away inside the same branch. */
        const gated = /await getPageContext\(/.test(text) && /=== null\) (return|\{[^}]*\bredirect\()/.test(text)
        return !gated && !/<PlannedPage\b/.test(text)
      })
      .map(rel)
    expect(problems).toEqual([])
  })

  it('route handlers under a surface gate themselves before they read anything', () => {
    expect(routes.length).toBeGreaterThanOrEqual(3)
    const problems = routes.filter((file) => !/await (getPageContext|getContext|runAction)\(/.test(fs.readFileSync(file, 'utf8'))).map(rel)
    expect(problems).toEqual([])
  })

  it('a page for one record sits under no loading.tsx, so an unknown id answers 404 before streaming starts', () => {
    /* A loading.tsx starts the response (200) before the page can call notFound(). See PlannedPage.tsx. */
    const loadings = ui.filter((file) => /\/loading\.tsx$/.test(rel(file))).map((file) => path.dirname(rel(file)))
    const routeDir = (dir: string): string => dir.replace(/\/\([^)]*\)/g, '')
    const recordPages = pages.filter((file) => /\/\[[^\].]+\]\//.test(rel(file)) && /\bnotFound\(\)/.test(fs.readFileSync(file, 'utf8')))
    expect(recordPages.length).toBeGreaterThanOrEqual(24)
    const problems = recordPages.filter((file) => loadings.some((dir) => rel(file).startsWith(`${dir}/`))).map(rel)
    expect(problems).toEqual([])
    /* And every list page that had a loading state still has one. */
    for (const surface of ['app/console', 'app/desk', 'app/admin', 'app/onboarding', 'app/app', 'app/developer', 'app/dealer', 'app/dealer/officer', 'app/provider', 'app/provider/officer']) {
      expect(loadings.some((dir) => routeDir(dir) === surface), surface).toBe(true)
    }
  })

  /*
   * Every page for one record under a surface: a page under a dynamic segment.
   * Each one answers an unknown id, and an id the viewer may not see, with
   * notFound(): a real 404, the same for both, so a record outside a person's
   * reach looks exactly like one that does not exist.
   */
  /* A catch-all beneath a record page (provider/officer/[id]/[...rest]) is a surface's 404 for deeper addresses, not a record page. */
  const recordPages = pages.map(rel).filter((name) => /\/\[[^\].]+\]\//.test(name) && !/\/\[\.\.\.[^\]]+\]\/page\.tsx$/.test(name))
  /* The surfaces that used to answer with a "not found" card of their own and status 200. Each must stay covered. */
  const FORMER_SOFT_404 = [
    'app/app/deals/[id]/page.tsx',
    'app/app/parties/[id]/page.tsx',
    'app/developer/files/[id]/page.tsx',
    'app/dealer/(sales)/sales/[id]/page.tsx',
    'app/dealer/(sales)/customers/[id]/page.tsx',
    'app/dealer/officer/sales/[id]/page.tsx',
    'app/dealer/officer/customers/[id]/page.tsx',
    'app/dealer/officer/suppliers/[id]/page.tsx',
  ]

  it('finds every record page, the former soft 404s among them', () => {
    expect(recordPages.length).toBeGreaterThanOrEqual(24)
    for (const name of FORMER_SOFT_404) expect(recordPages, name).toContain(name)
    for (const dir of ['app/app/', 'app/developer/', 'app/dealer/', 'app/console/', 'app/desk/', 'app/admin/', 'app/onboarding/', 'app/provider/']) {
      expect(recordPages.some((name) => name.startsWith(dir)), dir).toBe(true)
    }
  })

  it('every record page answers a missing or hidden record with notFound(), never a "not found" card of its own', () => {
    const problems: string[] = []
    for (const name of recordPages) {
      const text = fs.readFileSync(path.join(src, name), 'utf8')
      if (!/\bnotFound\(\)/.test(text)) problems.push(`${name} does not call notFound()`)
      /* The old soft 404s: a card of the page's own with status 200. */
      if (/data-testid="[a-z-]*not-found"|testId="[a-z-]*not-found"|file-not-available|<NotFound\b/.test(text)) problems.push(`${name} renders its own "not found" card`)
    }
    expect(problems).toEqual([])
    const loadings = ui.filter((file) => /\/loading\.tsx$/.test(rel(file))).map((file) => path.dirname(rel(file)))
    expect(recordPages.filter((name) => loadings.some((dir) => name.startsWith(`${dir}/`)))).toEqual([])
  })

  it('every record page streams its body under a skeleton, after the notFound() check', () => {
    /*
     * RecordSuspense (components/shell/RecordSuspense.tsx) is the route-level
     * skeleton these pages lost with their loading.tsx. The console and desk
     * console record pages hand their body to a shared screen
     * (components/console/screens): the screen reads the record and returns
     * null or a render function, and the page opens the boundary after its
     * notFound(), like every other record page.
     */
    const problems: string[] = []
    for (const name of recordPages) {
      const text = fs.readFileSync(path.join(src, name), 'utf8')
      const lastNotFound = text.lastIndexOf('notFound()')
      const suspense = text.indexOf('<RecordSuspense')
      if (suspense === -1) problems.push(`${name} has no <RecordSuspense>`)
      else if (suspense < lastNotFound) problems.push(`${name} opens <RecordSuspense> before its last notFound()`)
    }
    expect(problems).toEqual([])
    const wrapper = fs.readFileSync(path.join(src, 'components/shell/RecordSuspense.tsx'), 'utf8')
    expect(wrapper).toMatch(/<Suspense fallback=\{<RecordSkeleton/)
  })

  it('read a record id from the address through recordId(), so a broken escape is a 404 and not an error page', () => {
    /* decodeURIComponent throws on "%E0%A4%A": a 500 where an unknown id must answer 404 (components/shell/record.ts). */
    const readers = ui.filter((file) => /^(app\/|components\/console\/screens\/)/.test(rel(file)) && /\.(ts|tsx)$/.test(file))
    const problems = readers.filter((file) => /\bdecodeURIComponent\(/.test(fs.readFileSync(file, 'utf8'))).map(rel)
    expect(problems).toEqual([])
  })

  it('the buyer link and the public file check read through their own gate and a use-case', () => {
    const link = ui.filter((file) => rel(file).startsWith('app/l/') && /\/(page|route)\.tsx?$/.test(rel(file)))
    expect(link.length).toBeGreaterThanOrEqual(2)
    for (const file of link) expect(fs.readFileSync(file, 'utf8'), rel(file)).toMatch(/getLinkContext\(|openLinkPage\(|runLinkAction\(|uploadLinkDocument|openPartyLink/)
    const check = fs.readFileSync(path.join(src, 'app/f/[fileNumber]/page.tsx'), 'utf8')
    expect(check).not.toMatch(/getPageContext\(|ctx\.store/)
  })

  it('never call getContext(), which is for server actions and throws where a page should show nothing', () => {
    const problems = pages.filter((file) => /\bgetContext\(/.test(fs.readFileSync(file, 'utf8'))).map(rel)
    expect(problems).toEqual([])
  })

  it('the "not built yet" page checks the gate before it says anything', () => {
    const text = fs.readFileSync(path.join(src, 'components/shell/PlannedPage.tsx'), 'utf8')
    expect(text.indexOf('requireRole(surface)')).toBeGreaterThan(-1)
    expect(text.indexOf('requireRole(surface)')).toBeLessThan(text.indexOf('navItemFor(surface'))
  })
})

describe('scheduler routes', () => {
  /*
   * Every route a scheduler calls takes the one jobs secret (jobSecret:
   * IDENTLAYER_JOBS_SECRET, or CRON_SECRET), so one scheduler setting reaches
   * them all. The billing usage route read IDENTLAYER_JOBS_SECRET alone.
   */
  const jobRoutes = ui.filter((file) => /^app\/api\/(v1\/)?jobs\/.*route\.ts$/.test(rel(file)))

  it('finds them', () => {
    expect(jobRoutes.map(rel)).toContain('app/api/jobs/billing-usage/route.ts')
    expect(jobRoutes.map(rel)).toContain('app/api/v1/jobs/[job]/route.ts')
  })

  it('check the shared jobs secret', () => {
    const problems = jobRoutes.filter((file) => {
      const text = fs.readFileSync(file, 'utf8')
      return !/\bjobAuthorised\(/.test(text) || !/\bjobSecret\(\)/.test(text) || /process\.env\[/.test(text)
    })
    expect(problems.map(rel)).toEqual([])
  })
})

describe('the public API under /api/v1', () => {
  /*
   * An API route answers a key holder, never a session. Every operation goes
   * through serveOperation (key, scope, rate limit, idempotency, then the
   * use-case with an API context that acts as an agent on a masked store).
   * Three routes are not operations, and each is pinned here.
   */
  const routes = ui.filter((file) => /^app\/api\/v1\/.*\/route\.ts$/.test(rel(file)))
  const NOT_OPERATIONS: Record<string, RegExp> = {
    'app/api/v1/openapi.json/route.ts': /openApiDocument\(/,
    'app/api/v1/[...rest]/route.ts': /apiNotFound\(/,
    'app/api/v1/jobs/webhooks/route.ts': /if \(!jobAuthorised\([^)]*\)[^)]*\)\) return apiNotFound/,
    'app/api/v1/jobs/[job]/route.ts': /if \(!jobAuthorised\([^)]*\)[^)]*\)\) return apiNotFound/,
  }

  it('finds the handlers', () => {
    expect(routes.length).toBeGreaterThanOrEqual(10)
    for (const file of Object.keys(NOT_OPERATIONS)) expect(routes.map(rel)).toContain(file)
  })

  it('serve every exported method through serveOperation or the shared error answers', () => {
    const problems: string[] = []
    for (const file of routes) {
      const name = rel(file)
      const text = fs.readFileSync(file, 'utf8')
      const pinned = NOT_OPERATIONS[name]
      if (pinned !== undefined) {
        if (!pinned.test(text)) problems.push(`${name} lost its pinned shape`)
        continue
      }
      const methods = [...text.matchAll(/export const (GET|POST|PUT|PATCH|DELETE) = [^\n]*/g)]
      if (methods.length === 0) problems.push(`${name} exports no method through serveOperation`)
      for (const [line] of methods) if (!/serveOperation\(request, '[A-Za-z]+'/.test(line)) problems.push(`${name}: ${line}`)
      if (/export (async )?function (GET|POST|PUT|PATCH|DELETE)\b/.test(text)) problems.push(`${name} answers a method outside serveOperation`)
    }
    expect(problems).toEqual([])
  })

  it('never reach a session, a page context, the use-cases or the API context directly', () => {
    const problems = routes
      .filter((file) => /getPageContext\(|getContext\(|runAction\(|getCaller\(|from ['"]@\/server\/(usecases|session|context|action|api\/ctx|api\/handler)['"]/.test(fs.readFileSync(file, 'utf8')))
      .map(rel)
    expect(problems).toEqual([])
  })
})

describe('server-only modules', () => {
  it('mark the store, the session and the context as server-only', () => {
    for (const name of ['data.ts', 'session.ts', 'context.ts', 'action.ts']) {
      expect(fs.readFileSync(path.join(src, 'server', name), 'utf8'), name).toMatch(/^import 'server-only'$/m)
    }
  })
})

/*
 * Evidence and its event are one write (writes pass, 10 December 2026). A
 * use-case, or a method of the system port, that writes a row and also writes
 * an event must make every row write inside ctx.system.atomically (the
 * system port's own `transaction` or `account.atomically` there): in supabase
 * mode one database transaction, in local mode the local store's. Otherwise a
 * failure between the two leaves a row with no event, or the other way round.
 * An event on its own (a failure record, a read logged after the work, a
 * consent recorded before an outside call) may stand outside.
 */
describe('writes of a row and its event', () => {
  const ROW_WRITE = [
    /(^|\.)store\.(?!events\b)\w+\.(insert|update|append|remove)$/,
    /^(ctx|deps)\.system\.(record(?!OperatorTask)\w+|createOrganisation|addFirstOwner|grantEmergencyAccess|syncReportDrafts|setEmergencyState)$/,
  ]
  const EVENT_WRITE = [/^emit$/, /(^|\.)events\.append$/, /^event$/]
  const TRANSACTION = /(^|\.)(atomically|transaction)$/

  interface Unit {
    name: string
    rows: { line: number; covered: boolean }[]
    events: number
    /* Events written outside atomically, not in a catch clause and not in a helper function the unit defines (a helper is checked where it is called). */
    looseEvents: number[]
  }

  /*
   * Units that write an event on its own, outside a transaction, on purpose:
   * the consent recorded before the outside call that needs it
   * (shareReusedIdentity), and the platform's return of an officer upload,
   * which is a single event (recordOfficerApprovalCheck).
   */
  const STANDALONE_EVENTS = new Set(['server/usecases/shareReusedIdentity.ts shareReusedIdentity', 'server/system-account.ts recordOfficerApprovalCheck'])

  /** Every top-level function (and every method of an object, as in the system port) with the row and event writes inside it. */
  function units(fileName: string, text: string): Unit[] {
    const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true)
    const found = new Map<ts.Node, Unit>()
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression.getText(source).replace(/\s+/g, '')
        const isRow = ROW_WRITE.some((pattern) => pattern.test(callee))
        const isEvent = !isRow && EVENT_WRITE.some((pattern) => pattern.test(callee))
        if (isRow || isEvent) {
          let unit: ts.Node | null = null
          let covered = false
          let excused = false
          for (let parent = node.parent; parent !== undefined; parent = parent.parent) {
            if (ts.isCallExpression(parent) && TRANSACTION.test(parent.expression.getText(source).replace(/\s+/g, ''))) covered = true
            if (unit === null && ts.isCatchClause(parent)) excused = true
            if (unit === null && (ts.isArrowFunction(parent) || ts.isFunctionExpression(parent)) && parent.parent !== undefined && ts.isVariableDeclaration(parent.parent) && !ts.isSourceFile(parent.parent.parent.parent.parent)) excused = true
            if (unit === null && ts.isMethodDeclaration(parent)) unit = parent
            if (parent.parent === source) {
              unit ??= parent
              break
            }
          }
          if (unit !== null) {
            const entry = found.get(unit) ?? { name: unitName(unit, source), rows: [], events: 0, looseEvents: [] }
            const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1
            if (isRow) entry.rows.push({ line, covered })
            else {
              entry.events += 1
              if (!covered && !excused) entry.looseEvents.push(line)
            }
            found.set(unit, entry)
          }
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
    return [...found.values()]
  }

  function unitName(node: ts.Node, source: ts.SourceFile): string {
    if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.name !== undefined) return node.name.getText(source)
    if (ts.isVariableStatement(node)) return node.declarationList.declarations[0]?.name.getText(source) ?? 'statement'
    return 'statement'
  }

  function problemsIn(fileName: string, text: string): string[] {
    const withEvents = units(fileName, text).filter((unit) => unit.events > 0)
    const rows = withEvents.flatMap((unit) => unit.rows.filter((row) => !row.covered).map((row) => `${fileName}:${String(row.line)} ${unit.name} writes a row outside atomically beside an event`))
    /* The other half: a row inside atomically and its event written after it, outside. */
    const events = withEvents
      .filter((unit) => unit.rows.length > 0 && !STANDALONE_EVENTS.has(`${fileName} ${unit.name}`))
      .flatMap((unit) => unit.looseEvents.map((line) => `${fileName}:${String(line)} ${unit.name} writes an event outside atomically beside a row`))
    return [...rows, ...events]
  }

  const checked = [
    ...files(path.join(src, 'server', 'usecases')).filter((file) => !isTest(file)),
    path.join(src, 'server', 'system.ts'),
    path.join(src, 'server', 'system-account.ts'),
  ]

  it('finds the use-cases and the system port', () => {
    expect(checked.length).toBeGreaterThan(60)
    const all = checked.flatMap((file) => units(rel(file), fs.readFileSync(file, 'utf8')))
    expect(all.filter((unit) => unit.rows.length > 0 && unit.events > 0).length).toBeGreaterThan(40)
  })

  it('make every row write inside atomically when the same use-case writes an event', () => {
    const problems = checked.flatMap((file) => problemsIn(rel(file), fs.readFileSync(file, 'utf8')))
    expect(problems).toEqual([])
  })

  it('catches a row and its event written as two writes', () => {
    const bad = `export async function demo(ctx: Ctx) {\n  const row = await ctx.store.deals.insert(ctx.orgId, {})\n  await emit(ctx, { kind: 'deal.created' })\n}`
    /* Both halves of the pair are outside: the row and the event are each named. */
    expect(problemsIn('demo.ts', bad)).toHaveLength(2)
    const system = `export function port() { return { async make() { const row = await store.parties.update(o, i, {}); await event(o, {}) } } }`
    expect(problemsIn('demo.ts', system)).toHaveLength(2)
    const split = `export async function demo(ctx: Ctx) {\n  const row = await ctx.system.atomically(() => ctx.store.deals.insert(ctx.orgId, {}))\n  await emit(ctx, { kind: 'deal.created' })\n}`
    expect(problemsIn('demo.ts', split)).toEqual(['demo.ts:3 demo writes an event outside atomically beside a row'])
    const good = `export async function demo(ctx: Ctx) {\n  const created = (id: string) => emit(ctx, { kind: 'deal.created', id })\n  await ctx.system.atomically(async () => {\n    const row = await ctx.store.deals.insert(ctx.orgId, {})\n    await created(row.id)\n  })\n  try {\n    await later()\n  } catch {\n    await emit(ctx, { kind: 'deal.later_failed' })\n  }\n}`
    expect(problemsIn('demo.ts', good)).toEqual([])
  })
})
