/**
 * Brief 6.7 and 6.12: "/design" is a living catalogue, "Build each in
 * `packages/ui` and show every state on `/design`". This test fails when a
 * component exported from `@identlayer/ui` is drawn nowhere in the style guide
 * (catalogue pass, 10 December 2026; before it, `Logo`, `IndexTab` and
 * `MotionStyles` were drawn nowhere in `src/design-demo`).
 *
 * A component is a runtime export of `@identlayer/ui` that is a function with
 * a PascalCase name (`Logo`, `IndexTab`). Hooks (`useToast`), helpers
 * (`cx`, `contrastRatio`) and constants (`ICON_SIZE`, `STATUSES`) are not
 * components and are not held here. "Drawn" means its name is a JSX element
 * (`<Logo .../>`) in a file of `src/design-demo` or `src/app/design` that the
 * /design page imports (directly or through another such file), read with
 * the TypeScript parser, so a name in a comment, a string or an import alone
 * does not count.
 *
 * `NON_VISUAL` is the documented allowlist: components that draw nothing a
 * reader can see. Each entry says why, names the visible components that
 * render it (each of which must be drawn on /design), and is listed in
 * `docs/APP_GUIDE.md` ("The style guide"). An entry that is drawn directly on
 * /design, or that is not exported, fails the test, so the list cannot go
 * stale.
 */
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import * as ui from '@identlayer/ui'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DesignGuide } from './DesignGuide'

const here = import.meta.dirname
const repo = path.resolve(here, '../../../..')
const uiSrc = path.join(repo, 'packages/ui/src')

const NON_VISUAL: Readonly<Record<string, { why: string; renderedBy: readonly string[] }>> = {
  MotionStyles: {
    why: 'A style element holding the keyframes of brief 6.8; it draws nothing. Every component that animates renders it itself.',
    renderedBy: ['ToastProvider', 'Dialog', 'Tooltip', 'DropdownMenu', 'CommandPalette', 'FileSpine', 'CompletionCheck', 'AppShell'],
  },
}

function isComponentName(name: string): boolean {
  return /^[A-Z][a-z]/.test(name)
}

const components = Object.entries(ui)
  .filter(([name, value]) => typeof value === 'function' && isComponentName(name))
  .map(([name]) => name)
  .sort()

/**
 * The .tsx files the /design page reaches through its relative and `@/` imports,
 * starting at `src/app/design/page.tsx`, so a file no page imports does not count.
 */
function demoFiles(): string[] {
  const src = path.resolve(here, '..')
  const start = path.join(src, 'app/design/page.tsx')
  const seen = new Set<string>()
  const resolve = (from: string, spec: string): string | undefined => {
    const base = spec.startsWith('@/') ? path.join(src, spec.slice(2)) : spec.startsWith('.') ? path.resolve(path.dirname(from), spec) : undefined
    if (base === undefined) return undefined
    return [base, `${base}.tsx`, `${base}.ts`, path.join(base, 'index.tsx'), path.join(base, 'index.ts')].find((f) => fs.existsSync(f) && fs.statSync(f).isFile())
  }
  const walk = (file: string) => {
    if (seen.has(file)) return
    seen.add(file)
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    for (const statement of source.statements) {
      if ((ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) && statement.moduleSpecifier !== undefined && ts.isStringLiteral(statement.moduleSpecifier)) {
        const next = resolve(file, statement.moduleSpecifier.text)
        /* Only the style guide's own files: src/design-demo and src/app/design. */
        if (next !== undefined && (next.startsWith(here + path.sep) || next.startsWith(path.dirname(start) + path.sep))) walk(next)
      }
    }
  }
  walk(start)
  return [...seen].filter((file) => file.endsWith('.tsx') && !/\.test\.tsx?$/.test(file))
}

/** Names used as JSX elements in a file, with the import alias resolved (`Link as UiLink` counts as Link). */
function jsxNames(file: string): Set<string> {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const alias = new Map<string, string>()
  const names = new Set<string>()
  const visit = (node: ts.Node) => {
    if (ts.isImportSpecifier(node) && node.propertyName !== undefined) alias.set(node.name.text, node.propertyName.text)
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ts.isIdentifier(node.tagName)) names.add(node.tagName.text)
    ts.forEachChild(node, visit)
  }
  visit(source)
  return new Set([...names].map((name) => alias.get(name) ?? name))
}

const drawn = new Set(demoFiles().flatMap((file) => [...jsxNames(file)]))

describe('the /design catalogue', () => {
  it('finds the components of packages/ui', () => {
    expect(components.length).toBeGreaterThan(40)
    for (const name of ['Logo', 'IndexTab', 'StatusPill', 'AppShell', 'MotionStyles']) expect(components).toContain(name)
    for (const name of ['useToast', 'cx', 'contrastRatio', 'ICON_SIZE', 'STATUSES', 'matchStatus']) expect(components).not.toContain(name)
  })

  it('draws every component exported from packages/ui, apart from the documented non-visual ones', () => {
    const missing = components.filter((name) => !drawn.has(name) && !(name in NON_VISUAL))
    expect(missing).toEqual([])
  })

  it('keeps the non-visual allowlist honest', () => {
    const guide = fs.readFileSync(path.join(repo, 'docs/APP_GUIDE.md'), 'utf8')
    for (const [name, entry] of Object.entries(NON_VISUAL)) {
      expect(components, `${name} is exported`).toContain(name)
      expect(drawn.has(name), `${name} is drawn on /design, so take it off the list`).toBe(false)
      expect(entry.why.trim().length, name).toBeGreaterThan(20)
      expect(guide, `${name} is named in docs/APP_GUIDE.md`).toContain(`\`${name}\``)
      expect(entry.renderedBy.length, name).toBeGreaterThan(0)
      for (const parent of entry.renderedBy) {
        expect(drawn.has(parent), `${parent} is drawn on /design`).toBe(true)
        const file = fs.readdirSync(uiSrc).find((f) => f.endsWith('.tsx') && new RegExp(`export function ${parent}\\b`).test(fs.readFileSync(path.join(uiSrc, f), 'utf8')))
        expect(file, `${parent} is defined in packages/ui/src`).toBeDefined()
        expect(fs.readFileSync(path.join(uiSrc, file ?? ''), 'utf8'), `${parent} renders ${name}`).toContain(`<${name}`)
      }
    }
  })

  it('counts only files the /design page reaches, so an orphaned demo file cannot stand in for the page', () => {
    /* Review of the catalogue pass: a file left in src/design-demo that no page imports was counted as drawn. */
    const orphan = path.join(here, 'CatalogueOrphanFixture.tsx')
    fs.writeFileSync(orphan, "import { Logo } from '@identlayer/ui'\nexport const Orphan = () => <Logo />\n")
    try {
      expect(demoFiles()).not.toContain(orphan)
      expect(demoFiles()).toContain(path.join(here, 'LogoSection.tsx'))
    } finally {
      fs.rmSync(orphan, { force: true })
    }
  })

  it('reads JSX, not words: a name in a string, a comment or an import does not count', () => {
    const dir = fs.mkdtempSync(path.join(path.dirname(here), '.catalogue-fixture-'))
    try {
      const file = path.join(dir, 'Fixture.tsx')
      fs.writeFileSync(file, "import { Logo, Link as UiLink, IndexTab } from '@identlayer/ui'\n// <IndexTab />\nconst s = '<Logo />'\nexport const A = () => <UiLink href=\"#\">{s}</UiLink>\n")
      expect([...jsxNames(file)]).toEqual(['Link'])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('renders the logo, lockup and mark, in its three tones', () => {
    const html = renderToStaticMarkup(<DesignGuide />)
    const section = html.slice(html.indexOf('id="logo"'), html.indexOf('id="colour"'))
    expect(section).not.toBe('')
    for (const tone of ['brand', 'ink', 'white']) {
      expect(section, tone).toContain(`data-tone="${tone}"`)
    }
    expect(section.match(/data-testid="logo-lockup"/g)).toHaveLength(4)
    expect(section.match(/data-testid="logo-mark"/g)).toHaveLength(4)
    /* The mark at 16 switches to the 16 px drawing (Logo.tsx, SMALL_MARK_BELOW). */
    expect(section.match(/viewBox="0 0 16 16"/g)).toHaveLength(4)
    expect(section.match(/viewBox="0 0 64 64"/g)).toHaveLength(8)
    /* White draws white; brand and ink draw ink (BRAND.md "Files"). */
    expect(section).toContain('fill="#ffffff"')
    expect(section).toContain('fill="var(--ink, #15203a)"')
  })

  it('renders each state the brief names that the catalogue pass added', () => {
    const html = renderToStaticMarkup(<DesignGuide />)
    for (const id of ['index-tabs', 'developer-row', 'shell-summary', 'wizard-steppers', 'upload-image', 'spine-kinds', 'view-officer', 'view-agent']) {
      expect(html, id).toContain(`data-testid="${id}"`)
    }
    const officer = html.slice(html.indexOf('data-testid="view-officer"'), html.indexOf('data-testid="view-agent"'))
    const agent = html.slice(html.indexOf('data-testid="view-agent"'))
    expect(officer).toContain('data-testid="design-report-marker"')
    /* Brief 7.2: the agent sees "With compliance" in place of any report information. */
    expect(agent.slice(0, agent.indexOf('</dl>'))).toContain('With compliance')
    expect(agent.slice(0, agent.indexOf('</dl>'))).not.toMatch(/REAR|report/i)
  })

  it('shows a card held in its hover state beside the same card at rest and selected (cleanup pass)', () => {
    const html = renderToStaticMarkup(<DesignGuide />)
    const states = html.slice(html.indexOf('data-testid="card-states"'))
    const part = (id: string) => states.slice(states.indexOf(`data-testid="${id}"`), states.indexOf('</h4>', states.indexOf(`data-testid="${id}"`)))
    const rest = part('card-state-rest')
    const hover = part('card-state-hover')
    const selected = part('card-state-selected')
    /* Frozen: the hover card draws the border hover gives (cards.tsx, hover:border-ink-3) without a pointer, and is not itself interactive. */
    expect(hover).toContain('data-hover-specimen=""')
    expect(hover).toMatch(/class="[^"]*\bborder-ink-3!/)
    expect(hover).not.toContain('hover:border-ink-3')
    expect(rest).not.toContain('border-ink-3')
    expect(selected).toContain('outline-cobalt-500')
    expect(selected).not.toContain('border-ink-3')
  })

  it('draws the spine of every entry kind and the officer and agent cards as one deal in one state (cleanup pass)', () => {
    const html = renderToStaticMarkup(<DesignGuide />)
    const spine = html.slice(html.indexOf('data-testid="spine-kinds"'), html.indexOf('data-testid="view-officer"'))
    const officer = html.slice(html.indexOf('data-testid="view-officer"'), html.indexOf('data-testid="view-agent"'))
    const agent = html.slice(html.indexOf('data-testid="view-agent"'), html.indexOf('</dl>', html.indexOf('data-testid="view-agent"')))
    /* The spine's decision is on the buyer, not the deal, so the deal has no decision yet: in progress for the officer, With compliance for the agent. */
    expect(spine).toContain('Decision on the buyer, Demo Holdings Ltd: cleared')
    expect(spine).not.toMatch(/Decision: (cleared|on hold|declined)/)
    expect(spine).toContain('REAR draft prepared for the cash payment of AED 60,000')
    expect(officer).toContain('In progress')
    expect(officer).not.toMatch(/On hold|Cleared|Declined/)
    expect(officer).toContain('AED 60,000')
    expect(agent).toContain('With compliance')
    expect(agent).not.toMatch(/On hold|Cleared|Declined/)
  })
})
