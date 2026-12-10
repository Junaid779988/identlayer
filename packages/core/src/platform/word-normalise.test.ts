/**
 * The word check reads text as a reader sees it (words pass, 10 December
 * 2026). Property tests both ways: every disguise of a refused word that
 * normaliseForWordCheck undoes is found, in any email and in a name; and
 * ordinary names and ordinary text are read exactly as before.
 */
import { domainToASCII, domainToUnicode } from 'node:url'
import { describe, expect, it } from 'vitest'
import { assertNoTippingOff, checkBaseUrl, isAllowedEmailLink, nameRefusal, tippingOffWords, TippingOffEmailError } from './email'
import { decodePunycode, LOOK_ALIKES, normaliseForWordCheck } from './word-normalise'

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

/** Refused words of one word, none of them ordinary in a name ("Holding", "Flag", "Match" are). Codes are written in capitals, as they are matched. */
const REFUSED = ['report', 'Reported', 'reporting', 'filing', 'filed', 'suspicion', 'Suspicious', 'goAML', 'FIU', 'STR', 'SAR', 'REAR', 'CNMR', 'PNMR', 'DPMSR', 'hold', 'Holds', 'investigation', 'investigated', 'freeze', 'Frozen', 'sanctions', 'matched', 'flagged', 'terrorism', 'police'] as const

const ZERO_WIDTH = ['​', '‌', '‍', '⁠', '﻿', '­'] as const
const MARKS = ['́', '̀', '̈', '̧', '̲', '̌'] as const
const SPLITS = [' ', '-', '.', '_', ' ', ' - ', '‐', '/'] as const
/** For each Latin letter, the look-alikes that read as it. */
const LOOKS = new Map<string, string[]>()
for (const [from, to] of Object.entries(LOOK_ALIKES)) LOOKS.set(to, [...(LOOKS.get(to) ?? []), from])

type Disguise = (word: string, next: () => number) => string
const DISGUISES: Record<string, Disguise> = {
  zeroWidth: (word, next) => [...word].map((char, at) => (at > 0 && next() < 0.6 ? pick(next, ZERO_WIDTH) : '') + char).join(''),
  marks: (word, next) => [...word].map((char) => char + (/[A-Za-z]/.test(char) && next() < 0.6 ? pick(next, MARKS) : '')).join(''),
  lookAlike: (word, next) => [...word].map((char) => (LOOKS.has(char) && next() < 0.7 ? pick(next, LOOKS.get(char) ?? [char]) : char)).join(''),
  fullWidth: (word, next) => [...word].map((char) => (/[A-Za-z]/.test(char) && next() < 0.7 ? String.fromCodePoint((char.codePointAt(0) ?? 0) + 0xfee0) : char)).join(''),
  digits: (word, next) => {
    const out = [...word]
    /* One letter at most, so a neighbour is always a letter. */
    const at = out.findIndex((char) => char === 'o' || char === 'O' || char === 'l')
    if (at >= 0 && next() < 0.9) out[at] = out[at] === 'l' ? '1' : '0'
    return out.join('')
  },
  split: (word, next) => {
    const separator = pick(next, SPLITS)
    return [...word].join(separator)
  },
}

describe('disguised refused words are found', () => {
  it('in each disguise alone, for every refused word', () => {
    const next = random(223)
    for (const word of REFUSED) {
      for (const [name, disguise] of Object.entries(DISGUISES)) {
        const written = disguise(word, next)
        expect(tippingOffWords(`Demo ${written} Tower`), `${name}: ${JSON.stringify(written)}`).not.toEqual([])
        expect(nameRefusal(`Demo ${written} Tower`), `${name}: ${JSON.stringify(written)}`).toBe('word')
      }
    }
  })

  it('in 3,000 seeded mixtures of disguises, in a name and in an email', () => {
    const next = random(20261210)
    const kinds = Object.keys(DISGUISES).filter((kind) => kind !== 'split' && kind !== 'digits')
    for (let run = 0; run < 3000; run += 1) {
      const word = pick(next, REFUSED)
      let written: string = word
      /* Digits first (they need letters beside them), then any mixture of the others, then perhaps split. */
      if (next() < 0.3) written = DISGUISES['digits']!(written, next)
      for (const kind of kinds) if (next() < 0.5) written = DISGUISES[kind]!(written, next)
      if (next() < 0.3 && !/[01]/.test(written)) written = [...written.normalize('NFC')].join(pick(next, SPLITS))
      const label = `${run}: ${JSON.stringify(written)} (${word})`
      expect(tippingOffWords(`Demo ${written} Court`), label).not.toEqual([])
      expect(nameRefusal(`Demo ${written} Court`), label).toBe('word')
      expect(() => assertNoTippingOff({ subject: 'Demo Realty', text: `Your file: ${written}.` }), label).toThrow(TippingOffEmailError)
    }
  })

  it('in a host written in punycode, which the URL parser makes of a host with look-alike letters', () => {
    const disguised = 'rероrt' // "report" with Cyrillic ie, er and o
    const host = `${disguised}.example`
    expect(new URL(`https://${host}/app`).hostname).toMatch(/^xn--/)
    expect(isAllowedEmailLink(`https://${host}/app`)).toBe(false)
    expect(checkBaseUrl(`https://${host}`).ok).toBe(false)
    expect(isAllowedEmailLink(`https://demo-rеalty.example/app`)).toBe(true)
    expect(isAllowedEmailLink('https://s-t-r.example/app')).toBe(false)
    expect(isAllowedEmailLink('https://h-o-l-d.example/app')).toBe(false)
    /* As text, a punycode word is read decoded too. */
    expect(tippingOffWords(new URL(`https://${host}`).hostname)).not.toEqual([])
  })
})

describe('ordinary names and text are read as before', () => {
  const ORDINARY = [
    'Holden',
    'Demo Holden Court',
    'Strand',
    'Demo Strand Residences',
    'Demo Stars Court',
    'Demo Sarsaparilla',
    'Demo Rears',
    'Demo Holding Realty',
    'Demo Holdings Ltd',
    'Match Point Demo Residences',
    'Demo Flag Tower',
    'Demo Realty L.L.C.',
    'Demo Tower B',
    'Tower A B',
    '1204',
    'Unit 12.5',
    'Unit 10',
    'Demo Hills 2',
    "Demo O'Neill Homes",
    'Demo Marina (Phase II)',
    'Demo Café Residences',
    'Demo Zürich Homes',
    'A household name',
    'The link holder',
    'Strategy meeting',
    'Demo Upholder Estates',
    'Demo Reporter Lane',
    'Demo Filingham Court',
    'Demo Policeman Row',
  ]

  it('a fixed list of ordinary names passes, as it did', () => {
    for (const name of ORDINARY) {
      /* "Holding", "Flag" and "Match" are refused words in an email's own copy and ordinary only in a name (nameRefusal). */
      if (!/\b(?:Holding|Holdings|Flag|Match)\b/.test(name)) expect(tippingOffWords(name), name).toEqual([])
      expect(nameRefusal(name), name).toBeNull()
    }
  })

  it('"Demo H0lding" is still the ordinary "Holding", and "Demo H.O.L.D.I.N.G" too', () => {
    expect(nameRefusal('Demo H0lding Realty')).toBeNull()
    expect(nameRefusal('Demo H.O.L.D.I.N.G Realty')).toBeNull()
    expect(nameRefusal('Demo H0ld Realty')).toBe('word')
  })

  it('3,000 seeded texts of plain letters and spaces are unchanged by normalising, so read exactly as before', () => {
    const next = random(7)
    const letters = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
    for (let run = 0; run < 3000; run += 1) {
      const words: string[] = []
      const count = 1 + Math.floor(next() * 6)
      for (let at = 0; at < count; at += 1) {
        /* Words of two letters or more, as in a name; single letters are tested below. */
        const size = 2 + Math.floor(next() * 9)
        words.push(Array.from({ length: size }, () => pick(next, [...letters])).join(''))
      }
      const text = words.join(pick(next, [' ', ' - ', ', ', '. ']))
      expect(normaliseForWordCheck(text), text).toBe(text)
    }
  })

  it('one or two single letters are never joined; only a run of three or more is', () => {
    expect(normaliseForWordCheck('Tower A B, unit 5')).toBe('Tower A B, unit 5')
    expect(normaliseForWordCheck('Block S T')).toBe('Block S T')
    expect(normaliseForWordCheck('Block S T R')).toBe('Block STR')
    expect(normaliseForWordCheck('Plot 4 - A')).toBe('Plot 4 - A')
  })

  it('digits next to no letter are left alone', () => {
    for (const text of ['Unit 10', '1204', 'Floor 01, unit 11', '2026-12-10']) expect(normaliseForWordCheck(text), text).toBe(text)
  })

  it('text in Arabic script, with or without its vowel marks, carries no refused word', () => {
    const next = random(11)
    for (let run = 0; run < 500; run += 1) {
      const text = Array.from({ length: 12 }, () => String.fromCodePoint(0x0627 + Math.floor(next() * 26)) + (next() < 0.4 ? String.fromCodePoint(0x064b + Math.floor(next() * 8)) : '')).join('')
      expect(tippingOffWords(text)).toEqual([])
    }
  })
})

describe('punycode (RFC 3492)', () => {
  it('decodes what the URL standard encodes, for 1,000 seeded labels', () => {
    const next = random(3492)
    const alphabet = ['a', 'b', 'r', 'e', 'p', 'o', 'ü', 'é', 'а', 'е', 'о', 'р', 'ο', 'ب', '中', '1', '-']
    let encoded = 0
    for (let run = 0; run < 1000; run += 1) {
      const label = `${pick(next, ['a', 'ü', 'а'])}${Array.from({ length: 1 + Math.floor(next() * 10) }, () => pick(next, alphabet)).join('')}z`
      const ascii = domainToASCII(label)
      if (!ascii.startsWith('xn--')) continue
      encoded += 1
      expect(decodePunycode(ascii.slice(4)), label).toBe(domainToUnicode(ascii))
    }
    expect(encoded).toBeGreaterThan(500)
  })

  it('refuses what is not punycode', () => {
    expect(decodePunycode('ü-abc')).toBeNull()
    expect(decodePunycode('99999999999999999999')).toBeNull()
    expect(normaliseForWordCheck('xn--!!')).toBe('xn--!!')
  })
})

/*
 * Adversarial review of the words pass (10 December 2026). Two holes the
 * property tests above did not reach: the digit one and the capital I read
 * as the letter i or l in the other way round from the one step 5 takes, and
 * the Hangul fillers, which are letters by category (Lo) but invisible
 * (Default_Ignorable_Code_Point).
 */
describe('review: disguises the first property tests did not reach', () => {
  it('a digit one, a small l or a capital I standing for the letter i or l is read both ways', () => {
    for (const written of ['Demo 1nvestigation', 'Demo susp1cious', 'Demo f1led', 'Demo pol1ce', 'Demo sanct1ons', 'Demo terror1sm', 'Demo F1U', 'Demo FlU', 'Demo lnvestigation', 'Demo suspiclous', 'Demo hoId', 'Demo fiIed', 'Demo A1FT', 'Demo RFlT']) {
      expect(tippingOffWords(written), written).not.toEqual([])
      expect(nameRefusal(written), written).toBe('word')
      expect(() => assertNoTippingOff({ subject: 'Demo Realty', text: `Your file: ${written}.` }), written).toThrow(TippingOffEmailError)
    }
  })

  it('a Hangul filler, which draws nothing, is taken out like a zero-width space', () => {
    for (const filler of ['ᅟ', 'ᅠ', 'ㅤ', 'ﾠ']) {
      for (const written of [`Demo rep${filler}ort`, `Demo S${filler}T${filler}R`, `Demo h${filler}o${filler}l${filler}d`]) {
        expect(tippingOffWords(written), JSON.stringify(written)).not.toEqual([])
        expect(nameRefusal(written), JSON.stringify(written)).toBe('word')
      }
    }
  })

  it('ordinary names with a one, an l or a capital I beside letters still pass', () => {
    for (const name of ['Demo Tower 1A', 'Demo Villa B1', 'Demo McIntyre Homes', 'Demo Hills 1', 'Demo Holden Court', 'Demo Filingham Court', 'Demo Policeman Row', 'Demo Link Holder', 'Demo Fields', 'Demo Lily Court', 'Demo Isla Residences', 'Demo Al Furjan', 'Demo Islands', 'Demo IL Tower', 'Demo Phase II', 'Demo Building 1F', 'Demo Sail Tower', 'Demo Old Town', 'Demo Flight Club', 'Demo Pilot Lane']) {
      expect(nameRefusal(name), name).toBeNull()
      expect(tippingOffWords(name), name).toEqual([])
    }
  })
})
