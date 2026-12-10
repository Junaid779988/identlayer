/**
 * Text as a reader sees it, for the tipping-off word check (CLAUDE.md rule 3;
 * words pass, 10 December 2026). A refused word can be disguised so that a
 * plain pattern misses it while a person still reads it: "report" written
 * with a Cyrillic er (U+0440) for its p, with a zero-width space (U+200B)
 * inside it, or with an accent on its e; "STR" in full-width letters;
 * "S T R" or "h-o-l-d" with its letters split; "rep0rt"; or a host written
 * in punycode. `normaliseForWordCheck` undoes each of these, and
 * core `tippingOffWords` reads both the text as written and the text as
 * normalised here, so nothing that matched before stops matching.
 *
 * The steps, in order:
 *
 *  1. Punycode labels ("xn--...") are decoded (RFC 3492, section 6.2; the
 *     "xn--" ACE prefix is RFC 5890, section 2.3.2.5), so a host's words are
 *     read in the letters a browser shows.
 *  2. Unicode NFKC (UAX #15): full-width and other compatibility forms
 *     become their plain letters (FULLWIDTH LATIN CAPITAL LETTER S to S, the
 *     ligature U+FB01 to "fi").
 *  3. Combining marks (general category M) are taken off after a canonical
 *     decomposition (NFD), and format characters (general category Cf: the
 *     zero-width space U+200B, joiners U+200C and U+200D, the soft hyphen
 *     U+00AD, the word joiner U+2060, the byte order mark U+FEFF, the
 *     direction marks) are removed, with every other Default_Ignorable_Code_Point
 *     (the Hangul fillers draw nothing but are letters by category). The result is put back in NFC.
 *  4. A small set of look-alike letters is mapped to the Latin letter they
 *     are mistaken for (LOOK_ALIKES below). The set is drawn from the kind of
 *     mapping Unicode TR39 ("Unicode Security Mechanisms", section 4,
 *     confusable detection, data file confusables.txt) lists, kept to
 *     Cyrillic, Greek and Armenian letters that are drawn the same as a Latin
 *     letter in common fonts. Each source character below is named by its
 *     Unicode character name, checked against the Unicode Character
 *     Database 15.1 here. The confusables.txt file itself could not be read
 *     from this build (www.unicode.org is not reachable), so the subset is
 *     not checked line by line against it: open question 223.
 *  5. The digits 0 and 1 are read as the letters O and l (TR39 maps
 *     DIGIT ZERO to LATIN CAPITAL LETTER O and DIGIT ONE to LATIN SMALL
 *     LETTER L) only where they touch a letter, so "rep0rt" reads "repOrt"
 *     while "Unit 10" and "1204" are left alone.
 *     The other readings of the one, l and I class (a one or an l as i, a
 *     capital I as l) are read too: otherReadingsForWordCheck below.
 *  6. Three or more single letters split by spaces, hyphens, dots,
 *     underscores, slashes or similar marks are written together: "S T R",
 *     "h-o-l-d", "r.e.p.o.r.t". Each refused word has at least three
 *     letters, so a run of two ("Tower A B") is never joined. Any underscore
 *     left is then read as a space.
 *
 * Not undone, and so still passing the check: a word split into pieces
 * longer than one letter ("rep ort", "re-port"), letters outside the set
 * below, and spelling ("ripport"). Ordinary text is unchanged by steps 4 to 6
 * unless it holds one of these characters, a 0 or 1 next to a letter, or a
 * run of three or more split single letters (property test in
 * word-normalise.test.ts).
 */

/**
 * Look-alike letters and the Latin letter each is read as (step 4). Upper
 * case stays upper case, so report codes, which are matched in capitals only,
 * are read in capitals ("STR" written with a Cyrillic dze and te reads "STR").
 */
export const LOOK_ALIKES: Readonly<Record<string, string>> = {
  /* Cyrillic small letters. */
  '\u0430': 'a', // CYRILLIC SMALL LETTER A
  '\u0435': 'e', // CYRILLIC SMALL LETTER IE
  '\u043E': 'o', // CYRILLIC SMALL LETTER O
  '\u0440': 'p', // CYRILLIC SMALL LETTER ER
  '\u0441': 'c', // CYRILLIC SMALL LETTER ES
  '\u0443': 'y', // CYRILLIC SMALL LETTER U
  '\u0445': 'x', // CYRILLIC SMALL LETTER HA
  '\u0455': 's', // CYRILLIC SMALL LETTER DZE
  '\u0456': 'i', // CYRILLIC SMALL LETTER BYELORUSSIAN-UKRAINIAN I
  '\u0458': 'j', // CYRILLIC SMALL LETTER JE
  '\u04BB': 'h', // CYRILLIC SMALL LETTER SHHA
  '\u0501': 'd', // CYRILLIC SMALL LETTER KOMI DE
  '\u051B': 'q', // CYRILLIC SMALL LETTER QA
  '\u051D': 'w', // CYRILLIC SMALL LETTER WE
  '\u04CF': 'l', // CYRILLIC SMALL LETTER PALOCHKA
  /* Cyrillic capital letters. */
  '\u0410': 'A', // CYRILLIC CAPITAL LETTER A
  '\u0412': 'B', // CYRILLIC CAPITAL LETTER VE
  '\u0415': 'E', // CYRILLIC CAPITAL LETTER IE
  '\u041A': 'K', // CYRILLIC CAPITAL LETTER KA
  '\u041C': 'M', // CYRILLIC CAPITAL LETTER EM
  '\u041D': 'H', // CYRILLIC CAPITAL LETTER EN
  '\u041E': 'O', // CYRILLIC CAPITAL LETTER O
  '\u0420': 'P', // CYRILLIC CAPITAL LETTER ER
  '\u0421': 'C', // CYRILLIC CAPITAL LETTER ES
  '\u0422': 'T', // CYRILLIC CAPITAL LETTER TE
  '\u0423': 'Y', // CYRILLIC CAPITAL LETTER U
  '\u0425': 'X', // CYRILLIC CAPITAL LETTER HA
  '\u0405': 'S', // CYRILLIC CAPITAL LETTER DZE
  '\u0406': 'I', // CYRILLIC CAPITAL LETTER BYELORUSSIAN-UKRAINIAN I
  '\u0408': 'J', // CYRILLIC CAPITAL LETTER JE
  '\u04C0': 'I', // CYRILLIC LETTER PALOCHKA
  '\u051A': 'Q', // CYRILLIC CAPITAL LETTER QA
  '\u051C': 'W', // CYRILLIC CAPITAL LETTER WE
  /* Greek. */
  '\u0391': 'A', // GREEK CAPITAL LETTER ALPHA
  '\u0392': 'B', // GREEK CAPITAL LETTER BETA
  '\u0395': 'E', // GREEK CAPITAL LETTER EPSILON
  '\u0396': 'Z', // GREEK CAPITAL LETTER ZETA
  '\u0397': 'H', // GREEK CAPITAL LETTER ETA
  '\u0399': 'I', // GREEK CAPITAL LETTER IOTA
  '\u039A': 'K', // GREEK CAPITAL LETTER KAPPA
  '\u039C': 'M', // GREEK CAPITAL LETTER MU
  '\u039D': 'N', // GREEK CAPITAL LETTER NU
  '\u039F': 'O', // GREEK CAPITAL LETTER OMICRON
  '\u03A1': 'P', // GREEK CAPITAL LETTER RHO
  '\u03A4': 'T', // GREEK CAPITAL LETTER TAU
  '\u03A5': 'Y', // GREEK CAPITAL LETTER UPSILON
  '\u03A7': 'X', // GREEK CAPITAL LETTER CHI
  '\u03B1': 'a', // GREEK SMALL LETTER ALPHA
  '\u03B9': 'i', // GREEK SMALL LETTER IOTA
  '\u03BD': 'v', // GREEK SMALL LETTER NU
  '\u03BF': 'o', // GREEK SMALL LETTER OMICRON
  /* Armenian. */
  '\u0585': 'o', // ARMENIAN SMALL LETTER OH
  '\u057D': 'u', // ARMENIAN SMALL LETTER SEH
  /* Latin letters that are not ASCII and survive NFKC and the removal of marks. */
  '\u0131': 'i', // LATIN SMALL LETTER DOTLESS I
  '\u0251': 'a', // LATIN SMALL LETTER ALPHA
  '\u0261': 'g', // LATIN SMALL LETTER SCRIPT G
}

const LOOK_ALIKE_PATTERN = new RegExp(`[${Object.keys(LOOK_ALIKES).join('')}]`, 'gu')

/** Marks that may split single letters (step 6): white space, hyphens and dashes, dots, underscores, slashes, bars, bullets, asterisks, plus signs, tildes, commas, apostrophes, colons. */
const SPLIT = "[\\s\\-\\u2010-\\u2015\\u2212.\\u00B7\\u2022\\u2027_/\\\\|*+~,'\\u2019:]+"
/** Three or more single letters with marks between them: each letter stands alone (no letter or digit touches it except across a mark). */
const SPLIT_LETTERS = new RegExp(`(?<![\\p{L}\\p{N}])\\p{L}(?:${SPLIT}\\p{L}(?![\\p{L}\\p{N}])){2,}`, 'gu')

/* RFC 3492 section 5, the parameter values for Punycode. */
const BASE = 36
const TMIN = 1
const TMAX = 26
const SKEW = 38
const DAMP = 700
const INITIAL_BIAS = 72
const INITIAL_N = 128

/* RFC 3492 section 6.1. */
function adapt(delta: number, numPoints: number, firstTime: boolean): number {
  let d = firstTime ? Math.floor(delta / DAMP) : delta >> 1
  d += Math.floor(d / numPoints)
  let k = 0
  while (d > ((BASE - TMIN) * TMAX) >> 1) {
    d = Math.floor(d / (BASE - TMIN))
    k += BASE
  }
  return k + Math.floor(((BASE - TMIN + 1) * d) / (d + SKEW))
}

function digitValue(code: number): number {
  if (code >= 0x30 && code <= 0x39) return code - 22 // "0" to "9" are 26 to 35
  if (code >= 0x41 && code <= 0x5a) return code - 0x41 // "A" to "Z" are 0 to 25
  if (code >= 0x61 && code <= 0x7a) return code - 0x61 // "a" to "z" are 0 to 25
  return BASE
}

/**
 * Decodes one Punycode string (the part after "xn--"), RFC 3492 section 6.2.
 * Returns null when it is not valid Punycode, and the caller then reads the
 * label as written.
 */
export function decodePunycode(input: string): string | null {
  const output: number[] = []
  const last = input.lastIndexOf('-')
  const basic = last < 0 ? 0 : last
  for (let j = 0; j < basic; j += 1) {
    const code = input.charCodeAt(j)
    if (code >= 0x80) return null
    output.push(code)
  }
  let n = INITIAL_N
  let i = 0
  let bias = INITIAL_BIAS
  for (let index = basic > 0 ? basic + 1 : 0; index < input.length; ) {
    const oldi = i
    let w = 1
    for (let k = BASE; ; k += BASE) {
      if (index >= input.length) return null
      const digit = digitValue(input.charCodeAt(index))
      index += 1
      if (digit >= BASE) return null
      i += digit * w
      if (!Number.isSafeInteger(i)) return null
      const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias
      if (digit < t) break
      w *= BASE - t
    }
    bias = adapt(i - oldi, output.length + 1, oldi === 0)
    n += Math.floor(i / (output.length + 1))
    if (n > 0x10ffff) return null
    i %= output.length + 1
    output.splice(i, 0, n)
    i += 1
  }
  try {
    return String.fromCodePoint(...output)
  } catch {
    return null
  }
}

/** Every "xn--" label decoded (step 1). A label that is not valid Punycode is left as written. */
function decodePunycodeLabels(text: string): string {
  return text.replace(/(?<![\p{L}\p{N}])xn--([A-Za-z0-9-]+)/giu, (whole, rest: string) => decodePunycode(rest) ?? whole)
}

/** Steps 1 to 4: punycode decoded, NFKC, no marks and nothing invisible, look-alike letters read as Latin. */
function plainLetters(text: string): string {
  const decoded = decodePunycodeLabels(text)
  /*
   * Default_Ignorable_Code_Point (Unicode UAX #44, DerivedCoreProperties.txt) as well as Cf: characters a renderer draws
   * as nothing. Most are Cf or M already; the Hangul fillers (U+115F, U+1160, U+3164, U+FFA0) are letters by category (Lo)
   * and draw nothing, so "rep\u3164ort" reads "report" (adversarial review of the words pass).
   */
  const plain = decoded.normalize('NFKC').normalize('NFD').replace(/[\p{M}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '').normalize('NFC')
  return plain.replace(LOOK_ALIKE_PATTERN, (char) => LOOK_ALIKES[char] ?? char)
}

/** Step 6: runs of three or more split single letters joined, then any underscore left read as a space. */
function joinSplitLetters(text: string): string {
  /* An underscore is a word character to a pattern's \b, so one left after a joined run ("S_T_R_") would hide the word: read it as a space. */
  return text.replace(SPLIT_LETTERS, (run) => run.replace(new RegExp(SPLIT, 'gu'), '')).replace(/_/g, ' ')
}

/** Text as a reader sees it, for the word check. See the comment at the top of this file. */
export function normaliseForWordCheck(text: string): string {
  const latin = plainLetters(text)
  const digits = latin.replace(/(?<=\p{L})[01]|[01](?=\p{L})/gu, (digit) => (digit === '0' ? 'O' : 'l'))
  return joinSplitLetters(digits)
}

const isLower = (char: string | undefined): boolean => char !== undefined && /\p{Ll}/u.test(char)

/**
 * The other readings of the one, l and I class (adversarial review of the
 * words pass). TR39 confusables.txt puts DIGIT ONE, LATIN CAPITAL LETTER I
 * and LATIN SMALL LETTER L in one class, so a reader takes any of them for
 * an i or an l. Step 5 reads a one as l only. These readings take the other
 * ways, a one as i ("susp1cious", "f1led") and a capital I between small
 * letters as l ("hoId"); or a small l as i as well ("lnvestigation", and
 * "FlU" as "FIU": beside capitals only it is read as a capital, since report
 * codes are matched in capitals). A zero is read as O, as in step 5. The
 * word check reads these as well as normaliseForWordCheck. They are only
 * ever read for refused words, never shown, so an ordinary name passes as
 * before unless one of these readings holds a refused word
 * (word-normalise.test.ts lists ordinary names that hold these letters).
 */
export function otherReadingsForWordCheck(text: string): string[] {
  const chars = Array.from(joinSplitLetters(plainLetters(text)))
  const read = (smallLAsI: boolean) =>
    chars
      .map((char, at) => {
        const before = chars[at - 1]
        const after = chars[at + 1]
        const letterBeside = (before !== undefined && /\p{L}/u.test(before)) || (after !== undefined && /\p{L}/u.test(after))
        if (char === '0') return letterBeside ? 'O' : char
        if (char === '1' || (smallLAsI && char === 'l')) {
          if (!letterBeside) return char
          return isLower(before) || isLower(after) ? 'i' : 'I'
        }
        if (!smallLAsI && char === 'I') return isLower(before) && isLower(after) ? 'l' : char
        return char
      })
      .join('')
  return [read(false), read(true)]
}

/** Every reading the word check reads, besides the text as written: normaliseForWordCheck and otherReadingsForWordCheck. */
export function wordCheckReadings(text: string): string[] {
  return [...new Set([normaliseForWordCheck(text), ...otherReadingsForWordCheck(text)])]
}
