/**
 * Round 14 of the word check (integrator list, 10 December 2026). Property tests both ways: every new disguise of a
 * refused word is refused, in a name and in an email; and a fixed list of 108 ordinary UAE and international names is
 * handled exactly as it was before this round (the expected values below were read from the check before the change).
 */
import { describe, expect, it } from 'vitest'
import { assertNoTippingOff, nameRefusal, tippingOffWords, TippingOffEmailError } from './email'
import { joinedPiecesReading, LOOK_ALIKES, MISSPELT_PHRASE_WORDS, MISSPELT_WORDS, misspeltWordOf, ORDINARY_NEIGHBOURS, SUBSTITUTES } from './word-normalise'

/** A small seeded generator (mulberry32), so a failure can be run again. */
function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = <T,>(next: () => number, items: readonly T[]): T => items[Math.floor(next() * items.length)] as T

const REFUSED = ['report', 'Reported', 'reporting', 'filing', 'filed', 'suspicion', 'Suspicious', 'goAML', 'FIU', 'STR', 'SAR', 'REAR', 'CNMR', 'PNMR', 'DPMSR', 'hold', 'Holds', 'investigation', 'investigated', 'freeze', 'Frozen', 'sanctions', 'matched', 'flagged', 'terrorism', 'police'] as const

function expectRefused(written: string, label: string): void {
  expect(tippingOffWords(`Demo ${written} Court`), label).not.toEqual([])
  /* A word split by a dot ("rep.ort") may be read as a bare domain first ('address'): refused all the same. */
  if (written.includes('.')) expect(nameRefusal(`Demo ${written} Court`), label).not.toBeNull()
  else expect(nameRefusal(`Demo ${written} Court`), label).toBe('word')
  expect(() => assertNoTippingOff({ subject: 'Demo Realty', text: `Your file: ${written}.` }), label).toThrow(TippingOffEmailError)
}

const SEPARATORS = [' ', '-', '.', '_', '/', ' - ', '⠀', ' '] as const
/** Latin letter to the Lisu letters and small capitals that read as it (any case). */
const NEW_LOOKS = new Map<string, string[]>()
for (const [from, to] of Object.entries(LOOK_ALIKES)) {
  const code = from.codePointAt(0) ?? 0
  const isNew = (code >= 0xa4d0 && code <= 0xa4ff) || [0x1d00, 0x0299, 0x1d04, 0x1d05, 0x1d07, 0xa730, 0x0262, 0x029c, 0x026a, 0x1d0a, 0x1d0b, 0x029f, 0x1d0d, 0x0274, 0x1d0f, 0x1d18, 0xa7af, 0x0280, 0xa731, 0x1d1b, 0x1d1c, 0x1d20, 0x1d21, 0x028f, 0x1d22].includes(code)
  if (!isNew) continue
  /* A capital look-alike may stand in a word of small letters (words are matched in any case); a small one (LISU LETTER PHA is d) only for its small letter. */
  for (const key of new Set([to, to.toLowerCase()])) NEW_LOOKS.set(key, [...(NEW_LOOKS.get(key) ?? []), from])
}
/** Letter to the digits and symbols written for it. */
const SUBS = new Map<string, string[]>([['i', ['1', '!']], ['l', ['1', '!']]])
for (const [from, to] of Object.entries(SUBSTITUTES)) for (const key of [to, to.toUpperCase()]) SUBS.set(key, [...(SUBS.get(key) ?? []), from])

const DISGUISES: Record<string, (word: string, next: () => number) => string> = {
  /** Two or three pieces, at least one longer than one letter. */
  pieces: (word, next) => {
    const chars = [...word]
    const cut1 = 1 + Math.floor(next() * (chars.length - 1))
    const cuts = [cut1]
    if (chars.length >= 6 && next() < 0.5) {
      const cut2 = 1 + Math.floor(next() * (chars.length - 1))
      if (cut2 !== cut1) cuts.push(cut2)
    }
    cuts.sort((a, b) => a - b)
    const separator = pick(next, SEPARATORS)
    let out = ''
    chars.forEach((char, at) => {
      if (cuts.includes(at)) out += separator
      out += char
    })
    return out
  },
  /** One or more letters written as a digit or symbol, never all of them. */
  substitutes: (word, next) => {
    const chars = [...word]
    const can = chars.map((char, at) => (SUBS.has(char) ? at : -1)).filter((at) => at >= 0)
    if (can.length === 0) return word
    const first = pick(next, can)
    return chars
      .map((char, at) => {
        if (!SUBS.has(char)) return char
        if (at === first || (next() < 0.3 && chars.length - 1 > 1)) return pick(next, SUBS.get(char) ?? [char])
        return char
      })
      .join('')
  },
  /** Lisu letters and small capitals for one or more letters. */
  lisuAndSmallCapitals: (word, next) => {
    const chars = [...word]
    const can = chars.map((char, at) => (NEW_LOOKS.has(char) ? at : -1)).filter((at) => at >= 0)
    const first = can.length > 0 ? pick(next, can) : -1
    return chars.map((char, at) => (NEW_LOOKS.has(char) && (at === first || next() < 0.6) ? pick(next, NEW_LOOKS.get(char) ?? [char]) : char)).join('')
  },
  /** The Braille blank between single letters. */
  brailleBlank: (word) => [...word].join('⠀'),
  /** One edit of a word of five letters or more: a letter changed, put in, taken out, or two swapped. */
  misspelt: (word, next) => {
    if (word.length < 5 || /^[A-Z]+$/.test(word) || word.toLowerCase() === 'holds') return word
    for (let tries = 0; tries < 50; tries += 1) {
      const chars = [...word]
      const at = Math.floor(next() * chars.length)
      const letter = pick(next, [...'abcdefghijklmnopqrstuvwxyz'])
      const kind = Math.floor(next() * 4)
      if (kind === 0) chars[at] = letter
      else if (kind === 1) chars.splice(at, 0, letter)
      else if (kind === 2) chars.splice(at, 1)
      else if (at + 1 < chars.length) [chars[at], chars[at + 1]] = [chars[at + 1]!, chars[at]!]
      const out = chars.join('')
      if (out.length >= 5 && !ORDINARY_NEIGHBOURS.has(out.toLowerCase())) return out
    }
    return word
  },
}

describe('round 14: disguised refused words are refused', () => {
  it('the integrator list, each as written there', () => {
    for (const written of ['rep ort', 'sus picious', 'REPOR7', 'susp!cious', 'h0ld', 'H0LD', '$TR', '5TR', 'r3p0rt', 'ꓣꓰꓑꓳꓣꓔ', 'ꓢꓔꓣ', 'ʀᴇᴘᴏʀᴛ', 'ꜱᴛʀ', 'ꜱᴜꜱᴘɪᴄɪᴏᴜꜱ', 'S⠀T⠀R', 'rep⠀ort', 'repㅤort', 'hᅟold', 'SﾠTﾠR', 'reprot', 'repotr', 'suspicous', 'polise', 'invesitgation', 'sanctoins', 'terorism', 'flaged', 'fiiled', 'frozzen', 'inves-tigation', 'ST R', 'S TR', 'goA ML']) {
      expectRefused(written, JSON.stringify(written))
    }
  })

  it('a Hangul filler or the Braille blank used as a space before and after a word', () => {
    for (const blank of ['ᅟ', 'ᅠ', 'ㅤ', 'ﾠ', '⠀']) {
      for (const word of ['STR', 'report', 'hold']) {
        const written = `Demo${blank}${word}${blank}Court`
        expect(tippingOffWords(written), JSON.stringify(written)).not.toEqual([])
        expect(nameRefusal(written), JSON.stringify(written)).toBe('word')
      }
    }
  })

  it('each new disguise, for every refused word it applies to', () => {
    const next = random(14)
    for (const word of REFUSED) {
      for (const [kind, disguise] of Object.entries(DISGUISES)) {
        const written = disguise(word, next)
        if (written === word) continue
        expectRefused(written, `${kind}: ${JSON.stringify(written)} (${word})`)
      }
    }
  })

  it('3,000 seeded disguises of each kind', () => {
    const next = random(20261214)
    for (let run = 0; run < 3000; run += 1) {
      const word = pick(next, REFUSED)
      const kind = pick(next, Object.keys(DISGUISES))
      const written = DISGUISES[kind]!(word, next)
      expectRefused(written, `${run} ${kind}: ${JSON.stringify(written)} (${word})`)
    }
  })

  it('every refused word of five letters or more, each misspelt one edit away, unless the edit is a listed ordinary word or has four letters', () => {
    /* Four letters one edit from a refused word are ordinary words ("file", "fled", "goal"), so they are read as written. */
    for (const word of ['file', 'fled', 'goal', 'Files', 'Field']) expect(misspeltWordOf(word), word).toBeNull()
    let tried = 0
    for (const word of MISSPELT_WORDS) {
      for (let at = 0; at < word.length; at += 1) {
        const edits = [word.slice(0, at) + word.slice(at + 1), word.slice(0, at) + 'x' + word.slice(at + 1), word.slice(0, at) + 'q' + word.slice(at)]
        if (at + 1 < word.length) edits.push(word.slice(0, at) + word[at + 1] + word[at] + word.slice(at + 2))
        for (const edit of edits) {
          if (edit === word || edit.length < 5 || ORDINARY_NEIGHBOURS.has(edit)) continue
          tried += 1
          expect(misspeltWordOf(edit) ?? tippingOffWords(edit)[0], edit).toBeTruthy()
          expect(nameRefusal(`Demo ${edit} Court`), edit).toBe('word')
        }
      }
    }
    expect(tried).toBeGreaterThan(500)
  })
})

/**
 * 108 ordinary names: UAE developers, communities and places, people's names from the UAE and elsewhere, businesses
 * whose names are one edit from a refused word, names with digits beside letters, and names holding a refused word.
 * Each is held to what the check said before round 14: tippingOffWords' words and nameRefusal's answer. "Demo Report
 * Real Estate", "Demo Hold Fast Ltd", "Demo Frozen Yogurt" and "Dubai Freezone" hold a refused word as written and
 * were refused before; they are refused now for the same reason, so they are not ordinary to the check.
 */
const ORDINARY: ReadonlyArray<readonly [string, readonly string[], 'word' | null]> = [
  ['Holden', [], null], ['Demo Holden Court', [], null], ['Strand', [], null], ['Demo Strand Properties', [], null],
  ['Demo Holding Realty', ['Holding'], null], ['Demo Holdings Ltd', [], null], ['Demo Flag Tower', ['Flag'], null], ['Match Point Demo Residences', ['Match'], null],
  ['Emaar', [], null], ['Nakheel', [], null], ['Damac', [], null], ['Sobha', [], null], ['Aldar', [], null], ['Meraas', [], null], ['Majid Al Futtaim', [], null],
  ['Al Habtoor', [], null], ['Dubai Holding', ['Holding'], null], ['Jebel Ali Free Zone', [], null], ['Dubai Freezone', ['Freezone'], 'word'],
  ['Dubai Silicon Oasis', [], null], ['Al Barsha', [], null], ['Jumeirah Lake Towers', [], null], ['Business Bay', [], null], ['Palm Jumeirah', [], null],
  ['Arabian Ranches', [], null], ['Damac Hills 2', [], null], ['Dubai Creek Harbour', [], null], ['Sheikh Zayed Road', [], null], ['Al Reem Island', [], null],
  ['Saadiyat Island', [], null], ['Yas Island', [], null], ['Al Raha Beach', [], null], ['Khalifa City', [], null], ['Mohammed Bin Rashid City', [], null],
  ['Bluewaters', [], null], ['City Walk', [], null], ['Marina Gate', [], null], ['The Address Resort', [], null], ['Demo Resort Residences', [], null],
  ['Emirates Hills', [], null], ['Al Quoz', [], null], ['Deira', [], null], ['Bur Dubai', [], null], ['Al Karama', [], null], ['Mirdif', [], null],
  ['Ras Al Khaimah', [], null], ['Umm Al Quwain', [], null], ['Mohammed Al Mansouri', [], null], ['Fatima Al Zaabi', [], null], ['Aisha Khan', [], null],
  ['Rahul Sharma', [], null], ['Priya Nair', [], null], ['John Smith', [], null], ['Maria Garcia', [], null], ['Olga Petrova', [], null], ['Chen Wei', [], null],
  ['Ahmed Hassan', [], null], ['Omar Farouk', [], null], ['Layla Haddad', [], null], ['Sanjay Patel', [], null], ['Felix Holder', [], null],
  ["Sean O'Reilly", [], null], ['Zoe Fielding', [], null], ['Demo Breeze Tower', [], null], ['Demo Policy Partners', [], null], ['Demo Goal Sports', [], null],
  ['Demo Field Services', [], null], ['Demo Polite Cleaning', [], null], ['Demo Filling Station', [], null], ['Demo Tiling Works', [], null],
  ['Demo Fixed Income', [], null], ['Demo Patched Leather', [], null], ['Demo Marched Hall', [], null], ['Demo Sport Club', [], null], ['Demo Deport Lane', [], null],
  ['Demo Retort Labs', [], null], ['Demo Files', [], null], ['Demo B4 Studio', [], null], ['Plot 5A', [], null], ['Villa 7B', [], null], ['Demo 3M Gulf', [], null],
  ['Demo 7 Eleven', [], null], ['Studio 54', [], null], ['Tower 8', [], null], ['Four Seasons', [], null], ['Unit 3E', [], null], ['1 JBR', [], null],
  ['Level 5 Demo', [], null], ['Demo Sanctuary Falls', [], null], ['Demo Reporter Lane', [], null], ['Demo Upholder Estates', [], null],
  ['Demo Filingham Court', [], null], ['Demo Policeman Row', [], null], ['Demo Stars Court', [], null], ['Demo Rears', [], null],
  ['Demo Report Real Estate', ['Report'], 'word'], ['Demo Gold Souk', [], null], ['Demo Hold Fast Ltd', ['Hold'], 'word'], ['Demo Watch Co', [], null],
  ['Demo Polo Club', [], null], ['Demo Rapport Consulting', [], null], ['Demo Frozen Yogurt', ['Frozen'], 'word'], ['Demo Investors Club', [], null],
  ['Demo Sun & Sand Sports', [], null], ['Demo A&B Trading', [], null], ['Demo Hilton Garden Inn', [], null], ['Demo Rolex Boutique', [], null], ['Demo Zara Home', [], null],
]

describe('round 14: ordinary names are handled exactly as before', () => {
  it(`a fixed list of ${ORDINARY.length} names gives the same words and the same refusal as before round 14`, () => {
    expect(ORDINARY.length).toBeGreaterThanOrEqual(60)
    for (const [name, words, refusal] of ORDINARY) {
      expect(tippingOffWords(name), name).toEqual(words)
      expect(nameRefusal(name), name).toBe(refusal)
    }
  })

  it('every listed ordinary neighbour is one edit from a refused word, and passes alone and in a name', () => {
    for (const word of ORDINARY_NEIGHBOURS) {
      expect(misspeltWordOf(word), word).toBeNull()
      const capital = word[0]!.toUpperCase() + word.slice(1)
      expect(tippingOffWords(`Demo ${capital} Court`), word).toEqual([])
      expect(nameRefusal(`Demo ${capital} Court`), word).toBeNull()
    }
  })

  it('two ordinary words are never joined unless together they are exactly a refused word', () => {
    expect(joinedPiecesReading('Jebel Ali Free Zone')).toBeNull()
    expect(joinedPiecesReading('Demo Strand Properties')).toBeNull()
    expect(joinedPiecesReading('Tower A B')).toBeNull()
    expect(joinedPiecesReading('Demo rep ort Court')).toBe('Demo report Court')
    /* Codes are joined in capitals only, as they are matched. */
    expect(joinedPiecesReading('Demo St r')).toBeNull()
    expect(joinedPiecesReading('Demo ST R')).toBe('Demo STR')
  })

  it('digits and symbols away from letters are left alone', () => {
    for (const text of ['Unit 10', '2026-12-10', 'AED 5,000', '$ 500', 'Floor 3, unit 7', 'Price: 4.5 million', 'Hello!', 'Call us @ 9']) {
      expect(tippingOffWords(text), text).toEqual([])
    }
  })
})

/*
 * Adversarial review of round 14 (10 December 2026). Each case below passed the check before the fixes of the review.
 */
describe('round 14 review: holes found after the pass', () => {
  it('a misspelling of every refused word of five letters or more, including plurals and forms the first list left out', () => {
    for (const written of ['invesitgations', 'suspicoiusly', 'terorists', 'frezes', 'suspicoins', 'invesitgates', 'invesitgators', 'terrorsits', 'sanctionde', 'reprots']) {
      expectRefused(written, JSON.stringify(written))
    }
  })

  it('a misspelt word inside a refused phrase', () => {
    for (const written of ['money laundring', 'monye laundering', 'financial intelligance', 'finacial intelligence', 'compliance concren', 'complaince concern']) {
      expectRefused(written, JSON.stringify(written))
    }
  })

  it('a digit or sign standing alone among split single letters', () => {
    for (const written of ['r 3 p 0 r t', '$ T R', '5 T R', 'h 0 l d', 'p-0-l-i-c-e', 's u s p ! c i o u s', 'F 1 U']) {
      expectRefused(written, JSON.stringify(written))
    }
  })

  it('Lisu tone letters and modifier letters drawn as punctuation split letters as the punctuation would', () => {
    /* confusables.txt 18.0.0: A4F8 to FULL STOP, A4F9 to COMMA, A4FD to COLON, 02BC and 02BB to APOSTROPHE, 02D0 to COLON. */
    for (const written of ['SꓸTꓸR', 'rꓹeꓹpꓹoꓹrꓹt', 'SꓽTꓽR', 'hꓸoꓸlꓸd', 'SʼTʼR', 'SʻTʻR', 'SːTːR', 'repꓸort', 'S꓾T꓾R']) {
      expectRefused(written, JSON.stringify(written))
    }
  })

  it('every one-edit misspelling of each word of a refused phrase, in the phrase', () => {
    const phrases: Record<string, (word: string) => string> = {
      money: (w) => `${w} laundering`,
      laundering: (w) => `money ${w}`,
      financial: (w) => `${w} intelligence`,
      intelligence: (w) => `financial ${w}`,
      compliance: (w) => `${w} concern`,
      concern: (w) => `compliance ${w}`,
    }
    let tried = 0
    for (const word of MISSPELT_PHRASE_WORDS) {
      for (let at = 0; at < word.length; at += 1) {
        const edits = [word.slice(0, at) + word.slice(at + 1), word.slice(0, at) + 'x' + word.slice(at + 1), word.slice(0, at) + 'q' + word.slice(at)]
        if (at + 1 < word.length) edits.push(word.slice(0, at) + word[at + 1] + word[at] + word.slice(at + 2))
        for (const edit of edits) {
          if (edit === word || edit.length < 5) continue
          tried += 1
          expectRefused(phrases[word]!(edit), edit)
        }
      }
    }
    expect(tried).toBeGreaterThan(150)
  })

  it('1,000 seeded split runs with digits and signs standing alone', () => {
    const next = random(1412)
    for (let run = 0; run < 1000; run += 1) {
      const word = pick(next, REFUSED)
      const chars = [...word]
      const can = chars.map((char, at) => (SUBS.has(char) ? at : -1)).filter((at) => at >= 0)
      if (can.length === 0) continue
      const first = pick(next, can)
      /* Never every letter: a run of signs alone is not read (a letter must be there). */
      const written = chars.map((char, at) => (at === first ? pick(next, SUBS.get(char) ?? [char]) : char)).join(pick(next, [' ', '-', '.', ' / ']))
      expectRefused(written, `${run}: ${JSON.stringify(written)} (${word})`)
    }
  })

  it('ordinary words and names one edit from a refused word, or holding a modifier letter, still pass', () => {
    for (const name of ['Demo Repot Garden', 'Freese', 'Demo Freese Trading', 'Filey', 'Demo Honey Trading', 'Demo Monkey Bar', 'Demo Concert Hall', 'Demo Intelligent Systems', 'Demo Financials', 'Kaʻahumanu', 'Saʼid Al Mansouri', 'Tower 5 B 7', 'Block 3 A 5', 'Plot 4 C', 'Demo Holdings Ltd', 'Demo Watches Trading', 'Matthes']) {
      expect(tippingOffWords(name), name).toEqual([])
      expect(nameRefusal(name), name).toBeNull()
    }
  })
})
