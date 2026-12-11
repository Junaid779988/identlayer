/**
 * Every screenshot listed in `docs/screens/README.md` ("Every file") is
 * written by some spec in `e2e` (checks pass, 11 December 2026). Before, a
 * file taken by hand, or one whose spec had stopped writing it, stayed on
 * record with nothing to retake it (`site-v2/contact-limited` and
 * `team/invite-rate-limited` were found that way in the review of the
 * screens pass).
 *
 * The specs build most names at run time, so this reads their source and
 * attributes each listed file by one of these rules, tried in order:
 *
 * 1. The whole file name is a literal in a spec (`design-en-1440-shell-collapsed.png`).
 * 2. Its name without the width (`-390`, `-1440`) is a quoted literal in a
 *    spec: `'call-standing-party'`, `name: 'audit'`, `site('home', '/')`.
 * 3. A detail (`<name>-detail`, e2e/key-screen.ts) of a name that rule 2
 *    or 4 attributes, written by `keyScreenWithDetail` in the same spec.
 * 4. A section of a gallery shot: `<name>-<slug>`, where `<name>` is a
 *    quoted literal or a template of rule 5 in a spec that lists `sections`, and `<slug>` is one of
 *    that spec's quoted strings as e2e/gallery.spec.ts slugs a section
 *    (`'#raise'` gives `raise`, `'Exported packs'` gives `exported-packs`).
 * 5. A template with one placeholder, `` `<a>${...}<b>` ``, in a spec, where
 *    what the placeholder stands for is a quoted literal in the same spec:
 *    `` `guides-${slug}-drawing` `` with the slug in the spec's list,
 *    `` `inspection-${PHASE}` `` with `'empty'` and `'filled'`.
 * 6. A social card (`site-v2/og/og-*.png`): e2e/gallery.spec.ts fetches
 *    and writes the card every page names in its `og:image` (`retakeCards`;
 *    since the site pass not only the cards already on record), and fails
 *    on a card on record that no page names. `seo.test.ts` holds that every
 *    card the og route serves is on record and listed.
 *
 * Rules 2 and 5 count a quoted name only where a shot is named (`writtenAt`,
 * review of the checks pass): not as the argument of a locator, an assertion
 * or a sign-in, nor in a comparison other than with a template's own
 * placeholder.
 *
 * And for each, the spec names the file's top folder (`'console'`,
 * `'site-v2/seo'`, `screens/console`), so a name used in two folders is
 * only attributed where a spec writes it.
 *
 * HAND_TAKEN may hold only files the README itself says were taken by hand
 * and no spec writes. It is empty: the review of the screens pass removed
 * the last two.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.resolve(import.meta.dirname, '..', '..', '..', '..')
const screens = path.join(root, 'docs', 'screens')
const e2e = path.join(root, 'apps', 'compliance', 'e2e')

/** Files the README documents as taken by hand, written by no spec. Each must be named in the README with "by hand". */
const HAND_TAKEN: readonly string[] = []

function listed(): string[] {
  const index = fs.readFileSync(path.join(screens, 'README.md'), 'utf8')
  const section = index.slice(index.indexOf('\n## Every file\n') + 1).split(/\n## /)[0] ?? ''
  const files: string[] = []
  let folder = ''
  for (const line of section.split('\n')) {
    const heading = /^### `([^`]+)`$/.exec(line)
    if (heading !== null) folder = heading[1] ?? ''
    for (const match of line.matchAll(/`([^`]+\.png)`/g)) files.push(`${folder}/${match[1] ?? ''}`)
  }
  return files
}

interface Spec {
  file: string
  text: string
  quoted: Set<string>
  slugs: Set<string>
  templates: { before: string; after: string; at: number; placeholder: string }[]
}

/** As e2e/gallery.spec.ts names a section's shot. */
const sectionSlug = (section: string): string => section.replace(/-title$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function specs(): Spec[] {
  return fs
    .readdirSync(e2e)
    .filter((name) => name.endsWith('.ts'))
    .map((file) => {
      /* A width placeholder before .png is the `-390` or `-1440` the name drops: `matches-dense-${String(width)}.png` reads as `matches-dense`. */
      const text = fs.readFileSync(path.join(e2e, file), 'utf8').replace(/-\$\{(?:String\()?width\)?\}\.png/g, '')
      const quoted = new Set([...text.matchAll(/(['"`])([^'"`$\n]{1,120})\1/g)].map((match) => match[2] ?? ''))
      const slugs = new Set([...quoted].map(sectionSlug).filter(Boolean))
      const templates = [...text.matchAll(/`([a-z0-9/-]*)\$\{([^}`]+)\}([a-z0-9-]*)`/g)].map((match) => ({ before: match[1] ?? '', placeholder: (match[2] ?? '').trim(), after: match[3] ?? '', at: match.index })).filter((template) => template.before.length > 0 || template.after.length > 0)
      return { file, text, quoted, slugs, templates }
    })
}

/** The text holds this string in quotes or backticks, whole. */
function quotes(spec: Spec, value: string): boolean {
  return ["'", '"', '`'].some((mark) => spec.text.includes(`${mark}${value}${mark}`))
}

/**
 * Specs that take their folder from a variable the README names
 * (`WORKSPACE_SCREENS=<directory>`, "How they are taken") rather than a
 * literal in their source.
 */
const FOLDER_FROM_VARIABLE: Record<string, string> = { workspace: 'workspace.spec.ts' }

/** The spec writes into this top folder: it names it as a literal or in a path. */
function namesFolder(spec: Spec, folder: string): boolean {
  const top = folder.split('/')[0] ?? folder
  if (FOLDER_FROM_VARIABLE[top] === spec.file) return true
  return spec.quoted.has(folder) || spec.quoted.has(top) || spec.text.includes(`'${top}'`) || spec.text.includes(`screens/${top}`) || spec.text.includes(`'${top}/`) || spec.text.includes(`, '${top}', `)
}

/**
 * The spec quotes this name where it writes a shot: on a line, or a statement
 * of up to four lines, that calls a shot helper or names a .png, or as a
 * `name:` or `slug:` of a list that is not a locator's.
 */
function written(spec: Spec, value: string): boolean {
  for (const mark of ["'", '"', '`']) {
    const needle = `${mark}${value}${mark}`
    for (let at = spec.text.indexOf(needle); at >= 0; at = spec.text.indexOf(needle, at + 1)) if (writtenAt(spec, at)) return true
  }
  return false
}

/** The quoted string at `at` stands where a shot is named. */
function writtenAt(spec: Spec, at: number): boolean {
  /* Not an argument of a locator, an assertion or a sign-in: `getByTestId('x')`, `toHaveAttribute('aria-checked', 'true')`, `signInAs(p, 'owner')`. */
  const before = spec.text.slice(Math.max(0, at - 120), at)
  if (/\b(getBy\w*|locator|filter|toContainText|toHaveText|toHaveAttribute|toHaveCount|toBe|toEqual|signInAs|fill|press|check|includes|startsWith|endsWith)\([^()]*$/.test(before)) return false
  if (/(===|!==|==|!=)\s*$/.test(before)) return false
  const end = spec.text.indexOf('\n', at)
  const lines = spec.text.slice(0, end < 0 ? undefined : end).split('\n')
  const line = lines[lines.length - 1] ?? ''
  /* The statement the line belongs to: earlier lines that end open (with `(`, `,`, `[` or `{`). */
  let first = lines.length - 1
  while (first > 0 && /[(,[{]\s*$/.test(lines[first - 1] ?? '')) first -= 1
  const statement = lines.slice(first).join('\n')
  if (/[sS]hot|[sS]creen|shoot|\.png|\bsite\(|path\.join|checkTable/.test(statement)) return true
  if (/^\s*\[[^\]]*\],?\s*$/.test(line)) return true
  if (/\b(name|slug|key|stem|file|path|page)\s*:\s*$/.test(before)) return true
  return false
}

/**
 * What a template's placeholder stands for is quoted where it is named, in a
 * list (`['empty', 'filled']`, `const SLUGS = [...]`), or compared with the
 * placeholder itself (`PHASE !== 'filled'`).
 */
function stands(spec: Spec, placeholder: string, value: string): boolean {
  if (written(spec, value)) return true
  for (const mark of ["'", '"', '`']) {
    const needle = `${mark}${value}${mark}`
    for (let at = spec.text.indexOf(needle); at >= 0; at = spec.text.indexOf(needle, at + 1)) {
      const before = spec.text.slice(Math.max(0, at - 400), at)
      if (new RegExp(`\\b${placeholder.replace(/[^\w.]/g, '').replace(/\./g, '\\.')}\\s*(===|!==)\\s*$`).test(before)) return true
      const open = before.lastIndexOf('[')
      if (open >= 0 && before.lastIndexOf(']') < open && !/\(\s*$/.test(before.slice(0, open)) && !/getBy|locator|expect/.test(before.slice(open))) return true
    }
  }
  return false
}

/** The rule that attributes a file to a spec, or null. */
function writer(all: Spec[], file: string): string | null {
  const folder = file.slice(0, file.lastIndexOf('/'))
  const name = file.slice(file.lastIndexOf('/') + 1)
  const stem = name.replace(/\.png$/, '').replace(/-(390|1440)$/, '')
  const inFolder = all.filter((spec) => namesFolder(spec, folder))

  const literal = (spec: Spec, base: string): boolean => written(spec, base)
  const template = (spec: Spec, base: string): boolean =>
    spec.templates.some(({ before, after, at, placeholder }) => {
      if (!writtenAt(spec, at)) return false
      const start = before.split('/').pop() ?? before
      if (!base.startsWith(start) || !base.endsWith(after) || base.length <= start.length + after.length) return false
      const middle = base.slice(start.length, base.length - after.length)
      return stands(spec, placeholder, middle) || stands(spec, placeholder, middle.replace(/^-/, ''))
    })
  const section = (spec: Spec, base: string): boolean => {
    if (!spec.text.includes('sections')) return false
    for (let at = base.indexOf('-'); at > 0; at = base.indexOf('-', at + 1)) {
      const suffix = base.slice(at + 1)
      const prefix = base.slice(0, at)
      if ((quotes(spec, prefix) || template(spec, prefix)) && (spec.slugs.has(suffix) || quotes(spec, `#${suffix}`) || quotes(spec, suffix))) return true
    }
    return false
  }
  const named = (spec: Spec, base: string): boolean => literal(spec, base) || section(spec, base) || template(spec, base)

  for (const spec of all) if (spec.text.includes(name)) return `${spec.file}: the file name`
  for (const spec of inFolder) if (literal(spec, stem)) return `${spec.file}: '${stem}'`
  if (stem.endsWith('-detail')) {
    const base = stem.slice(0, -'-detail'.length)
    for (const spec of inFolder) if (spec.text.includes('keyScreenWithDetail') && named(spec, base)) return `${spec.file}: detail of ${base}`
  }
  for (const spec of inFolder) if (section(spec, stem)) return `${spec.file}: a section of a shot`
  for (const spec of inFolder) if (template(spec, stem)) return `${spec.file}: a template`
  if (folder === 'site-v2/og' && name.startsWith('og-')) {
    const gallery = all.find((spec) => spec.file === 'gallery.spec.ts')
    if (gallery !== undefined && gallery.text.includes("startsWith('og-')") && gallery.text.includes("'site-v2', 'og'")) return 'gallery.spec.ts: retakeCards'
  }
  return null
}

describe('every listed screenshot is written by some spec', () => {
  it('attributes each file in "Every file" to a spec in e2e, except documented hand-taken shots', () => {
    const all = specs()
    const files = listed()
    expect(files.length).toBeGreaterThan(800)
    const unwritten = files.filter((file) => !HAND_TAKEN.includes(file) && writer(all, file) === null)
    expect(unwritten, 'listed in docs/screens/README.md and written by no spec in e2e').toEqual([])
  })

  it('allows a hand-taken shot only where the README says it was taken by hand', () => {
    const index = fs.readFileSync(path.join(screens, 'README.md'), 'utf8')
    for (const file of HAND_TAKEN) {
      const name = file.slice(file.lastIndexOf('/') + 1).replace(/-(390|1440)\.png$/, '')
      const line = index.split('\n').find((text) => text.includes(name) && /by hand/.test(text))
      expect(line, `${file} is documented as taken by hand`).toBeDefined()
    }
  })

  it('finds a writer for the shots of this pass and refuses a name no spec writes', () => {
    const all = specs()
    expect(writer(all, 'team/desk-officer-waiting-1440.png')).toMatch(/desk-decides/)
    expect(writer(all, 'console/decision-raise-report-raise-390.png')).toMatch(/gallery/)
    expect(writer(all, 'site-v2/guides-str-and-sar-drawing-1440.png')).toMatch(/gallery/)
    expect(writer(all, 'console/no-spec-writes-this-1440.png')).toBeNull()
    expect(writer(all, 'site-v2/contact-limited-1440.png')).toBeNull()
  })

  /*
   * Review of the checks pass: a word a spec quotes for another reason is not
   * a shot it writes. Before, `getByRole('button')` attributed
   * `desk/button-*.png` to desk-decides.spec.ts, `toHaveAttribute('aria-checked', 'true')`
   * attributed `console/true-*.png`, and a persona name attributed
   * `link/dealer-*.png`, so a shot taken by hand under such a name passed.
   */
  it('does not take a locator, an assertion or a persona for the name of a shot', () => {
    const all = specs()
    for (const file of ['desk/button-390.png', 'console/true-390.png', 'link/dealer-1440.png', 'console/reason-390.png', 'team/members-1440.png']) expect(writer(all, file), file).toBeNull()
    expect(writer(all, 'console/call-standing-party-detail-1440.png')).toMatch(/call-standing/)
    expect(writer(all, 'inspection/inspection-filled-exported-packs-390.png')).toMatch(/gallery/)
    expect(writer(all, 'programme/policies-dense-1440.png')).toMatch(/dense-lists/)
  })
})
