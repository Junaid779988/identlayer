/**
 * Film pass (11 December 2026): the exported hero film matches the live one.
 *
 * public/site/hero.mp4 and hero.webm are exported from the live film by
 * scripts/site/export-hero.mjs and served as the home page's og:video
 * (`FILM` in ../site/seo.tsx). The files exported on 9 December fell behind:
 * they showed "Identity checked", "Screened" and "Four names are screened
 * against the sanctions lists. No match." with no demo label, two passes
 * after the live film's words were made true. The export now writes
 * public/site/hero.json (scripts/site/hero-manifest.mjs) with a hash of the
 * film's words and of each file, and this fails when either moves on alone.
 *
 * When it fails on the words: build, start the app, and run
 *   node scripts/site/export-hero.mjs http://localhost:<port> <framesDir>
 * then look at a frame at each caption before committing the files.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import marketing from '@/messages/en/marketing.json'
import * as core from '@identlayer/core'
import * as ui from '@identlayer/ui'
import ts from 'typescript'
import { FILM_CODE_VALUES, FILM_NOT_DRAWN, FILM_SOURCES, FILM_VALUES_NOT_DRAWN, filmSourcesHash, filmValues, filmWords, filmWordsHash, HERO_FILES, NOT_IN_VIDEO, sha256 } from '../../../../scripts/site/hero-manifest.mjs'

type Manifest = { wordsSha256: string; sourcesSha256: string; values: Record<string, number>; sourceCommit: string; sourceDirty: boolean; exportedOn: string; fps: number; seconds: number; size: string; files: Record<string, { bytes: number; sha256: string }> }

const APP = path.resolve(import.meta.dirname, '../../../..')
const SITE = path.join(APP, 'public/site')
const manifest = JSON.parse(fs.readFileSync(path.join(SITE, 'hero.json'), 'utf8')) as Manifest
const hash = (messages: unknown): string => filmWordsHash(messages)
const words = (messages: unknown): Record<string, unknown> => filmWords(messages)

/* Packages a film source may import that draw nothing of their own: React, and next-intl, whose words the words hash covers. */
const DRAW_NOTHING = ['react', 'next-intl', 'next-intl/server']

/**
 * Review of the copy pass (11 December 2026): the values a source imports from another package by name, and each
 * package it imports in a way that hides what it draws (a whole-package or default import from core or ui, or any
 * package not known to draw nothing). Type-only imports draw nothing.
 */
function packageImports(text: string): { names: string[]; unread: string[] } {
  const source = ts.createSourceFile('probe.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const names: string[] = []
  const unread: string[] = []
  for (const node of source.statements) {
    if (!(ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) || node.moduleSpecifier === undefined) continue
    const from = (node.moduleSpecifier as ts.StringLiteral).text
    if (from.startsWith('.') || from.startsWith('@/')) continue
    if (ts.isImportDeclaration(node) ? node.importClause?.isTypeOnly === true : node.isTypeOnly) continue
    if (DRAW_NOTHING.includes(from)) continue
    if (from !== '@identlayer/core' && from !== '@identlayer/ui') {
      unread.push(from)
      continue
    }
    const clause = ts.isImportDeclaration(node) ? node.importClause : undefined
    const bindings = ts.isImportDeclaration(node) ? clause?.namedBindings : node.exportClause
    if ((clause?.name !== undefined) || bindings === undefined || !(ts.isNamedImports(bindings) || ts.isNamedExports(bindings))) {
      unread.push(from)
      continue
    }
    for (const element of bindings.elements) if (!element.isTypeOnly) names.push((element.propertyName ?? element.name).text)
  }
  return { names, unread }
}

describe('the exported hero film', () => {
  it('was exported from the film words the site shows today', () => {
    expect(manifest.wordsSha256, 'the film’s words changed since the export: run scripts/site/export-hero.mjs again').toBe(hash(marketing))
  })

  /*
   * Review of the film pass: the words hash alone missed what the video shows that is not a message: the demo
   * record's names, licence and amounts and the fingerprint worked out from its spine (graphics/demo.ts,
   * graphics/record.ts), the clock times (film.ts `TIMES`), the cash line in the last caption (home/cite.ts) and
   * the sheets' layout (Film.tsx). A change to any of them left the exported files behind with this test green.
   */
  it('was exported from the film sources the site renders today: demo record, clock times, cash line and layout', () => {
    expect(FILM_SOURCES).toEqual(expect.arrayContaining(['src/components/marketing/film/Film.tsx', 'src/components/marketing/film/film.ts', 'src/components/marketing/graphics/demo.ts', 'src/components/marketing/graphics/record.ts', 'src/components/marketing/home/cite.ts']))
    expect(manifest.sourcesSha256, 'the film’s sources changed since the export: run scripts/site/export-hero.mjs again').toBe(filmSourcesHash(APP))
    const changed = (file: string, edit: (text: string) => string) => filmSourcesHash(APP, (name: string, text: string) => (name === file ? edit(text) : text))
    expect(changed('src/components/marketing/graphics/demo.ts', (text) => text.replace("'Demo Owner Two'", "'Demo Owner Three'"))).not.toBe(manifest.sourcesSha256)
    expect(changed('src/components/marketing/film/film.ts', (text) => text.replace("'10:37'", "'10:38'"))).not.toBe(manifest.sourcesSha256)
  })

  /*
   * Copy pass (11 December 2026): the last caption prints the cash line, `REAR_CASH_THRESHOLD_AED` from the real
   * estate pack, and the film draws through its player, easing, rich text and number format. None was in the
   * manifest, so a change to any of them left the exported files behind with every test here green.
   */
  it('was exported with the values from code the film draws today: the cash line', () => {
    expect(Object.keys(FILM_CODE_VALUES)).toContain('REAR_CASH_THRESHOLD_AED')
    expect(manifest.values, 'a value the film draws changed since the export: run scripts/site/export-hero.mjs again').toEqual(filmValues(APP))
    const imported = core as unknown as Record<string, unknown>
    for (const [name, value] of Object.entries(filmValues(APP))) expect(value, `${name} as declared is the value the app imports`).toBe(imported[name])
    expect(manifest.values['REAR_CASH_THRESHOLD_AED']).toBe(core.REAR_CASH_THRESHOLD_AED)
  })

  it('lists every file and every value from another package the film draws through, or says why it draws nothing', () => {
    const importsOf = (file: string) => {
      const source = ts.createSourceFile(file, fs.readFileSync(path.join(APP, file), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
      return source.statements.filter(ts.isImportDeclaration).filter((node) => node.importClause?.isTypeOnly !== true)
    }
    const files = new Set<string>()
    const values = new Set<string>()
    for (const file of FILM_SOURCES.filter((name) => /\.tsx?$/.test(name))) {
      for (const node of importsOf(file)) {
        const from = (node.moduleSpecifier as ts.StringLiteral).text
        if (from.startsWith('.') || from.startsWith('@/')) {
          const base = from.startsWith('@/') ? path.join('src', from.slice(2)) : path.join(path.dirname(file), from)
          const found = ['.ts', '.tsx'].map((extension) => `${base}${extension}`).find((candidate) => fs.existsSync(path.join(APP, candidate)))
          expect(found, `${file} imports ${from}`).toBeDefined()
          if (found !== undefined && !found.endsWith('.json')) files.add(found.split(path.sep).join('/'))
        }
      }
      /* Review of the copy pass: values from another package, read with whole-package and unknown imports refused below. */
      for (const name of packageImports(fs.readFileSync(path.join(APP, file), 'utf8')).names) values.add(name)
    }
    for (const file of files) expect(FILM_SOURCES.includes(file) || file in FILM_NOT_DRAWN, `${file} is drawn through but neither hashed nor excused`).toBe(true)
    for (const name of values) expect(name in FILM_CODE_VALUES || name in FILM_VALUES_NOT_DRAWN, `${name} from another package is drawn but not recorded`).toBe(true)
    expect(values).toContain('REAR_CASH_THRESHOLD_AED')
    for (const reason of [...Object.values(FILM_NOT_DRAWN), ...Object.values(FILM_VALUES_NOT_DRAWN)]) expect(reason.length).toBeGreaterThan(20)
    expect((ui as unknown as Record<string, unknown>)['ICON_SIZE']).toBeDefined()
  })

  it('the sources hash would move with a new number format or a new slide in the player', () => {
    const changed = (file: string, edit: (text: string) => string) => filmSourcesHash(APP, (name: string, text: string) => (name === file ? edit(text) : text))
    expect(changed('src/i18n/format.ts', (text) => `${text}\n// demo edit`)).not.toBe(manifest.sourcesSha256)
    expect(changed('src/components/marketing/film/FilmPlayer.tsx', (text) => text.replace('SLIDE_RISE = 18', 'SLIDE_RISE = 19'))).not.toBe(manifest.sourcesSha256)
  })

  /*
   * Review of the copy pass (11 December 2026): the film draws its colours, type, radii and spacing from the theme
   * (Film.tsx and FilmPlayer.tsx style every sheet with theme utilities), and the theme's values are code in
   * packages/ui and the app's stylesheet. A new ink or accent colour changed every frame with the sources hash
   * still matching.
   */
  it('the sources hash covers the stylesheets the film is drawn with, and moves with a new colour', () => {
    for (const sheet of ['../../packages/ui/tokens.css', '../../packages/ui/theme.css', 'src/app/globals.css']) expect(FILM_SOURCES, sheet).toContain(sheet)
    const changed = (file: string, edit: (text: string) => string) => filmSourcesHash(APP, (name: string, text: string) => (name === file ? edit(text) : text))
    expect(changed('../../packages/ui/tokens.css', (text) => `${text}\n/* demo edit */`)).not.toBe(manifest.sourcesSha256)
  })

  /*
   * Review of the copy pass: the import walk read only named imports, so `import * as core from '@identlayer/core'`
   * or a default import drew any value unseen, and a package other than core and ui (an icon set, say) was not read.
   */
  it('reads a whole-package import and an unknown package as drawn, not as nothing', () => {
    const probe = ["import * as core from '@identlayer/core'", "import ui from '@identlayer/ui'", "import { Check } from 'lucide-react'", "import { REAR_CASH_THRESHOLD_AED } from '@identlayer/core'", "import type { ReactNode } from 'react'"].join('\n')
    expect(packageImports(probe)).toEqual({ names: ['REAR_CASH_THRESHOLD_AED'], unread: ['@identlayer/core', '@identlayer/ui', 'lucide-react'] })
    for (const file of FILM_SOURCES.filter((name) => /\.tsx?$/.test(name))) expect(packageImports(fs.readFileSync(path.join(APP, file), 'utf8')).unread, file).toEqual([])
  })

  it('the manifest describes the files on disk: each one\'s size and hash', () => {
    expect(Object.keys(manifest.files).sort()).toEqual([...HERO_FILES].sort())
    for (const [name, recorded] of Object.entries(manifest.files)) {
      const data = fs.readFileSync(path.join(SITE, name))
      expect(data.length, name).toBe(recorded.bytes)
      expect(sha256(data), `${name} was replaced without the export script`).toBe(recorded.sha256)
    }
  })

  it('each file is a sensible size: a video of 18 seconds at 1920 x 1080, and a poster under 1.5 MB', () => {
    expect(manifest.size).toBe('1920x1080')
    expect(manifest.seconds).toBe(18)
    for (const name of ['hero.mp4', 'hero.webm']) {
      const bytes = manifest.files[name]?.bytes ?? 0
      expect(bytes, name).toBeGreaterThan(200_000)
      expect(bytes, name).toBeLessThan(5_000_000)
    }
    expect(manifest.files['hero-poster.png']?.bytes ?? 0).toBeGreaterThan(20_000)
    expect(manifest.files['hero-poster.png']?.bytes ?? 0).toBeLessThan(1_500_000)
  })

  it('records the commit it was taken from and the day', () => {
    expect(manifest.sourceCommit).toMatch(/^[0-9a-f]{40}$/)
    expect(typeof manifest.sourceDirty).toBe('boolean')
    expect(manifest.exportedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('the hash covers every word the video shows, captions and the demo label included', () => {
    const shown = words(marketing)
    for (const key of ['states', 'captions', 'who', 'identity', 'screening', 'decision', 'report']) expect(shown, key).toHaveProperty(key)
    for (const key of NOT_IN_VIDEO) expect(shown, key).not.toHaveProperty(key)
    expect(String(shown['who'])).toMatch(/\bdemo\b/i)
    const changed = structuredClone(marketing)
    changed.home.film.captions.s4 = 'Four names are screened against the sanctions lists. No match.'
    expect(hash(changed)).not.toBe(hash(marketing))
    const unseen = structuredClone(marketing)
    unseen.home.film.alt = 'Demo alt text that the video does not show'
    expect(hash(unseen)).toBe(hash(marketing))
  })

  it('is what the home page shares as its video', () => {
    const seo = fs.readFileSync(path.resolve(import.meta.dirname, '../site/seo.tsx'), 'utf8')
    expect(seo).toContain("abs('/site/hero.mp4')")
  })
})
