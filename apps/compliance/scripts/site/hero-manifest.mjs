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
 *
 * Copy pass (11 December 2026): every file the film draws through is listed, not only the five above: the player
 * that writes each frame (FilmPlayer.tsx), its easing (motion/ease.ts), the rich text that fills the placeholders
 * (site/rich.tsx) and the number format of every amount (i18n/format.ts). hero-export.test.ts fails when a film
 * source imports a file that is neither here nor in FILM_NOT_DRAWN.
 */
export const FILM_SOURCES = [
  'src/components/marketing/film/Film.tsx',
  'src/components/marketing/film/film.ts',
  'src/components/marketing/graphics/demo.ts',
  'src/components/marketing/graphics/record.ts',
  'src/components/marketing/home/cite.ts',
  'src/components/marketing/film/FilmPlayer.tsx',
  'src/components/marketing/motion/ease.ts',
  'src/components/marketing/site/rich.tsx',
  'src/i18n/format.ts',
  /*
   * Review of the copy pass (11 December 2026): the colours, type, radii and spacing every sheet is drawn with,
   * from the theme utilities Film.tsx and FilmPlayer.tsx use (packages/ui tokens and theme, the app stylesheet).
   */
  '../../packages/ui/tokens.css',
  '../../packages/ui/theme.css',
  'src/app/globals.css',
]

/** Files a film source imports that draw nothing in the exported video, each with its reason. */
export const FILM_NOT_DRAWN = {
  'src/components/marketing/motion/useScrollMoment.ts': 'Reads the ?t= freeze and reduced motion: how the export seeks the film, not what a frame shows.',
}

/*
 * Copy pass (11 December 2026): values the film draws that come from code in another package, recorded in the
 * manifest as they were at export. The last caption prints the cash line, `REAR_CASH_THRESHOLD_AED` from the real
 * estate pack (home/cite.ts `CITE.line`); a change there changed the film with every hash above still matching.
 * hero-export.test.ts fails when a film source imports a value from @identlayer/core or @identlayer/ui that is
 * neither here nor in FILM_VALUES_NOT_DRAWN.
 */
export const FILM_CODE_VALUES = { REAR_CASH_THRESHOLD_AED: '../../packages/core/src/sectors/ae-real-estate.ts' }

/** Values a film source imports from another package that the exported video does not show, each with its reason. */
export const FILM_VALUES_NOT_DRAWN = {
  ICON_SIZE: 'The size of the play control icon (FilmPlayer.tsx); the export hides the control.',
}

/**
 * The recorded values, read from the file that declares each (`export const NAME = <number>`, relative to
 * apps/compliance), so the export script runs on plain node; hero-export.test.ts holds each read value to the one
 * the app imports.
 */
export function filmValues(app) {
  return Object.fromEntries(
    Object.entries(FILM_CODE_VALUES).map(([name, file]) => {
      const found = new RegExp(`export const ${name} = ([0-9_.]+)\\b`).exec(readFileSync(join(app, file), 'utf8'))
      if (found === null) throw new Error(`${name} is not declared as a number in ${file}`)
      return [name, Number((found[1] ?? '').replaceAll('_', ''))]
    }),
  )
}

/** SHA-256 over each source's name and its text; `read` lets a test change one file's text without writing it. */
export const filmSourcesHash = (app, read = (_name, text) => text) =>
  sha256(FILM_SOURCES.map((name) => `${name}\n${read(name, readFileSync(join(app, name), 'utf8'))}`).join('\n\u0000\n'))
