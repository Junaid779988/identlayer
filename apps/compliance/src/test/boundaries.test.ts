/**
 * Lint-style rules, as tests, so `pnpm test` fails when a page reaches past
 * the use-cases. Pages, layouts, route handlers and components get data one
 * way only: getContext() (or getLinkContext()) and then a use-case.
 */
import fs from 'node:fs'
import path from 'node:path'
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
    expect(recordPages.length).toBeGreaterThanOrEqual(12)
    const problems = recordPages.filter((file) => loadings.some((dir) => rel(file).startsWith(`${dir}/`))).map(rel)
    expect(problems).toEqual([])
    /* And every list page that had a loading state still has one. */
    for (const surface of ['app/console', 'app/desk', 'app/admin', 'app/onboarding']) expect(loadings.some((dir) => routeDir(dir) === surface), surface).toBe(true)
  })

  it('the buyer link and the public file check read through their own gate and a use-case', () => {
    const link = ui.filter((file) => rel(file).startsWith('app/l/') && /\/(page|route)\.tsx?$/.test(rel(file)))
    expect(link.length).toBeGreaterThanOrEqual(2)
    for (const file of link) expect(fs.readFileSync(file, 'utf8'), rel(file)).toMatch(/getLinkContext\(|runLinkAction\(|uploadLinkDocument|openPartyLink/)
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
