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
import { FILM_SOURCES, filmSourcesHash, filmWords, filmWordsHash, HERO_FILES, NOT_IN_VIDEO, sha256 } from '../../../../scripts/site/hero-manifest.mjs'

type Manifest = { wordsSha256: string; sourcesSha256: string; sourceCommit: string; sourceDirty: boolean; exportedOn: string; fps: number; seconds: number; size: string; files: Record<string, { bytes: number; sha256: string }> }

const APP = path.resolve(import.meta.dirname, '../../../..')
const SITE = path.join(APP, 'public/site')
const manifest = JSON.parse(fs.readFileSync(path.join(SITE, 'hero.json'), 'utf8')) as Manifest
const hash = (messages: unknown): string => filmWordsHash(messages)
const words = (messages: unknown): Record<string, unknown> => filmWords(messages)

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
