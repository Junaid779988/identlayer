/**
 * Brief 6.5, "Space and layout": "Spacing rules: 64 between page sections (96
 * on marketing pages); 24 between cards". The theme's spacing unit is 4px
 * (`--spacing: 4px` in `packages/ui/theme.css`), so 64 is step 16 (`gap-16`)
 * and 24 is step 6 (`gap-6`). Brief 6.5 also sets "a 12-column grid with 24px
 * gutters", so a twelve column grid keeps `gap-6` between its columns once they
 * sit side by side (`lg:gap-6`), and stacks them 64 apart below that.
 *
 * Before the spacing pass (10 December 2026) every console screen root used
 * `gap-12` (48), the console home `gap-8` (32) and row card lists `gap-3` (12).
 *
 * What this test holds, on the console, desk, workspace, dealer, provider and
 * developer surfaces (`SCOPE` below):
 *
 * 1. Page roots: the first plain element a page (`page.tsx`, `loading.tsx`,
 *    `error.tsx`) or a screen component (`*Screen`, `DealsBoard`,
 *    `ReusedIdentities`, the record skeleton `RecordSkeleton`, and the whole-page
 *    states `ConsoleUnavailable`, `WorkspaceClosed` and `PlannedPage`) returns, through any wrapping component, stacks its
 *    sections with `gap-16`.
 * 2. Section columns: the main column of a twelve column grid
 *    (`lg:col-span-8` with `flex-col`) stacks its sections with `gap-16`, and
 *    the grid itself is `gap-16` stacked and `gap-6` (24, the gutter) side by
 *    side.
 * 3. Card lists: an element whose items are all cards (`RowCard`, `IndexCard`,
 *    `SummaryCard`, `DecisionCard`, an element drawn by hand with a row, index
 *    or summary card radius and a card face, or a component of the same file
 *    that returns one, directly or through `li` and links) spaces them with
 *    `gap-6` at every breakpoint.
 * 4. No element in scope stacks with `gap-12` (48), which is neither step.
 *
 * Dense mode tables are not cards, so their rows keep their own density:
 * brief 6.7 "Tables: dense mode only, for officers who prefer it (toggle in the
 * page header), built with TanStack Table", and brief 6.2 "Calm for buyers,
 * fast for officers. ... The console is keyboard-friendly and has a dense
 * mode." Gaps inside a card (28 to 32 of padding, brief 6.5 and 6.6) are not
 * page sections and are not checked. Deliberate departures are listed in
 * `DEPARTURES` with their reason and in `docs/STATUS.md`.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const src = path.resolve(import.meta.dirname, '..')

/** The six surfaces of the task: their routes and the components only they draw. */
const SCOPE = [
  'app/console',
  'app/desk',
  'app/app',
  'app/dealer',
  'app/provider',
  'app/developer',
  'components/console',
  'components/desk',
  'components/workspace',
  'components/dealer',
  'components/sectors',
  'components/inspection',
  'components/programme',
  'components/reuse',
  'components/files',
  // The skeleton every record page above shows while it loads.
  'components/shell/RecordSuspense.tsx',
  // The page every catch-all on these surfaces draws for a planned address.
  'components/shell/PlannedPage.tsx',
]

/** Places that keep another step on purpose: `path:line-fragment` to the reason. Each is also in docs/STATUS.md. */
const DEPARTURES: Readonly<Record<string, string>> = {}

const CARDS = new Set(['RowCard', 'IndexCard', 'SummaryCard', 'DecisionCard'])
const HAND_CARD = /(^|\s)rounded-(row|index|summary)(\s|$)/
// Whole pages drawn by a shared component: the desk console with no client open, a closed engagement workspace, and
// the page for an address that is planned but not built (every surface's catch-all).
const ROOT_COMPONENTS = /(Screen|^DealsBoard|^ReusedIdentities|^RecordSkeleton|^ConsoleUnavailable|^WorkspaceClosed|^PlannedPage)$/

function files(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  if (fs.statSync(dir).isFile()) return [dir]
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return files(full)
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [full] : []
  })
}
const rel = (file: string): string => path.relative(src, file).split(path.sep).join('/')

type El = ts.JsxElement | ts.JsxSelfClosingElement
const tagOf = (el: El): ts.JsxTagNameExpression => (ts.isJsxElement(el) ? el.openingElement.tagName : el.tagName)
const attrsOf = (el: El): ts.JsxAttributes => (ts.isJsxElement(el) ? el.openingElement.attributes : el.attributes)
const tagName = (el: El): string => tagOf(el).getText()
const intrinsic = (el: El): boolean => /^[a-z]/.test(tagName(el))

/** Every string literal in the className expression, joined: alternatives of a condition are read together. */
function classOf(el: El): string {
  const parts: string[] = []
  for (const attr of attrsOf(el).properties) {
    if (!ts.isJsxAttribute(attr) || attr.name.getText() !== 'className' || attr.initializer === undefined) continue
    const visit = (node: ts.Node): void => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) parts.push(node.text)
      else if (ts.isTemplateExpression(node)) {
        parts.push(node.head.text)
        node.templateSpans.forEach((span) => {
          visit(span.expression)
          parts.push(span.literal.text)
        })
      } else ts.forEachChild(node, visit)
    }
    visit(attr.initializer)
  }
  return parts.join(' ')
}

const tokens = (cls: string): string[] => cls.split(/\s+/).filter(Boolean)
const baseGaps = (cls: string): string[] => tokens(cls).filter((tok) => /^gap-\d+$/.test(tok))
const screenGaps = (cls: string): string[] => tokens(cls).filter((tok) => /^(sm|md|lg|xl|2xl):gap-\d+$/.test(tok))
const stacks = (cls: string): boolean => /\bflex-col\b/.test(cls) || /(^|\s)grid(\s|$)/.test(cls)

function unwrap(node: ts.Node): ts.Node {
  let current = node
  while (ts.isParenthesizedExpression(current) || ts.isAsExpression(current)) current = current.expression
  return current
}

/** JSX elements an expression can evaluate to: both sides of a condition, the right of `&&`, fragments opened. */
function jsxOf(node: ts.Node | undefined): El[] {
  if (node === undefined) return []
  const n = unwrap(node)
  if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) return [n]
  if (ts.isJsxFragment(n)) return n.children.flatMap((child) => childElements(child))
  if (ts.isConditionalExpression(n)) return [...jsxOf(n.whenTrue), ...jsxOf(n.whenFalse)]
  if (ts.isBinaryExpression(n) && (n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || n.operatorToken.kind === ts.SyntaxKind.BarBarToken || n.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken))
    return [...jsxOf(n.left), ...jsxOf(n.right)]
  if (ts.isJsxExpression(n)) return jsxOf(n.expression)
  // A render function: `return async () => (...)` and `<RecordSuspense>{async () => (...)}</RecordSuspense>`.
  if (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) return returnedJsx(n)
  if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'map') {
    const fn = n.arguments[0]
    if (fn !== undefined && (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn))) return returnedJsx(fn)
  }
  return []
}

/** The JSX child elements of a JSX child: elements, fragments, and `{...}` expressions (maps and conditions). */
function childElements(child: ts.JsxChild): El[] {
  if (ts.isJsxText(child)) return []
  return jsxOf(child)
}
const childrenOf = (el: El): El[] => (ts.isJsxElement(el) ? el.children.flatMap((child) => childElements(child)) : [])

/** JSX that a function returns from its own body (not from nested functions). */
function returnedJsx(fn: ts.FunctionLikeDeclaration): El[] {
  if (fn.body === undefined) return []
  if (!ts.isBlock(fn.body)) return jsxOf(fn.body)
  const found: El[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node)) return
    if (ts.isReturnStatement(node)) found.push(...jsxOf(node.expression))
    ts.forEachChild(node, visit)
  }
  fn.body.statements.forEach(visit)
  return found
}

/** The first plain elements reached from an element, through wrapping components (providers, suspense, frames). */
function firstPlain(el: El, depth = 0): El[] {
  if (intrinsic(el)) return [el]
  if (depth > 4) return []
  // Every child: a render function's early returns (a "not available" card) sit beside the page itself.
  return childrenOf(el).flatMap((kid) => firstPlain(kid, depth + 1))
}

/** True when the element is, or opens onto, a card: through `li`, links and same-file components. */
function isCard(el: El, local: Map<string, El[]>, depth = 0): boolean {
  if (depth > 4) return false
  const name = tagName(el)
  if (CARDS.has(name)) return true
  // A card drawn by hand: an element with a card radius from brief 6.6 (row 14, index 20, summary 24) and a card face
  // (a border or a fill). Evidence cards (12) belong to the file spine, which is joined by its line, and are not counted.
  if (intrinsic(el) && HAND_CARD.test(classOf(el)) && /(^|\s)(border|bg-[a-z0-9-]+)(\s|$)/.test(classOf(el))) return true
  if (local.has(name)) return (local.get(name) ?? []).some((root) => isCard(root, local, depth + 1))
  if (name === 'li' || name === 'NextLink' || name === 'Link' || name === 'Fragment') {
    const kids = childrenOf(el)
    return kids.length > 0 && isCard(kids[0]!, local, depth + 1)
  }
  return false
}

type Finding = { where: string; rule: string; cls: string }

function inspect(file: string): {
  findings: Finding[]
  roots: number
  lists: number
} {
  const text = fs.readFileSync(file, 'utf8')
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const findings: Finding[] = []
  const name = rel(file)
  const where = (el: El): string => `${name}:${String(sf.getLineAndCharacterOfPosition(el.getStart(sf)).line + 1)}`
  const isRouteFile = /(^|\/)(page|loading|error|not-found)\.tsx$/.test(name)

  // Same-file components and what they return.
  const functions: Array<{
    name: string
    fn: ts.FunctionLikeDeclaration
    exportedDefault: boolean
  }> = []
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionDeclaration(node) && node.body !== undefined) {
      const mods = ts.getModifiers(node) ?? []
      functions.push({
        name: node.name?.text ?? 'default',
        fn: node,
        exportedDefault: mods.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword),
      })
    } else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer !== undefined && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) {
      functions.push({
        name: node.name.text,
        fn: node.initializer,
        exportedDefault: false,
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  const local = new Map<string, El[]>()
  for (const entry of functions) if (/^[A-Z]/.test(entry.name)) local.set(entry.name, returnedJsx(entry.fn))

  // 1. Page roots.
  const roots = new Set<El>()
  for (const entry of functions) {
    if (!((isRouteFile && entry.exportedDefault) || ROOT_COMPONENTS.test(entry.name))) continue
    for (const returned of returnedJsx(entry.fn)) for (const root of firstPlain(returned)) roots.add(root)
  }
  for (const root of roots) {
    const cls = classOf(root)
    if (!stacks(cls) || baseGaps(cls).length === 0) continue
    const twelve = /\bgrid-cols-12\b/.test(cls)
    const ok = baseGaps(cls).every((g) => g === 'gap-16') && screenGaps(cls).every((g) => g.endsWith(':gap-16') || (twelve && g.endsWith(':gap-6')))
    if (!ok)
      findings.push({
        where: where(root),
        rule: 'page root: sections 64 apart (gap-16)',
        cls,
      })
  }

  // 2 to 4. Every plain element.
  let lists = 0
  const all: El[] = []
  const collect = (node: ts.Node): void => {
    if ((ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) && intrinsic(node)) all.push(node)
    ts.forEachChild(node, collect)
  }
  collect(sf)
  for (const el of all) {
    if (roots.has(el)) continue
    const cls = classOf(el)
    if (!stacks(cls)) continue
    const gaps = [...baseGaps(cls), ...screenGaps(cls)]
    if (/\bflex-col\b/.test(cls) && /\blg:col-span-8\b/.test(cls)) {
      if (!gaps.every((g) => g.endsWith('gap-16')))
        findings.push({
          where: where(el),
          rule: 'section column: sections 64 apart (gap-16)',
          cls,
        })
      continue
    }
    if (/\blg:grid-cols-12\b/.test(cls) && baseGaps(cls).length > 0 && !childrenOf(el).some((kid) => CARDS.has(tagName(kid)))) {
      const ok = baseGaps(cls).every((g) => g === 'gap-16') && screenGaps(cls).every((g) => g.endsWith(':gap-6') || g.endsWith(':gap-16'))
      if (!ok)
        findings.push({
          where: where(el),
          rule: 'section grid: 64 stacked (gap-16), 24 gutters side by side (lg:gap-6)',
          cls,
        })
      continue
    }
    const items = childrenOf(el)
    if (items.length > 0 && items.every((item) => isCard(item, local)) && gaps.length > 0) {
      lists += 1
      if (!gaps.every((g) => g.endsWith('gap-6')))
        findings.push({
          where: where(el),
          rule: 'card list: cards 24 apart (gap-6)',
          cls,
        })
      continue
    }
    if (gaps.some((g) => g.endsWith('gap-12')))
      findings.push({
        where: where(el),
        rule: 'gap-12 (48) is neither 64 between sections nor 24 between cards',
        cls,
      })
  }
  return {
    findings: findings.filter((f) => !Object.keys(DEPARTURES).some((key) => f.where.startsWith(key))),
    roots: roots.size,
    lists,
  }
}

const scoped = SCOPE.flatMap((dir) => files(path.join(src, dir)))

describe('brief 6.5 spacing on the console, desk, workspace, dealer, provider and developer surfaces', () => {
  it('finds the files, page roots and card lists', () => {
    expect(scoped.some((file) => rel(file) === 'app/console/(main)/page.tsx')).toBe(true)
    expect(scoped.some((file) => rel(file) === 'components/console/screens/PartiesScreen.tsx')).toBe(true)
    const totals = scoped.map(inspect).reduce(
      (sum, r) => ({
        roots: sum.roots + r.roots,
        lists: sum.lists + r.lists,
      }),
      { roots: 0, lists: 0 },
    )
    expect(totals.roots).toBeGreaterThan(50)
    expect(totals.lists).toBeGreaterThan(30)
  })

  it('puts 64 between page sections and 24 between cards, with no 48 stacks', () => {
    const problems = scoped.flatMap((file) => inspect(file).findings).map((f) => `${f.where} ${f.rule} [${f.cls}]`)
    expect(problems).toEqual([])
  })

  it('counts a row card drawn by hand as a card', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacing-fixture-'))
    try {
      const page = path.join(dir, 'Parts.tsx')
      fs.writeFileSync(
        page,
        `export function Parts() { return (<ul className="flex flex-col gap-3">{xs.map((x) => (<li key={x} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4">{x}</li>))}</ul>) }`,
      )
      expect(inspect(page).findings.map((f) => f.rule.split(':')[0])).toEqual(['card list'])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('fails on a page root or card list off the brief steps', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacing-fixture-'))
    try {
      const page = path.join(dir, 'page.tsx')
      fs.writeFileSync(
        page,
        `export default function P() { return (<div className="flex flex-col gap-12"><ul className="flex flex-col gap-3">{xs.map((x) => (<li key={x}><RowCard>{x}</RowCard></li>))}</ul><div className="grid gap-12 lg:grid-cols-12 lg:gap-6"><div className="flex flex-col gap-12 lg:col-span-8" /></div></div>) }`,
      )
      const rules = inspect(page).findings.map((f) => f.rule.split(':')[0])
      expect(rules).toEqual(['page root', 'card list', 'section grid', 'section column'])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
