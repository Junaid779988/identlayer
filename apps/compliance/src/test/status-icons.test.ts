/**
 * Brief 6.3 gives each status its icon: check-circle for Cleared, pause-circle
 * for On hold, x-circle for Declined, loader for In progress. Check-circle and
 * x-circle say "cleared" and "declined" wherever they appear, so they are kept
 * to the status mapping (`statusIcon` in `packages/ui/src/StatusPill.tsx`,
 * which `StatusPill`, `MatchState` and `matchStatus` draw through) and to the
 * places listed here, each a "done" or "refused" mark drawn in that status's
 * own 700 tone (icons pass, 10 December 2026). The list is documented in
 * `docs/APP_GUIDE.md` ("Status icons").
 *
 * Before this guard the console's match review drew check-circle on the
 * declined tint for a field that is the same and x-circle on the cleared tint
 * for one that differs, "Not needed" drew check-circle on a plain tag, and the
 * reuse page's "Open the deal to decide" link and the onboarding's "What
 * happens next" lines drew check-circle in link blue and in ink-3.
 *
 * What counts: every name `lucide-react` exports for check-circle,
 * check-circle-big or x-circle (aliases such as `CheckCircle`, `XCircle`,
 * `CircleCheckIcon` and `LucideCircleX` are read from the installed package,
 * so a new alias is caught too), imported by name or reached through a
 * namespace or the `icons` object, and re-exports. A file on the list must use
 * them exactly as often as the list says, so a new use in an allowed file
 * fails as well. Another status's icon is free to reach through `statusIcon`.
 */
import fs from 'node:fs'
import path from 'node:path'
import * as lucide from 'lucide-react'
import { iconNames as dynamicNames } from 'lucide-react/dynamic'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const repo = path.resolve(import.meta.dirname, '..', '..', '..', '..')
const ROOTS = [path.join(repo, 'apps', 'compliance', 'src'), path.join(repo, 'packages', 'ui', 'src')]

type Family = 'check' | 'x'

/** Every export name of `lucide-react` that draws check-circle (and check-circle-big) or x-circle. */
function familyNames(): Map<string, Family> {
  const exports = lucide as unknown as Record<string, unknown>
  const targets: Array<[unknown, Family]> = [
    [exports['CircleCheck'], 'check'],
    [exports['CircleCheckBig'], 'check'],
    [exports['CircleX'], 'x'],
  ]
  const names = new Map<string, Family>()
  for (const [name, value] of Object.entries(exports)) {
    const hit = targets.find(([target]) => target !== undefined && value === target)
    if (hit) names.set(name, hit[1])
  }
  return names
}

export const FAMILY = familyNames()

/**
 * The same icons by their kebab-case names, as the per-icon entry point
 * (`lucide-react/icons/<name>`, package.json "exports" "./icons/*") and
 * `DynamicIcon` from `lucide-react/dynamic` take them. Only names the installed
 * package lists in `iconNames` (lucide-react 1.89.0 `dynamic`) count.
 */
function kebabFamilyNames(): Map<string, Family> {
  const known = new Set<string>(dynamicNames as readonly string[])
  const names = new Map<string, Family>()
  for (const [name, family] of FAMILY) {
    const kebab = name
      .replace(/^Lucide/, '')
      .replace(/Icon$/, '')
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
      .replace(/([a-zA-Z])([0-9])/g, '$1-$2')
      .toLowerCase()
    if (known.has(kebab)) names.set(kebab, family)
  }
  return names
}

export const KEBAB_FAMILY = kebabFamilyNames()

/**
 * The places allowed besides the mapping: path from the repository root, how
 * many check-circle and x-circle uses, and why. Keep `docs/APP_GUIDE.md` in step.
 */
export const ALLOWED: Record<string, { check: number; x: number; why: string }> = {
  'packages/ui/src/StatusPill.tsx': { check: 1, x: 1, why: 'the status mapping itself (statusIcon), brief 6.3' },
  'packages/ui/src/Toast.tsx': { check: 1, x: 0, why: 'a toast saying what was done, in cleared-700' },
  'apps/compliance/src/components/inspection/parts.tsx': { check: 1, x: 0, why: 'what the inspection pack holds, in cleared-700' },
  'apps/compliance/src/components/files/parts.tsx': { check: 1, x: 0, why: "a buyer file's finished check, in cleared-700" },
  'apps/compliance/src/components/desk/parts.tsx': { check: 1, x: 0, why: "the desk's finished actions for a client, in cleared-700" },
  'apps/compliance/src/components/link/FundsForm.tsx': { check: 1, x: 0, why: 'a document the buyer uploaded, in cleared-700' },
  'apps/compliance/src/components/link/ReviewScreen.tsx': { check: 1, x: 0, why: "a buyer's finished step on the review screen, in cleared-700" },
  'apps/compliance/src/components/console/screens/PartyScreen.tsx': { check: 2, x: 0, why: 'enhanced measures recorded, in cleared-700' },
  'apps/compliance/src/app/provider/officer/[id]/page.tsx': { check: 1, x: 0, why: 'a control the officer confirmed, on the cleared tag' },
  'apps/compliance/src/app/auth/second-factor/page.tsx': { check: 1, x: 0, why: 'the second factor is set up, on the cleared note' },
  'apps/compliance/src/app/f/[fileNumber]/page.tsx': { check: 1, x: 1, why: "the public file check: the hash matches (cleared-700) or does not (declined-700)" },
  'apps/compliance/src/app/desk/clients/[orgId]/page.tsx': { check: 1, x: 0, why: "the client's officer is approved, on the cleared note" },
}

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return files(full)
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : []
  })
}

const isLucide = (specifier: ts.Expression | undefined) => specifier !== undefined && ts.isStringLiteral(specifier) && (specifier.text === 'lucide-react' || specifier.text.startsWith('lucide-react/'))

/** How often a source uses check-circle and x-circle, by any name `lucide-react` gives them. */
export function statusIconUses(source: string, fileName = 'file.tsx'): Record<Family, number> {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const counts: Record<Family, number> = { check: 0, x: 0 }
  const locals = new Map<string, Family>()
  const containers = new Set<string>()
  const importNodes = new Set<ts.Node>()
  const dynamics = new Set<string>()
  const stringOf = (node: ts.Node | undefined): string | undefined => {
    if (node === undefined) return undefined
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
    if (ts.isJsxExpression(node) || ts.isParenthesizedExpression(node)) return stringOf(node.expression)
    return undefined
  }

  for (const statement of file.statements) {
    if (ts.isImportDeclaration(statement) && isLucide(statement.moduleSpecifier)) {
      importNodes.add(statement)
      const bindings = statement.importClause?.namedBindings
      /* lucide-react/icons/<kebab-name>: the icon is the module's default export. */
      const defaultName = statement.importClause?.name
      const perIcon = /^lucide-react\/icons\/(.+?)(\.m?js)?$/.exec((statement.moduleSpecifier as ts.StringLiteral).text)
      if (defaultName && perIcon) {
        const family = KEBAB_FAMILY.get(perIcon[1]!)
        if (family) locals.set(defaultName.text, family)
      }
      if (bindings && ts.isNamespaceImport(bindings)) containers.add(bindings.name.text)
      if (bindings && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          const imported = (element.propertyName ?? element.name).text
          const family = FAMILY.get(imported)
          if (family) locals.set(element.name.text, family)
          if (imported === 'icons') containers.add(element.name.text)
          if (imported === 'DynamicIcon') dynamics.add(element.name.text)
        }
      }
    }
    if (ts.isExportDeclaration(statement) && isLucide(statement.moduleSpecifier)) {
      const clause = statement.exportClause
      if (clause === undefined) {
        counts.check += 1
        counts.x += 1
      } else if (ts.isNamedExports(clause)) {
        for (const element of clause.elements) {
          const family = FAMILY.get((element.propertyName ?? element.name).text)
          if (family) counts[family] += 1
        }
      }
    }
  }

  const visit = (node: ts.Node): void => {
    if (importNodes.has(node)) return
    if (ts.isIdentifier(node) && locals.has(node.text)) {
      const parent = node.parent
      const isPropertyName = (ts.isPropertyAccessExpression(parent) && parent.name === node) || (ts.isPropertyAssignment(parent) && parent.name === node)
      if (!isPropertyName) counts[locals.get(node.text)!] += 1
    }
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && containers.has(node.expression.text)) {
      const family = FAMILY.get(node.name.text)
      if (family) counts[family] += 1
    }
    if (ts.isElementAccessExpression(node) && ts.isIdentifier(node.expression) && containers.has(node.expression.text) && ts.isStringLiteral(node.argumentExpression)) {
      const family = FAMILY.get(node.argumentExpression.text)
      if (family) counts[family] += 1
    }
    /* const { CircleCheck: Ok } = L: the destructuring counts once, like L.CircleCheck. */
    if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer && ts.isIdentifier(node.initializer) && containers.has(node.initializer.text)) {
      for (const element of node.name.elements) {
        const key = element.propertyName ?? element.name
        const text = ts.isIdentifier(key) || ts.isStringLiteral(key) ? key.text : ts.isComputedPropertyName(key) ? stringOf(key.expression) : undefined
        const family = text === undefined ? undefined : FAMILY.get(text)
        if (family) counts[family] += 1
      }
      if (node.initializer) visit(node.initializer)
      return
    }
    /* <DynamicIcon name="circle-check" />: the icon is named by its kebab-case name. */
    if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && ts.isIdentifier(node.tagName) && dynamics.has(node.tagName.text)) {
      for (const attribute of node.attributes.properties) {
        if (ts.isJsxAttribute(attribute) && ts.isIdentifier(attribute.name) && attribute.name.text === 'name') {
          const text = stringOf(attribute.initializer)
          const family = text === undefined ? undefined : KEBAB_FAMILY.get(text)
          if (family) counts[family] += 1
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return counts
}

/**
 * Icons chosen by a string computed at run time (owner links and word check pass, 10 December 2026). The counts above
 * read the icon a file names; a file that picks its icon by a name it computes (`icons[name]`, `L[kind]`, a dynamic
 * `import()` of `lucide-react`, `dynamicIconImports`, `<DynamicIcon name={name} />`, or the namespace or `icons`
 * object handed on as a value) can draw check-circle or x-circle with no name in the source. Each such lookup is
 * refused unless its file is in DYNAMIC_ALLOWED with its count and why. What `lucide-react` 1.89.0 offers for it is
 * read from its package.json "exports" (".", "./icons", "./icons/*", "./dynamic") and `dynamic.d.ts` (`DynamicIcon`,
 * `dynamicIconImports`, `iconNames`).
 */
export const DYNAMIC_ALLOWED: Record<string, { lookups: number; why: string }> = {}

const startsLucide = (node: ts.Node | undefined): boolean => {
  if (node === undefined) return false
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text === 'lucide-react' || node.text.startsWith('lucide-react/')
  if (ts.isTemplateExpression(node)) return node.head.text.startsWith('lucide-react')
  return false
}

/** Every place a source picks a lucide icon by a name computed at run time, as "line: what". */
export function dynamicIconLookups(source: string, fileName = 'file.tsx'): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const found: string[] = []
  const at = (node: ts.Node, what: string) => found.push(`${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${what}`)
  const containers = new Set<string>()
  const dynamics = new Set<string>()
  const importMaps = new Set<string>()
  const importNodes = new Set<ts.Node>()
  for (const statement of file.statements) {
    /*
     * A re-export of the whole set (`export * from`, `export * as L from`) or of icons, DynamicIcon or
     * dynamicIconImports hands a lookup by computed name to any file that imports the barrel, which then imports
     * nothing from lucide-react (review of the owner links pass, 11 December 2026). Named icons re-exported one by
     * one are counted by statusIconUses.
     */
    if (ts.isExportDeclaration(statement) && statement.moduleSpecifier !== undefined && isLucide(statement.moduleSpecifier)) {
      importNodes.add(statement)
      const clause = statement.exportClause
      if (clause === undefined || ts.isNamespaceExport(clause)) at(statement, 'a re-export of lucide-react')
      else {
        for (const element of clause.elements) {
          const exported = (element.propertyName ?? element.name).text
          if (exported === 'icons' || exported === 'DynamicIcon' || exported === 'dynamicIconImports') at(statement, `a re-export of ${exported}`)
        }
      }
      continue
    }
    if (!ts.isImportDeclaration(statement) || !isLucide(statement.moduleSpecifier)) continue
    importNodes.add(statement)
    const bindings = statement.importClause?.namedBindings
    if (bindings && ts.isNamespaceImport(bindings)) containers.add(bindings.name.text)
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        const imported = (element.propertyName ?? element.name).text
        if (imported === 'icons') containers.add(element.name.text)
        if (imported === 'DynamicIcon') dynamics.add(element.name.text)
        if (imported === 'dynamicIconImports') importMaps.add(element.name.text)
      }
    }
  }
  const literal = (node: ts.Node | undefined): boolean => node !== undefined && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
  const visit = (node: ts.Node): void => {
    if (importNodes.has(node)) return
    /* import('lucide-react'), import(`lucide-react/icons/${name}`), require('lucide-react'). */
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === 'require')) && startsLucide(node.arguments[0])) {
      at(node, 'a dynamic import of lucide-react')
    }
    if (ts.isIdentifier(node) && importMaps.has(node.text)) at(node, 'dynamicIconImports')
    if (ts.isIdentifier(node) && containers.has(node.text)) {
      const parent = node.parent
      const staticAccess =
        (ts.isPropertyAccessExpression(parent) && parent.expression === node) ||
        (ts.isElementAccessExpression(parent) && parent.expression === node && literal(parent.argumentExpression)) ||
        (ts.isVariableDeclaration(parent) && parent.initializer === node && ts.isObjectBindingPattern(parent.name) &&
          parent.name.elements.every((element) => element.dotDotDotToken === undefined && (element.propertyName === undefined || !ts.isComputedPropertyName(element.propertyName) || literal(element.propertyName.expression)))) ||
        (ts.isJsxOpeningElement(parent) || ts.isJsxSelfClosingElement(parent) || ts.isJsxClosingElement(parent)) ||
        /* `typeof L` in a type draws nothing. */
        ts.isTypeQueryNode(parent)
      if (!staticAccess) at(node, ts.isElementAccessExpression(parent) ? `${node.text}[a computed name]` : `${node.text} used as a value`)
    }
    if (ts.isIdentifier(node) && dynamics.has(node.text)) {
      const parent = node.parent
      if ((ts.isJsxSelfClosingElement(parent) || ts.isJsxOpeningElement(parent)) && parent.tagName === node) {
        const name = parent.attributes.properties.find((attribute) => ts.isJsxAttribute(attribute) && ts.isIdentifier(attribute.name) && attribute.name.text === 'name')
        const spread = parent.attributes.properties.some((attribute) => ts.isJsxSpreadAttribute(attribute))
        const value = name !== undefined && ts.isJsxAttribute(name) ? name.initializer : undefined
        const fixed = value !== undefined && (ts.isStringLiteral(value) || (ts.isJsxExpression(value) && literal(value.expression)))
        if (!fixed || spread) at(node, 'DynamicIcon with a name computed at run time')
      } else if (!ts.isJsxClosingElement(parent)) {
        at(node, 'DynamicIcon used as a value')
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

describe('status icons (brief 6.3)', () => {
  it('reads every alias lucide-react gives check-circle and x-circle', () => {
    for (const name of ['CircleCheck', 'CheckCircle2', 'CircleCheckIcon', 'CircleCheckBig', 'CheckCircle']) expect(FAMILY.get(name), name).toBe('check')
    for (const name of ['CircleX', 'XCircle', 'CircleXIcon', 'LucideCircleX']) expect(FAMILY.get(name), name).toBe('x')
    for (const name of ['CirclePause', 'Loader', 'CircleMinus', 'Equal', 'EqualNot', 'Check']) expect(FAMILY.has(name), name).toBe(false)
    for (const name of ['circle-check', 'check-circle', 'check-circle-2', 'circle-check-big']) expect(KEBAB_FAMILY.get(name), name).toBe('check')
    for (const name of ['circle-x', 'x-circle']) expect(KEBAB_FAMILY.get(name), name).toBe('x')
    for (const name of ['message-circle-check', 'circle-pause', 'equal']) expect(KEBAB_FAMILY.has(name), name).toBe(false)
  })

  it('catches a named import, an alias, a renamed import, a namespace, the icons object and a re-export', () => {
    expect(statusIconUses(`import { CircleCheck } from 'lucide-react'\nconst a = <CircleCheck size={20} />`)).toEqual({ check: 1, x: 0 })
    expect(statusIconUses(`import { XCircle as Bad } from 'lucide-react'\nconst a = <Bad />\nconst b = { Bad }`)).toEqual({ check: 0, x: 2 })
    expect(statusIconUses(`import * as L from 'lucide-react'\nconst a = <L.CircleX />\nconst b = L['CheckCircle2']`)).toEqual({ check: 1, x: 1 })
    expect(statusIconUses(`import { icons } from 'lucide-react'\nconst a = icons.CircleCheckBig`)).toEqual({ check: 1, x: 0 })
    expect(statusIconUses(`export { CircleCheck as Done } from 'lucide-react'`)).toEqual({ check: 1, x: 0 })
    expect(statusIconUses(`import { CircleMinus, Equal } from 'lucide-react'\nconst look = { CircleCheck: 1 }\nconst a = look.CircleCheck`)).toEqual({ check: 0, x: 0 })
  })

  it('catches the per-icon entry points, the dynamic icon and destructuring (review pass)', () => {
    /* lucide-react 1.89.0 package.json "exports": "./icons/*" serves one icon per module as its default export. */
    expect(statusIconUses(`import Done from 'lucide-react/icons/circle-check'\nconst a = <Done />`)).toEqual({ check: 1, x: 0 })
    expect(statusIconUses(`import Big from 'lucide-react/icons/circle-check-big'\nimport No from 'lucide-react/icons/circle-x'\nconst a = [<Big />, <No />]`)).toEqual({ check: 1, x: 1 })
    expect(statusIconUses(`import Same from 'lucide-react/icons/equal'\nconst a = <Same />`)).toEqual({ check: 0, x: 0 })
    /* "./dynamic" exports DynamicIcon, which draws an icon by its kebab-case name. */
    expect(statusIconUses(`import { DynamicIcon } from 'lucide-react/dynamic'\nconst a = <DynamicIcon name="circle-check" />\nconst b = <DynamicIcon name={'x-circle'} />`)).toEqual({ check: 1, x: 1 })
    expect(statusIconUses(`import { DynamicIcon as D } from 'lucide-react/dynamic'\nconst a = <D name="equal" />`)).toEqual({ check: 0, x: 0 })
    /* Destructuring the namespace or the icons object. */
    expect(statusIconUses(`import * as L from 'lucide-react'\nconst { CircleCheck: Ok, XCircle } = L\nconst a = [<Ok />, <XCircle />]`)).toEqual({ check: 1, x: 1 })
    expect(statusIconUses(`import { icons } from 'lucide-react'\nconst { CircleCheckBig } = icons`)).toEqual({ check: 1, x: 0 })
  })

  it('uses check-circle and x-circle only in the status mapping and the listed places', () => {
    const found: Record<string, Record<Family, number>> = {}
    for (const root of ROOTS) {
      for (const file of files(root)) {
        const uses = statusIconUses(fs.readFileSync(file, 'utf8'), file)
        if (uses.check + uses.x > 0) found[path.relative(repo, file).split(path.sep).join('/')] = uses
      }
    }
    const expected = Object.fromEntries(Object.entries(ALLOWED).map(([file, { check, x }]) => [file, { check, x }]))
    expect(found).toEqual(expected)
  })

  it('documents every listed place in the app guide', () => {
    const guide = fs.readFileSync(path.join(repo, 'docs', 'APP_GUIDE.md'), 'utf8')
    for (const file of Object.keys(ALLOWED)) expect(guide.includes(`\`${file.replace(/^apps\/compliance\//, '')}\``), file).toBe(true)
  })

  it('finds an icon chosen by a name computed at run time (owner links and word check pass)', () => {
    expect(dynamicIconLookups(`import { icons } from 'lucide-react'\nconst Icon = icons[name]`)).toEqual(['2: icons[a computed name]'])
    expect(dynamicIconLookups(`import * as L from 'lucide-react'\nconst Icon = L[kind as keyof typeof L]`)).toEqual(['2: L[a computed name]'])
    expect(dynamicIconLookups(`import * as L from 'lucide-react/icons'\nconst all = Object.values(L)`)).toEqual(['2: L used as a value'])
    expect(dynamicIconLookups(`import { icons as I } from 'lucide-react'\nconst { [key]: Icon } = I`)).toEqual(['2: I used as a value'])
    expect(dynamicIconLookups(`import { icons } from 'lucide-react'\nconst { CircleCheck, ...rest } = icons`)).toEqual(['2: icons used as a value'])
    expect(dynamicIconLookups(`const mod = await import('lucide-react')`)).toEqual(['1: a dynamic import of lucide-react'])
    expect(dynamicIconLookups('const mod = await import(`lucide-react/icons/${name}`)')).toEqual(['1: a dynamic import of lucide-react'])
    expect(dynamicIconLookups(`const mod = require('lucide-react')`)).toEqual(['1: a dynamic import of lucide-react'])
    expect(dynamicIconLookups(`import { dynamicIconImports } from 'lucide-react/dynamic'\nconst load = dynamicIconImports[name]`)).toEqual(['2: dynamicIconImports'])
    expect(dynamicIconLookups(`import { DynamicIcon } from 'lucide-react/dynamic'\nconst a = <DynamicIcon name={name} />\nconst b = <DynamicIcon {...props} />\nconst c = [DynamicIcon]`)).toEqual([
      '2: DynamicIcon with a name computed at run time',
      '3: DynamicIcon with a name computed at run time',
      '4: DynamicIcon used as a value',
    ])
    /* Static uses are left to the counts above. */
    expect(dynamicIconLookups(`import * as L from 'lucide-react'\nimport { icons } from 'lucide-react'\nimport { DynamicIcon } from 'lucide-react/dynamic'\nconst a = [<L.CircleX />, L['Equal'], icons.Check, <DynamicIcon name="equal" />, <DynamicIcon name={'equal'}></DynamicIcon>]\nconst { CircleCheck: Ok } = L\nconst m = await import('./local')`)).toEqual([])
  })

  it('finds a re-export that hands the whole icon set, or the dynamic helpers, to another file (review of the owner links pass)', () => {
    /* A barrel re-exporting these lets another file look an icon up by a computed name while importing nothing from lucide-react. */
    expect(dynamicIconLookups(`export * from 'lucide-react'`)).toEqual(['1: a re-export of lucide-react'])
    expect(dynamicIconLookups(`export * as L from 'lucide-react/icons'`)).toEqual(['1: a re-export of lucide-react'])
    expect(dynamicIconLookups(`export { icons as all } from 'lucide-react'`)).toEqual(['1: a re-export of icons'])
    expect(dynamicIconLookups(`export { DynamicIcon, dynamicIconImports } from 'lucide-react/dynamic'`)).toEqual(['1: a re-export of DynamicIcon', '1: a re-export of dynamicIconImports'])
    expect(dynamicIconLookups(`import * as L from 'lucide-react'\nexport { L }`)).toEqual(['2: L used as a value'])
    /* Named icons re-exported one by one stay with the counts above. */
    expect(dynamicIconLookups(`export { CircleCheck, Equal } from 'lucide-react'`)).toEqual([])
  })

  it('has no icon chosen by a computed name outside DYNAMIC_ALLOWED', () => {
    const found: Record<string, number> = {}
    for (const root of ROOTS) {
      for (const file of files(root)) {
        const lookups = dynamicIconLookups(fs.readFileSync(file, 'utf8'), file)
        if (lookups.length > 0) found[path.relative(repo, file).split(path.sep).join('/')] = lookups.length
      }
    }
    expect(found).toEqual(Object.fromEntries(Object.entries(DYNAMIC_ALLOWED).map(([file, { lookups }]) => [file, lookups])))
  })
})
