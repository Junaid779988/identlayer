/**
 * Brief 6.9: "Icons: Lucide at 1.75px stroke, 20px in UI and 24px in empty
 * states." Every icon in the app and in `packages/ui` is held to that here
 * (polish pass, 10 December 2026). Before it, some 30 icons drew at Lucide's
 * default stroke of 2, or at 2.5, 2.25 or 1.4, and sizes of 10, 14, 15 and 18
 * were used beside 16, 20 and 24.
 *
 * The sizes and the stroke are tokens (`packages/ui/tokens.css`, mirrored for
 * React in `packages/ui/src/icons.ts`):
 * - `size={20}` or `ICON_SIZE.ui`: every icon, the default.
 * - `ICON_SIZE.empty` (24): an icon standing in for an empty area.
 * - `ICON_SIZE.inline` (16): the one smaller size, only beside dense text (a
 *   tag, a small pill or button, a table header, a checklist line, a checkbox).
 *   It must be named at the call site, so a literal `16` fails.
 * - `strokeWidth={1.75}` or `ICON_STROKE` on every Lucide icon: Lucide's own
 *   default is 2, so leaving it out fails too.
 *
 * What counts as an icon:
 * - a JSX element whose tag is imported from `lucide-react`;
 * - a JSX element whose tag ends in `Icon` (`Icon`, `ToggleIcon`, the app's own
 *   `LevelIcon`); any other tag that is a local variable, not an import or a
 *   component declared in the file, must be on `NOT_ICONS`, so an icon held in
 *   a variable of another name cannot slip past;
 * - a hand-drawn `<svg>` on Lucide's 24 grid (`viewBox="0 0 24 24"`) or drawn
 *   24 px or smaller. Its stroke must be 1.75 and its size one of the tokens.
 *   Illustrations, charts, the progress ring and logos are larger and are not
 *   icons.
 *
 * A size set by a class (`size-4`, `h-5 w-5`) and Lucide's `absoluteStrokeWidth`
 * are refused, since either would get round the props.
 */
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { ICON_SIZE, ICON_STROKE } from '@identlayer/ui'

const repo = path.resolve(import.meta.dirname, '..', '..', '..', '..')
const ROOTS = [path.join(repo, 'apps', 'compliance', 'src'), path.join(repo, 'packages', 'ui', 'src')]

/** Local component variables that are not icons: a polymorphic element, a frame, a link component, a heading tag. */
const NOT_ICONS = new Set(['Comp', 'Frame', 'LinkComponent', 'Tag'])

/** Icons drawn by the app itself, with no stroke prop: `LevelIcon` takes `size` only. */
const OWN_ICONS = new Set(['LevelIcon'])

const SIZE_NAMES = new Set(Object.keys(ICON_SIZE).map((key) => `ICON_SIZE.${key}`))

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return files(full)
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [full] : []
  })
}

/** An attribute's value: an expression, or a string literal for `width="16"`; `true` stands for a bare attribute. */
type Attrs = Map<string, ts.Expression | true>

/**
 * The element's attributes, with spreads of an object declared in the same file
 * (`const icon = { size: 20, strokeWidth: 1.75 } as const` and `<Plus {...icon} />`)
 * read as if written out. A spread of anything else adds nothing, so the props
 * it may carry still have to be written on the element.
 */
function attributesOf(node: ts.JsxOpeningElement | ts.JsxSelfClosingElement, objects: Map<string, ts.ObjectLiteralExpression>): Attrs {
  const map: Attrs = new Map()
  for (const property of node.attributes.properties) {
    if (ts.isJsxAttribute(property)) {
      const initializer = property.initializer
      if (initializer === undefined) map.set(property.name.getText(), true)
      else if (ts.isStringLiteral(initializer)) map.set(property.name.getText(), initializer)
      else if (ts.isJsxExpression(initializer) && initializer.expression !== undefined) map.set(property.name.getText(), initializer.expression)
    } else if (ts.isIdentifier(property.expression)) {
      const object = objects.get(property.expression.text)
      for (const entry of object?.properties ?? []) {
        if (ts.isPropertyAssignment(entry) && (ts.isIdentifier(entry.name) || ts.isStringLiteral(entry.name))) map.set(entry.name.text, entry.initializer)
      }
    }
  }
  return map
}

function valueOf(value: ts.Expression | true | undefined): ts.Expression | undefined {
  return value === true ? undefined : value
}

function unwrap(expression: ts.Expression): ts.Expression {
  let current = expression
  while (ts.isParenthesizedExpression(current) || ts.isAsExpression(current)) current = current.expression
  return current
}

/** 20, `ICON_SIZE.ui`, `ICON_SIZE.empty`, `ICON_SIZE.inline`, or a condition between them. */
function allowedSize(expression: ts.Expression | undefined, sizeParameter: boolean): boolean {
  if (expression === undefined) return false
  const value = unwrap(expression)
  if (ts.isConditionalExpression(value)) return allowedSize(value.whenTrue, sizeParameter) && allowedSize(value.whenFalse, sizeParameter)
  if (ts.isNumericLiteral(value) || ts.isStringLiteral(value)) return value.text === String(ICON_SIZE.ui)
  if (ts.isPropertyAccessExpression(value)) return SIZE_NAMES.has(value.getText())
  // Inside an icon component of the app's own (`LevelIcon`), the svg takes the caller's size, which this test checks at the call.
  if (ts.isIdentifier(value)) return sizeParameter && value.text === 'size'
  return false
}

function allowedStroke(expression: ts.Expression | undefined): boolean {
  if (expression === undefined) return false
  const value = unwrap(expression)
  if (ts.isNumericLiteral(value) || ts.isStringLiteral(value)) return Number(value.text) === ICON_STROKE
  return ts.isIdentifier(value) && value.text === 'ICON_STROKE'
}

const SIZE_CLASS = /(?:^|[\s:"'`])(?:size|w|h|min-w|min-h|max-w|max-h)-(?:\d|\[|px|full)/

function classSizes(attribute: ts.Expression | true | undefined): boolean {
  const value = valueOf(attribute)
  if (value === undefined) return false
  return SIZE_CLASS.test(ts.isStringLiteral(value) ? ` ${value.text}` : value.getText())
}

/** The name of the function or arrow component around a node, if any. */
function enclosingComponent(node: ts.Node): string | undefined {
  for (let current: ts.Node | undefined = node.parent; current !== undefined; current = current.parent) {
    if (ts.isFunctionDeclaration(current) && current.name !== undefined) return current.name.text
    if ((ts.isArrowFunction(current) || ts.isFunctionExpression(current)) && ts.isVariableDeclaration(current.parent) && ts.isIdentifier(current.parent.name)) return current.parent.name.text
  }
  return undefined
}

/** Problems in one file, as `line: what`. Exported shape kept small so the fixtures below can call it. */
export function iconProblems(fileName: string, source: string): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const imported = new Set<string>()
  const lucide = new Set<string>()
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || statement.importClause === undefined) continue
    const clause = statement.importClause
    const from = (statement.moduleSpecifier as ts.StringLiteral).text
    if (clause.name !== undefined) imported.add(clause.name.text)
    if (clause.namedBindings !== undefined && ts.isNamedImports(clause.namedBindings)) {
      for (const element of clause.namedBindings.elements) {
        imported.add(element.name.text)
        if (from === 'lucide-react' && !clause.isTypeOnly && !element.isTypeOnly) lucide.add(element.name.text)
      }
    }
  }
  const declared = new Set<string>()
  const objects = new Map<string, ts.ObjectLiteralExpression>()
  const collect = (node: ts.Node): void => {
    if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name !== undefined) declared.add(node.name.text)
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer !== undefined) {
      const init = node.initializer
      const literal = unwrap(init)
      if (ts.isObjectLiteralExpression(literal)) objects.set(node.name.text, literal)
      if (ts.isArrowFunction(init) || ts.isFunctionExpression(init) || (ts.isCallExpression(init) && /\b(forwardRef|memo)\b/.test(init.expression.getText()))) declared.add(node.name.text)
    }
    ts.forEachChild(node, collect)
  }
  collect(file)

  const problems: string[] = []
  const at = (node: ts.Node, what: string): void => {
    problems.push(`${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${what}`)
  }

  const checkStrokesWithin = (node: ts.Node, svg: ts.Node): void => {
    let stroked = false
    let widths = 0
    const walk = (child: ts.Node): void => {
      if (ts.isJsxOpeningElement(child) || ts.isJsxSelfClosingElement(child)) {
        const attrs = attributesOf(child, objects)
        const stroke = valueOf(attrs.get('stroke'))
        if (stroke !== undefined && !(ts.isStringLiteral(stroke) && stroke.text === 'none')) stroked = true
        if (attrs.has('strokeWidth')) {
          widths++
          if (!allowedStroke(valueOf(attrs.get('strokeWidth')))) at(child, `icon svg stroke ${valueOf(attrs.get('strokeWidth'))?.getText() ?? '?'}, use ${ICON_STROKE}`)
        }
      }
      ts.forEachChild(child, walk)
    }
    walk(node)
    if (stroked && widths === 0) at(svg, `icon svg has a stroke but no strokeWidth (an svg draws 1 by default), use ${ICON_STROKE}`)
  }

  const visit = (node: ts.Node): void => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText()
      const attrs = attributesOf(node, objects)
      if (tag === 'svg') {
        const viewBox = valueOf(attrs.get('viewBox'))
        const width = valueOf(attrs.get('width'))
        const widthValue = width !== undefined && (ts.isNumericLiteral(unwrap(width)) || ts.isStringLiteral(unwrap(width))) ? Number((unwrap(width) as ts.LiteralExpression).text) : undefined
        const onLucideGrid = viewBox !== undefined && ts.isStringLiteral(viewBox) && viewBox.text.trim() === '0 0 24 24'
        const small = widthValue !== undefined && widthValue <= 24
        if (onLucideGrid || small) {
          const own = /Icon$/.test(enclosingComponent(node) ?? '')
          for (const side of ['width', 'height'] as const) {
            if (!allowedSize(valueOf(attrs.get(side)), own)) at(node, `icon svg ${side} ${valueOf(attrs.get(side))?.getText() ?? 'missing'}, use 20 or ICON_SIZE`)
          }
          checkStrokesWithin(ts.isJsxOpeningElement(node) ? node.parent : node, node)
        }
      } else if (/^[A-Z]/.test(tag) && !tag.includes('.')) {
        const local = !imported.has(tag) && !declared.has(tag)
        const isIcon = lucide.has(tag) || /Icon$/.test(tag)
        if (local && !isIcon && !NOT_ICONS.has(tag)) at(node, `<${tag}> is a local component variable: name an icon variable "...Icon", or add the tag to NOT_ICONS if it is not an icon`)
        if (isIcon) {
          if (!allowedSize(valueOf(attrs.get('size')), false)) at(node, `<${tag}> size ${valueOf(attrs.get('size'))?.getText() ?? 'missing'}, use 20 or ICON_SIZE.empty or ICON_SIZE.inline`)
          if (!OWN_ICONS.has(tag) && !allowedStroke(valueOf(attrs.get('strokeWidth')))) at(node, `<${tag}> strokeWidth ${valueOf(attrs.get('strokeWidth'))?.getText() ?? 'missing (Lucide draws 2)'}, use ${ICON_STROKE}`)
          if (attrs.has('absoluteStrokeWidth')) at(node, `<${tag}> absoluteStrokeWidth changes the drawn stroke`)
          if (classSizes(attrs.get('className'))) at(node, `<${tag}> is sized by a class; use the size prop`)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return problems
}

describe('every icon is Lucide at 1.75 stroke and a token size (brief 6.9)', () => {
  const all = ROOTS.flatMap(files)

  it('reads the app and the ui package', () => {
    expect(all.length).toBeGreaterThan(300)
    const lucideFiles = all.filter((file) => fs.readFileSync(file, 'utf8').includes("from 'lucide-react'"))
    expect(lucideFiles.length).toBeGreaterThan(100)
  })

  it('finds no other stroke, no ad hoc size and no class-sized icon', () => {
    const problems = all.flatMap((file) => iconProblems(file, fs.readFileSync(file, 'utf8')).map((problem) => `${path.relative(repo, file)}:${problem}`))
    expect(problems).toEqual([])
  })
})

describe('the icon tokens', () => {
  const tokens = fs.readFileSync(path.join(repo, 'packages', 'ui', 'tokens.css'), 'utf8')
  const token = (name: string): string | undefined => new RegExp(`--${name}:\\s*([^;]+);`).exec(tokens)?.[1]?.trim()

  it('mirror tokens.css in packages/ui/src/icons.ts', () => {
    expect(token('icon-stroke')).toBe(String(ICON_STROKE))
    expect(token('icon-size-ui')).toBe(`${ICON_SIZE.ui}px`)
    expect(token('icon-size-empty')).toBe(`${ICON_SIZE.empty}px`)
    expect(token('icon-size-inline')).toBe(`${ICON_SIZE.inline}px`)
  })

  it('keep the brief values: a 1.75 stroke, 20 in the product, 24 in empty states, one smaller size', () => {
    expect(ICON_STROKE).toBe(1.75)
    expect(ICON_SIZE.ui).toBe(20)
    expect(ICON_SIZE.empty).toBe(24)
    expect(ICON_SIZE.inline).toBe(16)
  })
})

describe('the icon check itself', () => {
  const check = (body: string): string[] => iconProblems('fixture.tsx', `import { Check, Copy } from 'lucide-react'\nimport { ICON_SIZE, ICON_STROKE } from '@identlayer/ui'\n${body}`)

  it('passes the allowed forms', () => {
    expect(check('export const A = () => <Check aria-hidden size={20} strokeWidth={1.75} />')).toEqual([])
    expect(check('export const A = () => <Check size={ICON_SIZE.inline} strokeWidth={ICON_STROKE} />')).toEqual([])
    expect(check('const icon = { size: 20, strokeWidth: 1.75 } as const\nexport const A = () => <Check {...icon} />')).toEqual([])
    expect(check("export const A = ({ sm }: { sm: boolean }) => <Copy size={sm ? ICON_SIZE.inline : 20} strokeWidth={1.75} className=\"shrink-0 mt-1\" />")).toEqual([])
    expect(check('export const A = () => <svg width={ICON_SIZE.inline} height={ICON_SIZE.inline} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75"><path d="M0 0" /></svg>')).toEqual([])
  })

  it('fails on another stroke, a missing stroke, and ad hoc sizes', () => {
    expect(check('export const A = () => <Check size={20} strokeWidth={2} />')).toHaveLength(1)
    expect(check('export const A = () => <Check size={20} />')).toHaveLength(1)
    expect(check('export const A = () => <Check size={16} strokeWidth={1.75} />')).toHaveLength(1)
    expect(check('export const A = () => <Check size={18} strokeWidth={1.75} />')).toHaveLength(1)
    expect(check('export const A = () => <Check strokeWidth={1.75} />')).toHaveLength(1)
    expect(check('const icon = { size: 16, strokeWidth: 2 } as const\nexport const A = () => <Check {...icon} />')).toHaveLength(2)
    expect(check('export const A = ({ sm }: { sm: boolean }) => <Copy size={sm ? 14 : 20} strokeWidth={1.75} />')).toHaveLength(1)
  })

  it('fails on a class size, absoluteStrokeWidth, and an icon in a variable of another name', () => {
    expect(check('export const A = () => <Check size={20} strokeWidth={1.75} className="size-4" />')).toHaveLength(1)
    expect(check('export const A = () => <Check size={20} strokeWidth={1.75} className="h-5 w-5" />')).toHaveLength(1)
    expect(check('export const A = () => <Check size={20} strokeWidth={1.75} absoluteStrokeWidth />')).toHaveLength(1)
    expect(check('const Glyph = Check\nexport const A = () => <Glyph size={20} strokeWidth={1.75} />')).toHaveLength(1)
    expect(check('const ToggleIcon = Check\nexport const A = () => <ToggleIcon size={20} />')).toHaveLength(1)
  })

  it('fails on a hand-drawn icon svg with another stroke or size', () => {
    expect(check('export const A = () => <svg width="14" height="14" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path d="M0 0" /></svg>')).toHaveLength(3)
    expect(check('export const A = () => <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor"><path d="M0 0" /></svg>')).toHaveLength(3)
    expect(check('export const A = () => <svg width={20} height={20} viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth={2} d="M0 0" /></svg>')).toHaveLength(1)
  })

  it('leaves illustrations, rings and logos alone', () => {
    expect(check('export const A = () => <svg width={120} height={120} viewBox="0 0 160 160"><path stroke="red" strokeWidth="14" d="M0 0" /></svg>')).toEqual([])
    expect(check('export const A = ({ size }: { size: number }) => <svg width={size} height={size} viewBox="0 0 48 48"><circle strokeWidth="4" /></svg>')).toEqual([])
  })

  it('lets an icon of the app\'s own pass its size through', () => {
    expect(check('export function LevelIcon({ size }: { size: number }) { return <svg width={size} height={size} viewBox="0 0 24 24"><rect stroke="currentColor" strokeWidth={1.75} /></svg> }')).toEqual([])
    expect(check('export function Level({ size }: { size: number }) { return <svg width={size} height={size} viewBox="0 0 24 24"><rect stroke="currentColor" strokeWidth={1.75} /></svg> }')).toHaveLength(2)
  })
})
