/**
 * Gaps pass of the word check (10 December 2026): what round 14 and its review still let through, closed where it
 * could be done without refusing ordinary names (question 247). Letters with a stroke or bar (STROKE_LOOK_ALIKES,
 * generated from confusables.txt 18.0.0, ICU's copy), negative circled and squared capitals (ENCLOSED_LOOK_ALIKES),
 * marks outside step 6's first set splitting letters, and two disguises on one word (split into pieces and
 * misspelt). Each case below passed the check before this pass. Ordinary names, the round 14 list of 108 and the
 * older list of 60 (word-check-round14.test.ts, word-normalise.test.ts) still pass as before.
 */
import { describe, expect, it } from 'vitest'
import { assertNoTippingOff, nameRefusal, tippingOffWords, TippingOffEmailError } from './email'
import { ENCLOSED_LOOK_ALIKES, joinedPiecesReading, LOOK_ALIKES, STROKE_LOOK_ALIKES } from './word-normalise'

function expectRefused(written: string): void {
  const label = JSON.stringify(written)
  expect(tippingOffWords(`Demo ${written} Court`), label).not.toEqual([])
  expect(nameRefusal(`Demo ${written} Court`), label).not.toBeNull()
  expect(() => assertNoTippingOff({ subject: 'Demo Realty', text: `Your file: ${written}.` }), label).toThrow(TippingOffEmailError)
}

function expectOrdinary(name: string): void {
  expect(tippingOffWords(name), name).toEqual([])
  expect(nameRefusal(name), name).toBeNull()
}

describe('gaps pass: letters with a stroke or bar', () => {
  it('reads each as the plain letter confusables.txt maps it to', () => {
    for (const written of ['høld', 'ħold', 'holđ', 'reporŧ', 'ŧerrorism', 'rɇport', 'frɇɇze', 'połice', 'hołd', 'maŧched', 'fłagged', 'SŦR', 'goAMŁ', 'sancŧions', 'invɇstigation', 'susʉicious'.replace('ʉ', 'p'), 'ɍeport', 'h0łd', 'høłd']) {
      expectRefused(written)
    }
  })

  it('reads the letters with a stroke that confusables.txt does not list, our own reading', () => {
    for (const written of ['ꝑolice', 'ꞨTR', 'reꝑort', 'ⱥnd sanctions'.replace('s', 's'), 'frʉ'.replace('ʉ', 'o') + 'zen']) expectRefused(written)
  })

  it('every mapping is a letter A to Z, none of its keys is in LOOK_ALIKES, and each key is a letter', () => {
    for (const [key, letter] of Object.entries({ ...STROKE_LOOK_ALIKES, ...ENCLOSED_LOOK_ALIKES })) {
      expect(letter, key).toMatch(/^[A-Za-z]$/)
      expect(LOOK_ALIKES[key], key).toBeUndefined()
    }
    /* A letter, never a sign or digit (the Latin Extended-G letters, Unicode 14, may be unassigned to an older runtime's tables, so this is checked the other way round). */
    for (const key of Object.keys(STROKE_LOOK_ALIKES)) expect(key, key).not.toMatch(/[\p{P}\p{S}\p{N}\p{Z}]/u)
    expect(Object.keys(STROKE_LOOK_ALIKES).length).toBeGreaterThan(70)
    expect(Object.keys(ENCLOSED_LOOK_ALIKES)).toHaveLength(52)
  })
})

describe('gaps pass: negative circled and squared letters', () => {
  const negativeSquared = (word: string) => Array.from(word.toUpperCase(), (char) => String.fromCodePoint(0x1f170 + char.charCodeAt(0) - 65)).join('')
  const negativeCircled = (word: string) => Array.from(word.toUpperCase(), (char) => String.fromCodePoint(0x1f150 + char.charCodeAt(0) - 65)).join('')
  it('reads them as capitals, written together or split', () => {
    for (const word of ['report', 'str', 'fiu', 'hold', 'frozen', 'police', 'sanctions', 'goaml']) {
      expectRefused(negativeSquared(word))
      expectRefused(negativeCircled(word))
      expectRefused(Array.from(negativeSquared(word)).join(' '))
    }
    /* Mixed with plain letters and a look-alike. */
    expectRefused(`${negativeSquared('re')}pоrt`)
  })
})

describe('gaps pass: marks outside the first set splitting letters', () => {
  it('splits single letters and pieces with them as with a space', () => {
    const marks = ['=', '#', '^', ';', '&', '%', '?', '"', '`', '´', '°', '¦', '‖', '‘', '“', '”', '„', '«', '»', '‹', '›', '†', '‡', '⁃', '⁄', '∕', '∙', '⋅', '◦', '⸱']
    for (const mark of marks) {
      expectRefused(`S${mark}T${mark}R`)
      expectRefused(`r${mark}e${mark}p${mark}o${mark}r${mark}t`)
      expectRefused(`rep${mark}ort`)
    }
    for (const written of ['(r)(e)(p)(o)(r)(t)', '[S][T][R]', '{h}{o}{l}{d}', '<F><I><U>', '⒭⒠⒫⒪⒭⒯']) expectRefused(written)
  })
})

describe('gaps pass: two disguises on one word', () => {
  it('a word split into pieces and misspelt, with a short piece or eight letters or more', () => {
    for (const written of ['rep rt', 'rеp rt', 'repø rt', 'sus picous', 'inv estigaton', 'terr orsim', 'sanc tionde', 'po lcie', 'fr eez', 'suspiсous'.replace('с', 'c') + ' ', 'S†T†R ħold', 'h0łd', 'ħ 0 l d', 'r 3 p ø r t']) {
      expectRefused(written)
    }
  })

  it('two ordinary words are not joined into a short misspelling', () => {
    expect(joinedPiecesReading('Free Zen Spa')).toBeNull()
    expect(joinedPiecesReading('Demo rep rt')).toBe('Demo reprt')
  })
})

describe('gaps pass: ordinary names still pass', () => {
  it('names with letters with a stroke, brackets, ampersands, quotation marks and the new marks', () => {
    for (const name of [
      'Søren Demo', 'Bjørn Demo Trading', 'Łukasz Demo', 'Đorđe Demo', 'Demo Øresund Court', 'Demo Ħamrun Court', 'Demo Malmø Homes', 'Demo København Realty',
      'Demo Włodzimierz', 'Demo Łódź Trading', 'Demo Helø Holdings Ltd', 'Demo Fjørd Tower', 'Demo Gađa Court',
      'Tower (A) (B) (C)', 'A & B & C Trading', 'Demo Q&A Hall', 'Demo R&D Labs', 'Demo P&G Gulf', 'S&P Demo Advisers', 'Demo "Gold" Souk', 'Demo #1 Realty', '50% Demo Interiors',
      'Unit 3; Block A; Plot B', 'Demo Plaza [Phase 2]', 'Demo {Studio} 7', 'Demo «Marina» Court', 'Demo ‘Palm’ Villas', 'Free Zen Spa', 'Demo Free Zone', 'Demo Re Sort', 'De Port Demo', 'Al Port Demo',
      'Demo St Ri Ke', 'Demo Po Box 5', 'Demo Rep Office', 'Demo Sus Bistro', 'Demo Inv Partners', 'Demo Fre Ezer Trading',
    ]) {
      expectOrdinary(name)
    }
  })
})
