/**
 * Owner links and word check pass (10 December 2026, question 257): three gaps the gaps pass left in the word check.
 *
 * 1. Tag characters (U+E0020 to U+E007E) spelling a word: invisible, taken out by step 3, but read as ASCII by
 *    software that decodes them (tagCharactersReading).
 * 2. Latin letters outside A to Z: "LATIN SMALL LETTER S WITH OBLIQUE STROKE" (U+A7A9) and the rest of rule 1
 *    (LATIN_VARIANT_LETTERS), and a small one among capitals read as a capital, so "ꞩTR" reads "STR"
 *    (capitalLookAlikesReading).
 * 3. Letters of other scripts that confusables.txt maps to a Latin letter (rule 2, SCRIPT_LOOK_ALIKES), and the
 *    epsilon and Ukrainian ie read as e (E_LOOK_ALIKES).
 *
 * Property tests both ways: seeded disguises of every refused word are refused, and seeded ordinary text, and a fixed
 * list of ordinary names holding these letters, pass. Every refused case below passed the check before this pass.
 */
import { describe, expect, it } from 'vitest'
import { assertNoTippingOff, nameRefusal, tippingOffWords, TippingOffEmailError } from './email'
import { LATIN_VARIANT_LETTERS, SCRIPT_LOOK_ALIKES } from './word-letters'
import { capitalLookAlikesReading, E_LOOK_ALIKES, LOOK_ALIKES, normaliseForWordCheck, tagCharactersReading, wordCheckReadings } from './word-normalise'

/** mulberry32, seeded, so a failure can be run again. */
function random(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = <T,>(next: () => number, items: readonly T[]): T => items[Math.floor(next() * items.length)] as T

const REFUSED = ['report', 'Reported', 'filing', 'filed', 'suspicion', 'Suspicious', 'goAML', 'FIU', 'STR', 'SAR', 'REAR', 'CNMR', 'DPMSR', 'hold', 'investigation', 'freeze', 'Frozen', 'sanctions', 'matched', 'flagged', 'terrorism', 'police'] as const
const CODES = ['STR', 'SAR', 'FIU', 'REAR', 'CNMR', 'PNMR', 'DPMSR'] as const

const tags = (word: string) => Array.from(word, (char) => String.fromCodePoint(0xe0000 + (char.codePointAt(0) ?? 0))).join('')

/** For each letter A to Z and a to z, the letters of a table that read as it, the older tables taking precedence. */
function readersOf(table: Readonly<Record<string, string>>): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const [from, to] of Object.entries(table)) {
    if (LOOK_ALIKES[from] !== undefined || E_LOOK_ALIKES[from] !== undefined) continue
    /* Only letters the word check reads as this letter (an older table may read it otherwise). */
    if (normaliseForWordCheck(from) !== to) continue
    out.set(to, [...(out.get(to) ?? []), from])
  }
  return out
}
const LATIN = readersOf(LATIN_VARIANT_LETTERS)
const SCRIPT = readersOf(SCRIPT_LOOK_ALIKES)

function disguised(word: string, readers: Map<string, string[]>, next: () => number): string {
  return Array.from(word, (char) => (readers.has(char) && next() < 0.6 ? pick(next, readers.get(char) ?? [char]) : char)).join('')
}

function expectRefused(written: string): void {
  const label = JSON.stringify(written)
  expect(tippingOffWords(`Demo ${written} Court`), label).not.toEqual([])
  expect(nameRefusal(`Demo ${written} Court`), label).not.toBeNull()
  expect(() => assertNoTippingOff({ subject: 'Demo Realty', text: `Your file: ${written}.` }), label).toThrow(TippingOffEmailError)
}

function expectOrdinary(name: string): void {
  expect(tippingOffWords(name), JSON.stringify(name)).toEqual([])
  expect(nameRefusal(name), JSON.stringify(name)).toBeNull()
}

describe('tag characters', () => {
  it('a refused word spelt in tag characters is refused, alone, after a visible word and inside one', () => {
    for (const word of REFUSED) {
      expectRefused(tags(word))
      expect(tippingOffWords(`Demo Court${tags(word)}`), word).not.toEqual([])
      expect(tippingOffWords(`Demo Co${tags(word)}urt`), word).not.toEqual([])
    }
    /* With the language tag and cancel tag around it, as a tag sequence is written. */
    expectRefused(`\u{E0001}${tags('STR')}\u{E007F}`)
  })

  it('the emoji tag sequences of the subdivision flags pass, and text with no tag character has no tag reading', () => {
    const flag = (code: string) => `\u{1F3F4}${tags(code)}\u{E007F}`
    for (const name of [`Demo ${flag('gbeng')} Homes`, `Demo ${flag('gbsct')} Advisers`, `${flag('gbwls')} Demo Lettings`]) expectOrdinary(name)
    const next = random(2026_12_10)
    for (let n = 0; n < 2_000; n += 1) {
      const text = Array.from({ length: 1 + Math.floor(next() * 30) }, () => pick(next, [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,-'])).join('')
      expect(tagCharactersReading(text), text).toBeNull()
    }
  })
})

describe('Latin letters outside A to Z', () => {
  it('U+A7A9 and the other small variants among capitals read as capitals: report codes', () => {
    expectRefused('ꞩTR')
    expectRefused('ꞩ T R')
    expectRefused('ꞩAR')
    expectRefused('FIᶙ')
    for (const code of CODES) {
      const lower = code.toLowerCase()
      for (const [at, char] of Array.from(lower).entries()) {
        for (const variant of LATIN.get(char) ?? []) {
          const written = Array.from(code).map((letter, index) => (index === at ? variant : letter)).join('')
          expect(tippingOffWords(`Demo ${written} Court`), `${code} ${JSON.stringify(written)}`).not.toEqual([])
        }
      }
    }
  })

  it('in 2,000 seeded disguises of every refused word with rule 1 letters, and 2,000 with rule 2 letters', () => {
    const next = random(257)
    for (let n = 0; n < 2_000; n += 1) {
      const word = pick(next, REFUSED)
      const latin = disguised(word, LATIN, next)
      expect(tippingOffWords(`Demo ${latin} Tower`), JSON.stringify(latin)).not.toEqual([])
      const script = disguised(word, SCRIPT, next)
      expect(tippingOffWords(`Demo ${script} Tower`), JSON.stringify(script)).not.toEqual([])
    }
  })

  it('the epsilon and the Ukrainian ie read as e, so a second disguise no longer hides the word', () => {
    expectRefused('rεport')
    expectRefused('rεportt')
    expectRefused('rεp ort')
    expectRefused('frєєze')
    expectRefused('INVЄSTIGATION')
  })

  it('plain letters A to Z are never read otherwise: seeded text has no capital reading and normalises to itself', () => {
    const next = random(258)
    for (let n = 0; n < 3_000; n += 1) {
      const text = Array.from({ length: 1 + Math.floor(next() * 40) }, () => pick(next, [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ  '])).join('')
      expect(capitalLookAlikesReading(text), text).toBeNull()
    }
    for (const name of ['eBay Demo Store', 'Demo iPhone Repairs', 'Demo McAdam Court', 'Demo DeSouza Homes']) {
      expect(capitalLookAlikesReading(name), name).toBeNull()
      expect(wordCheckReadings(name)).toContain(normaliseForWordCheck(name))
    }
  })

  it('ordinary names holding these letters still pass', () => {
    for (const name of [
      'Demo Łódź Homes', // Łódź
      'Demo Ørsted Court',
      'Demo Đorđević Advisers', // Đorđević
      'Demo Ħamrun Villas', // Ħamrun
      'Demo Ɓoba Trading', // Ɓoba
      'Demo ɗala Lettings', // ɗala
      'Demo Ƥapa Court',
      'Demo Strașe Homes',
      'Demo Ελένη Court', // Ελένη
      'Demo Сергей Homes', // Сергей
      'Demo Հայկ Holdings', // Հայկ
      'Demo ᎠᏍᎩ Court', // Cherokee letters
      'Demo ⱥster Court',
      'Demo Strøm Homes',
      'Demo Sarʁ Advisers',
      'Demo ꞩtudio Court',
    ]) {
      expectOrdinary(name)
    }
  })
})

describe('letters confusables.txt maps to a Latin small capital (review of the owner links and word check pass)', () => {
  it('read as the capital the small capital is drawn as, so a code with them among capitals is refused', () => {
    /* confusables.txt 18.0.0: "0442 ; 1D1B" (т → ᴛ), "03C4 ; 1D1B" (τ → ᴛ), "043D ; 029C" (н → ʜ), "0432 ; 0299" (в → ʙ), "AB71 ; 0280" (Cherokee small e → ʀ). */
    for (const written of ['S\u0442R', 'S\u03C4R', 'S T \u0280', '\u043DOLD', 'S\uAB72R', 'ST\uAB71', 'RE\uAB7AR']) expectRefused(written)
    expect(SCRIPT_LOOK_ALIKES['\u0442']).toBe('T')
    expect(SCRIPT_LOOK_ALIKES['\u043D']).toBe('H')
  })

  it('ordinary Greek, Russian and Cherokee names with these letters still pass', () => {
    for (const name of ['Demo Χριστόφορος Court', 'Demo Дмитрий Homes', 'Demo Антон Advisers', 'Demo Ивановна Villas', 'Demo Στέφανος Holdings', 'Demo Наталья Court']) expectOrdinary(name)
  })
})
