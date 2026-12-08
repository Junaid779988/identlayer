/**
 * Name normalisation for screening.
 *
 * The goal is that two spellings of the same name produce the same or nearly
 * the same tokens, so the matcher in ./screening.ts can score them. Nothing
 * here decides anything.
 *
 * Rules, applied in this order:
 *
 *  R0  Only the first NAME_MAX_LENGTH characters are read and at most
 *      NAME_MAX_TOKENS tokens are kept, so a very long input cannot make the
 *      matcher slow. `truncated` is true on the result when either limit cut
 *      something off. Real names are far below both limits.
 *  R1  Arabic letters, before any Unicode decomposition:
 *      - alef variants (آ U+0622, أ U+0623, إ U+0625, ٱ U+0671) become bare alef (ا U+0627);
 *      - ta marbuta (ة U+0629) becomes ha (ه U+0647);
 *      - alef maqsura (ى U+0649) and Farsi yeh (ی U+06CC) become ya (ي U+064A);
 *      - keheh (ک U+06A9), the kaf used in Persian and Urdu text, becomes kaf (ك U+0643);
 *      - tatweel (ـ U+0640) is removed;
 *      - harakat and other Arabic marks (U+064B to U+065F, U+0670, U+06D6 to U+06ED) are removed.
 *  R2  Unicode NFKD: compatibility decomposition, so full-width letters,
 *      ligatures and Arabic presentation forms become their plain letters and
 *      accented letters become a base letter plus combining marks.
 *  R3  Every combining mark (Unicode category M) is removed. This strips
 *      diacritics: "José" and "Jose" are the same. As a side effect hamza
 *      carried on waw or ya (ؤ, ئ) leaves the bare letter.
 *  R4  Letters that NFKD does not decompose are mapped by hand:
 *      ß to ss, æ to ae, œ to oe, ø to o, đ and ð to d, ł to l, ı to i, þ to th.
 *  R5  Case fold with toLowerCase (no locale).
 *  R6  Apostrophes and similar marks inside a word are removed without leaving
 *      a space (' ’ ‘ ʼ ʿ ʾ `), so "O'Brien" is "obrien" and "Sa'id" is "said".
 *  R7  Every other character that is not a letter or a digit becomes a space.
 *      Hyphens, dots, commas and slashes all separate tokens: "Al-Rashid" is "al rashid".
 *  R8  Runs of whitespace collapse to one space, and the ends are trimmed.
 *  R9  Particles are brought to one spelling per token:
 *      - al, el, ul, il            become "al"   (the article)
 *      - bin, ben, ibn, bn         become "bin"  (son of)
 *      - bint, binti, binte        become "bint" (daughter of)
 *      - abd, abdul, abdel, abdal, abdoul, abdu  become "abd", and the forms
 *        that carry the article (all but "abd") are followed by "al"
 *      - abdullah, abdallah, abdulla, abdalla, abdellah, abdollah become "abd allah"
 *      - a token that starts with abdul, abdel or abdal followed by three or
 *        more letters is split: "abdulrahman" is "abd al rahman"
 *      - Arabic script: ابن becomes بن; a token that starts with the article
 *        ال and has at least two more letters loses the article, because the
 *        article is always written joined in Arabic. The word الله is kept
 *        whole: its first letters are not the article. A token that starts
 *        with عبد followed by الله or by the article and two or more letters
 *        is split the same way as the Latin forms, so عبدالله and عبد الله,
 *        and عبدالرحمن and عبد الرحمن, give the same tokens.
 *      A glued Latin article ("alrashid") is not split here, because many
 *      names simply start with "al" (Ali, Alan, Albert). The matcher treats
 *      "alrashid" and "rashid" as near equal instead, using stripGluedArticle.
 *  R10 The match key drops the article token "al" and sorts the remaining
 *      tokens, so word order and the presence of the article do not matter:
 *      "Rashid, Ahmed Al" and "Ahmed al-Rashid" share the key "ahmed rashid".
 *
 * Not done: transliteration between scripts. An Arabic-script name never
 * equals a Latin-script name here. List entries normally carry aliases in both
 * scripts, and the matcher compares every name with every alias.
 */

const ALEF_VARIANTS = /[آأإٱ]/g
const TA_MARBUTA = /ة/g
const ALEF_MAQSURA = /[ىی]/g
const KEHEH = /ک/g
const TATWEEL = /ـ/g
const HARAKAT = /[ً-ٰٟۖ-ۭ]/g
const COMBINING_MARKS = /\p{M}/gu
const APOSTROPHES = /['’‘ʼʿʾ`ʻ]/g
const NOT_LETTER_OR_DIGIT = /[^\p{L}\p{N}]+/gu

const SPECIAL_LETTERS: Readonly<Record<string, string>> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  đ: 'd',
  ð: 'd',
  ł: 'l',
  ı: 'i',
  þ: 'th',
}
const SPECIAL_LETTER_PATTERN = /[ßæœøđðłıþ]/g

/** The canonical article token. */
export const ARTICLE = 'al'

const PARTICLE_VARIANTS: Readonly<Record<string, readonly string[]>> = {
  al: ['al'],
  el: ['al'],
  ul: ['al'],
  il: ['al'],
  bin: ['bin'],
  ben: ['bin'],
  ibn: ['bin'],
  bn: ['bin'],
  bint: ['bint'],
  binti: ['bint'],
  binte: ['bint'],
  abd: ['abd'],
  abdul: ['abd', 'al'],
  abdel: ['abd', 'al'],
  abdal: ['abd', 'al'],
  abdoul: ['abd', 'al'],
  abdu: ['abd', 'al'],
  abdullah: ['abd', 'allah'],
  abdallah: ['abd', 'allah'],
  abdulla: ['abd', 'allah'],
  abdalla: ['abd', 'allah'],
  abdellah: ['abd', 'allah'],
  abdollah: ['abd', 'allah'],
  'ابن': ['بن'],
}

const GLUED_ABD = /^abd(?:ul|el|al)([a-z]{3,})$/
const ARABIC_ALLAH = 'الله'
const ARABIC_ABD = 'عبد'
const GLUED_ARABIC_ABD = /^عبدال(\p{Script=Arabic}{2,})$/u

/** Longest input normaliseName reads, in UTF-16 code units. */
export const NAME_MAX_LENGTH = 512
/** Most tokens normaliseName keeps. */
export const NAME_MAX_TOKENS = 24
const ARABIC_ARTICLE = /^ال(\p{Script=Arabic}{2,})$/u
const GLUED_LATIN_ARTICLE = /^(?:al|el)([a-z]{4,})$/

export interface NormalisedName {
  original: string
  /** After rules R1 to R8: folded text with single spaces. */
  folded: string
  /** After R9: tokens in their original order, particles in one spelling. */
  tokens: string[]
  /** After R10: tokens without the article, sorted, joined by a space. */
  key: string
  /** True when the input was longer than the limits of R0 and part of it was not read. */
  truncated: boolean
}

/** Rule R1 on its own. */
export function normaliseArabic(text: string): string {
  return text
    .replace(ALEF_VARIANTS, 'ا')
    .replace(TA_MARBUTA, 'ه')
    .replace(ALEF_MAQSURA, 'ي')
    .replace(KEHEH, 'ك')
    .replace(TATWEEL, '')
    .replace(HARAKAT, '')
}

/** Rules R1 to R8. */
export function foldName(text: string): string {
  return normaliseArabic(text)
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(SPECIAL_LETTER_PATTERN, (letter) => SPECIAL_LETTERS[letter] ?? letter)
    .replace(APOSTROPHES, '')
    .replace(NOT_LETTER_OR_DIGIT, ' ')
    .trim()
}

/** Rule R9 for one folded token. */
export function canonicalParticle(token: string): string[] {
  const known = Object.hasOwn(PARTICLE_VARIANTS, token) ? PARTICLE_VARIANTS[token] : undefined
  if (known !== undefined) return [...known]
  if (token === ARABIC_ALLAH) return [token]
  if (token === ARABIC_ABD + ARABIC_ALLAH) return [ARABIC_ABD, ARABIC_ALLAH]
  const gluedArabic = GLUED_ARABIC_ABD.exec(token)
  if (gluedArabic?.[1] !== undefined) return [ARABIC_ABD, gluedArabic[1]]
  const glued = GLUED_ABD.exec(token)
  if (glued?.[1] !== undefined) return ['abd', ARTICLE, glued[1]]
  const arabic = ARABIC_ARTICLE.exec(token)
  if (arabic?.[1] !== undefined) return [arabic[1]]
  return [token]
}

/**
 * The token without a glued Latin article, or null when it has none:
 * "alrashid" gives "rashid", "elsayed" gives "sayed", "ali" gives null.
 * Used by the matcher as a near-equal variant, never applied to stored keys.
 */
export function stripGluedArticle(token: string): string | null {
  const match = GLUED_LATIN_ARTICLE.exec(token)
  return match?.[1] ?? null
}

/** Apply every rule and return the tokens and the match key. */
export function normaliseName(original: string): NormalisedName {
  const text = typeof original === 'string' ? original : ''
  const tooLong = text.length > NAME_MAX_LENGTH
  const folded = foldName(tooLong ? text.slice(0, NAME_MAX_LENGTH) : text)
  const allTokens = folded.length === 0 ? [] : folded.split(' ').flatMap(canonicalParticle)
  const tokens = allTokens.slice(0, NAME_MAX_TOKENS)
  const key = tokens
    .filter((token) => token !== ARTICLE)
    .sort()
    .join(' ')
  return { original, folded, tokens, key, truncated: tooLong || allTokens.length > NAME_MAX_TOKENS }
}

/** The tokens used for comparison: canonical tokens without the article. */
export function comparisonTokens(name: NormalisedName): string[] {
  return name.tokens.filter((token) => token !== ARTICLE)
}
