/**
 * The hero film export's manifest (film pass, 11 December 2026).
 *
 * The exported files once fell behind the live film: hero.mp4 and hero.webm,
 * exported on 9 December, still showed "Identity checked", "Screened" and
 * "Four names are screened against the sanctions lists. No match." with no
 * demo label, while the live film had been rewritten, and seo.tsx served the
 * mp4 as og:video. So the export script writes `public/site/hero.json` beside
 * the files, recording a hash of the film's words and of each file, and
 * `src/components/marketing/film/hero-export.test.ts` fails when the words on
 * the site no longer match the words in the export.
 *
 * The words are `marketing.home.film` in src/messages/en/marketing.json: the
 * cover, the sheets, the states, the captions and the demo label under the
 * film (`who`). Left out, as they are not in the video: `alt` (read by a
 * screen reader on the site) and the play control's labels (`pause`, `play`,
 * `again`, `chapters`; the export hides the control).
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const NOT_IN_VIDEO = ['alt', 'pause', 'play', 'again', 'chapters']

/** A JSON text with keys sorted at every level, so the hash does not depend on key order. */
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value !== null && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}

/** The film's words that the video shows. */
export function filmWords(marketing) {
  const film = marketing?.home?.film
  if (film === null || typeof film !== 'object') throw new Error('marketing.home.film not found')
  return Object.fromEntries(Object.entries(film).filter(([key]) => !NOT_IN_VIDEO.includes(key)))
}

export const sha256 = (data) => createHash('sha256').update(data).digest('hex')

export const filmWordsHash = (marketing) => sha256(canonical(filmWords(marketing)))

export const HERO_FILES = ['hero.mp4', 'hero.webm', 'hero-poster.png']

/*
 * Review of the film pass: what the video shows that is not a message. The demo record's names, licence and
 * amounts and the fingerprint worked out from its spine (graphics/demo.ts, graphics/record.ts), the clock times
 * (film.ts `TIMES`), the cash line in the last caption (home/cite.ts) and the sheets' layout (Film.tsx). The
 * files are hashed as written, relative to apps/compliance, in this order, so any edit asks for a new export.
 * Not covered: the cash line's number itself comes from `REAR_CASH_THRESHOLD_AED` in @identlayer/core.
 */
export const FILM_SOURCES = [
  'src/components/marketing/film/Film.tsx',
  'src/components/marketing/film/film.ts',
  'src/components/marketing/graphics/demo.ts',
  'src/components/marketing/graphics/record.ts',
  'src/components/marketing/home/cite.ts',
]

/** SHA-256 over each source's name and its text; `read` lets a test change one file's text without writing it. */
export const filmSourcesHash = (app, read = (_name, text) => text) =>
  sha256(FILM_SOURCES.map((name) => `${name}\n${read(name, readFileSync(join(app, name), 'utf8'))}`).join('\n\u0000\n'))
