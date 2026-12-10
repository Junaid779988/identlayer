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
 * Round 14 adds four readings (below LOOK_ALIKES, which now holds Lisu
 * letters and small capitals too, and the Braille blank read as a space):
 * digits and symbols for letters ("REPOR7", "susp!cious", "$TR"), Hangul
 * fillers read as spaces, words split into longer pieces ("rep ort"), and
 * misspellings one edit from a refused word of five letters or more
 * ("reprot"). See wordCheckReadings.
 *
 * Not undone, and so still passing the check: letters outside the set
 * below, misspellings two edits away ("ripport") or of shorter words
 * ("hpld"), and pieces split by a mark outside step 6's set ("rep=ort"). The
 * review of round 14 added: a substitute standing alone among split letters
 * ("$ T R"), letters drawn as splitting punctuation (SPLIT_LOOK_ALIKES), and
 * misspellings of the plurals and of the words of refused phrases. Ordinary text is unchanged by
 * steps 4 to 6 unless it holds one of these characters, a 0 or 1 next to a
 * letter, or a run of three or more split single letters (property test in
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
  /*
   * Lisu letters drawn as Latin capitals (round 14). Each line is the mapping confusables.txt gives
   * (Version 18.0.0, read 10 December 2026 from the copy ICU keeps at
   * https://raw.githubusercontent.com/unicode-org/icu/main/icu4c/source/data/unidata/confusables.txt, since
   * www.unicode.org is not reachable from this build, question 223), e.g. "A4E3 ; 0052 ; MA # LISU LETTER ZHA →
   * LATIN CAPITAL LETTER R". Lisu letters that the file maps to a letter outside A to Z (TSHA, AE, EU, CHA, NGA, UE,
   * GHA, OE) are not read.
   */
  '\uA4D0': 'B', // LISU LETTER BA
  '\uA4D1': 'P', // LISU LETTER PA
  '\uA4D2': 'd', // LISU LETTER PHA
  '\uA4D3': 'D', // LISU LETTER DA
  '\uA4D4': 'T', // LISU LETTER TA
  '\uA4D6': 'G', // LISU LETTER GA
  '\uA4D7': 'K', // LISU LETTER KA
  '\uA4D9': 'J', // LISU LETTER JA
  '\uA4DA': 'C', // LISU LETTER CA
  '\uA4DC': 'Z', // LISU LETTER DZA
  '\uA4DD': 'F', // LISU LETTER TSA
  '\uA4DF': 'M', // LISU LETTER MA
  '\uA4E0': 'N', // LISU LETTER NA
  '\uA4E1': 'L', // LISU LETTER LA
  '\uA4E2': 'S', // LISU LETTER SA
  '\uA4E3': 'R', // LISU LETTER ZHA
  '\uA4E6': 'V', // LISU LETTER HA
  '\uA4E7': 'H', // LISU LETTER XA
  '\uA4EA': 'W', // LISU LETTER WA
  '\uA4EB': 'X', // LISU LETTER SHA
  '\uA4EC': 'Y', // LISU LETTER YA
  '\uA4EE': 'A', // LISU LETTER A
  '\uA4F0': 'E', // LISU LETTER E
  '\uA4F2': 'l', // LISU LETTER I (confusables.txt: LATIN SMALL LETTER L; the one, l and I readings read it as i too)
  '\uA4F3': 'O', // LISU LETTER O
  '\uA4F4': 'U', // LISU LETTER U
  /*
   * Small capitals (round 14), read as the capital they are drawn as, so "ꜱᴛʀ" is the code STR and "ʀᴇᴘᴏʀᴛ" is
   * "REPORT" (words are matched in any case). confusables.txt (same copy) maps eleven of them to a Latin letter:
   * C, I, O, S, U, V, W, Y, Z to the small letter, K to LATIN SMALL LETTER KRA and M to LATIN SMALL LETTER TURNED W.
   * The others (A, B, D, E, F, G, H, J, L, N, P, Q, R, T) are not in the file: TR39 does not count them as
   * confusable, but a reader still reads each as its letter, so they are read here as our own rule, each named by its
   * Unicode character name (Unicode Character Database 15.1, checked here). Question 238.
   */
  '\u1D00': 'A', // LATIN LETTER SMALL CAPITAL A
  '\u0299': 'B', // LATIN LETTER SMALL CAPITAL B
  '\u1D04': 'C', // LATIN LETTER SMALL CAPITAL C
  '\u1D05': 'D', // LATIN LETTER SMALL CAPITAL D
  '\u1D07': 'E', // LATIN LETTER SMALL CAPITAL E
  '\uA730': 'F', // LATIN LETTER SMALL CAPITAL F
  '\u0262': 'G', // LATIN LETTER SMALL CAPITAL G
  '\u029C': 'H', // LATIN LETTER SMALL CAPITAL H
  '\u026A': 'I', // LATIN LETTER SMALL CAPITAL I
  '\u1D0A': 'J', // LATIN LETTER SMALL CAPITAL J
  '\u1D0B': 'K', // LATIN LETTER SMALL CAPITAL K
  '\u029F': 'L', // LATIN LETTER SMALL CAPITAL L
  '\u1D0D': 'M', // LATIN LETTER SMALL CAPITAL M
  '\u0274': 'N', // LATIN LETTER SMALL CAPITAL N
  '\u1D0F': 'O', // LATIN LETTER SMALL CAPITAL O
  '\u1D18': 'P', // LATIN LETTER SMALL CAPITAL P
  '\uA7AF': 'Q', // LATIN LETTER SMALL CAPITAL Q
  '\u0280': 'R', // LATIN LETTER SMALL CAPITAL R
  '\uA731': 'S', // LATIN LETTER SMALL CAPITAL S
  '\u1D1B': 'T', // LATIN LETTER SMALL CAPITAL T
  '\u1D1C': 'U', // LATIN LETTER SMALL CAPITAL U
  '\u1D20': 'V', // LATIN LETTER SMALL CAPITAL V
  '\u1D21': 'W', // LATIN LETTER SMALL CAPITAL W
  '\u028F': 'Y', // LATIN LETTER SMALL CAPITAL Y
  '\u1D22': 'Z', // LATIN LETTER SMALL CAPITAL Z
}

const LOOK_ALIKE_PATTERN = new RegExp(`[${Object.keys(LOOK_ALIKES).join('')}]`, 'gu')

/**
 * Letters and signs drawn as the punctuation that splits letters (step 6), read as that punctuation (adversarial
 * review of round 14). Most are letters by category (Lm), so "S\uA4F8T\uA4F8R" was one word of three letters to a
 * pattern while a reader sees "S.T.R". Each line is the mapping confusables.txt gives (Version 18.0.0, ICU's copy, see
 * LOOK_ALIKES), e.g. "A4F8 ; 002E ; MA # LISU LETTER TONE MYA TI → FULL STOP" and "02BC ; 0027 ; MA # MODIFIER
 * LETTER APOSTROPHE → APOSTROPHE". LISU PUNCTUATION FULL STOP (A4FF) maps to EQUALS SIGN, which does not split
 * letters, so it is not read (question 238).
 */
export const SPLIT_LOOK_ALIKES: Readonly<Record<string, string>> = {
  '\uA4F8': '.', // LISU LETTER TONE MYA TI → FULL STOP
  '\uA4F9': ',', // LISU LETTER TONE NA PO → COMMA
  '\uA4FA': '..', // LISU LETTER TONE MYA CYA → FULL STOP, FULL STOP
  '\uA4FB': '.,', // LISU LETTER TONE MYA BO → FULL STOP, COMMA
  '\uA4FD': ':', // LISU LETTER TONE MYA JEU → COLON
  '\uA4FE': '-.', // LISU PUNCTUATION COMMA → HYPHEN-MINUS, FULL STOP
  '\u02B9': "'", // MODIFIER LETTER PRIME → APOSTROPHE
  '\u02BB': "'", // MODIFIER LETTER TURNED COMMA → APOSTROPHE
  '\u02BC': "'", // MODIFIER LETTER APOSTROPHE → APOSTROPHE
  '\u02BD': "'", // MODIFIER LETTER REVERSED COMMA → APOSTROPHE
  '\u02C8': "'", // MODIFIER LETTER VERTICAL LINE → APOSTROPHE
  '\u02CA': "'", // MODIFIER LETTER ACUTE ACCENT → APOSTROPHE
  '\u02CB': "'", // MODIFIER LETTER GRAVE ACCENT → APOSTROPHE
  '\u02D0': ':', // MODIFIER LETTER TRIANGULAR COLON → COLON
  '\uA789': ':', // MODIFIER LETTER COLON → COLON
  '\u05F3': "'", // HEBREW PUNCTUATION GERESH → APOSTROPHE
}
const SPLIT_LOOK_ALIKE_PATTERN = new RegExp(`[${Object.keys(SPLIT_LOOK_ALIKES).join('')}]`, 'gu')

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

/**
 * Blank characters that draw an empty space but are not white space to a pattern (round 14). confusables.txt (Version
 * 18.0.0, ICU's copy, see LOOK_ALIKES) maps "2800 ; 0020 ; MA # BRAILLE PATTERN BLANK → SPACE", so the Braille blank
 * is always read as a space. The Hangul fillers (HANGUL CHOSEONG FILLER U+115F, HANGUL JUNGSEONG FILLER U+1160,
 * HANGUL FILLER U+3164, HALFWIDTH HANGUL FILLER U+FFA0; the file maps U+3164 and U+FFA0 to U+1160) are
 * Default_Ignorable_Code_Point and taken out (step 3), which joins "rep\u3164ort"; one used as a space
 * ("Demo\u3164STR\u3164Court") is read as a space as well, in a reading of its own (fillersAsSpaces).
 */
const BRAILLE_BLANK = /\u2800/gu
const HANGUL_FILLERS = /[\u115F\u1160\u3164\uFFA0]/gu

/** Steps 1 to 4: punycode decoded, NFKC, no marks and nothing invisible, look-alike letters read as Latin. */
function plainLetters(text: string, fillersAsSpaces = false): string {
  const decoded = decodePunycodeLabels(text).replace(BRAILLE_BLANK, ' ')
  const spaced = fillersAsSpaces ? decoded.replace(HANGUL_FILLERS, ' ') : decoded
  /*
   * Default_Ignorable_Code_Point (Unicode UAX #44, DerivedCoreProperties.txt) as well as Cf: characters a renderer draws
   * as nothing. Most are Cf or M already; the Hangul fillers (U+115F, U+1160, U+3164, U+FFA0) are letters by category (Lo)
   * and draw nothing, so "rep\u3164ort" reads "report" (adversarial review of the words pass).
   */
  const plain = spaced.normalize('NFKC').normalize('NFD').replace(/[\p{M}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '').normalize('NFC')
  return plain.replace(LOOK_ALIKE_PATTERN, (char) => LOOK_ALIKES[char] ?? char).replace(SPLIT_LOOK_ALIKE_PATTERN, (char) => SPLIT_LOOK_ALIKES[char] ?? char)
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

/*
 * Round 14 (integrator list, 10 December 2026): four more readings. Each is only ever read for refused words, never
 * shown or stored, so an ordinary name is refused only when one of these readings holds a refused word
 * (word-normalise.test.ts holds a fixed list of ordinary names to exactly what the check said before this round).
 */

/**
 * Digits and symbols written for a letter (round 14): "REPOR7", "susp!cious", "$TR", "r3p0rt". TR39 confusables.txt
 * (Version 18.0.0, ICU's copy, see LOOK_ALIKES) lists only DIGIT ZERO → LATIN CAPITAL LETTER O, DIGIT ONE → LATIN
 * SMALL LETTER L and VERTICAL LINE → LATIN SMALL LETTER L among these; the others are the common keyboard
 * substitutions and are our own rule, each named by its Unicode character name (question 238). VERTICAL LINE and
 * PLUS SIGN are left out: they split single letters (step 6). A substitute is read only inside a run of letters,
 * digits and these symbols that holds a letter, so "Unit 10", "2026" and "$ 500" are left alone; it takes capitals
 * when every letter of its run is a capital ("REPOR7" reads "REPORT", "$TR" reads "STR"), else a small letter.
 */
export const SUBSTITUTES: Readonly<Record<string, string>> = {
  '0': 'o', // DIGIT ZERO
  '3': 'e', // DIGIT THREE
  '4': 'a', // DIGIT FOUR
  '5': 's', // DIGIT FIVE
  '7': 't', // DIGIT SEVEN
  '8': 'b', // DIGIT EIGHT
  '9': 'g', // DIGIT NINE
  $: 's', // DOLLAR SIGN
  '@': 'a', // COMMERCIAL AT
  '€': 'e', // EURO SIGN
}
/** DIGIT ONE and EXCLAMATION MARK stand for an i or an l: both are read, as otherReadingsForWordCheck reads a one. */
const I_OR_L = new Set(['1', '!'])
const SUBSTITUTE_RUN = /[\p{L}0-9$@!€]+/gu
/*
 * Three or more single characters, letters or substitutes, split by the marks of step 6, with a letter among them:
 * "r 3 p 0 r t", "$ T R", "F 1 U" (adversarial review of round 14). Each substitute is read as a letter here, so step 6
 * then joins the run. A run with no letter ("1 2 3", "$ 5") is left alone.
 */
const SPLIT_UNIT = '[\\p{L}0-9$@!€]'
const SPLIT_ALONE_AFTER = '(?![\\p{L}\\p{N}$@!€])'
const SPLIT_SUBSTITUTES = new RegExp(`(?<![\\p{L}\\p{N}$@!€])${SPLIT_UNIT}${SPLIT_ALONE_AFTER}(?:${SPLIT}${SPLIT_UNIT}${SPLIT_ALONE_AFTER}){2,}`, 'gu')

/** Every substitute of a run read as a letter: capitals when every letter of the run is a capital. Null when the run holds no letter or only letters. */
function readSubstitutes(run: string, oneAs: 'i' | 'l'): string | null {
  const letters = run.replace(/[^\p{L}]/gu, '')
  const units = run.replace(new RegExp(SPLIT, 'gu'), '')
  if (letters === '' || letters === units) return null
  const capitals = letters === letters.toUpperCase() && letters !== letters.toLowerCase()
  return Array.from(run, (char) => {
    const letter = I_OR_L.has(char) ? oneAs : SUBSTITUTES[char]
    if (letter === undefined) return char
    return capitals ? letter.toUpperCase() : letter
  }).join('')
}

/** The text with every substitute read as a letter, once with a one or "!" as i and once as l. */
export function substitutedReadings(text: string): string[] {
  const plain = plainLetters(text)
  const read = (oneAs: 'i' | 'l') =>
    joinSplitLetters(
      plain
        .replace(SPLIT_SUBSTITUTES, (run) => readSubstitutes(run, oneAs) ?? run)
        .replace(SUBSTITUTE_RUN, (run) => readSubstitutes(run, oneAs) ?? run),
    )
  return [read('i'), read('l')]
}

/** The text with the Hangul fillers read as spaces, for a filler put where a space would be (see HANGUL_FILLERS). */
export function fillersAsSpacesReading(text: string): string {
  return joinSplitLetters(plainLetters(text, true))
}

/**
 * Refused words a disguise may split into pieces longer than one letter (round 14): "rep ort", "sus picious",
 * "inves-tigation". Step 6 joins single letters only. A run of two to eight pieces of letters, with only the marks of
 * step 6 between them, is read joined when the joined letters are exactly one of these words (any case) or one of the
 * report codes (capitals only, as they are matched). A closed list, not the email check's patterns: those match a
 * prefix ("freez" and anything after it), and "Free Zone" joined would be refused. "Holding" is here because an email
 * refuses it; a name takes it out as ordinary (core nameRefusal), so "Demo Hold Ing" passes as a name, as "Demo
 * Holding" does.
 */
export const JOINED_WORDS: readonly string[] = [
  'report', 'reports', 'reported', 'reporting',
  'filed', 'filing',
  'suspicion', 'suspicions', 'suspicious', 'suspiciously',
  'goaml',
  'investigate', 'investigated', 'investigates', 'investigating', 'investigation', 'investigations', 'investigator', 'investigators',
  'freeze', 'freezes', 'freezing', 'frozen',
  'sanction', 'sanctions', 'sanctioned',
  'hold', 'holds', 'holding',
  'matched', 'flagged',
  'terrorism', 'terrorist', 'terrorists',
  'police',
]
/** The report codes, as core email.ts matches them (capitals only, and in the plural). */
const JOINED_CODES = /^(?:FIU|STR|SAR|REAR|DPMSR|HRCA?|CNMR|PNMR|AIFT?|RFIT?)s?$/u
const JOINED_WORD_SET = new Set(JOINED_WORDS)
const PIECE = /\p{L}+/gu
const SPLIT_ONLY = new RegExp(`^${SPLIT}$`, 'u')

/** The text with each run of pieces that joins into a refused word written joined; null when there is none. */
export function joinedPiecesReading(text: string): string | null {
  const pieces = Array.from(text.matchAll(PIECE), (match) => ({ start: match.index, end: match.index + match[0].length, letters: match[0] }))
  let out = ''
  let from = 0
  let changed = false
  for (let at = 0; at < pieces.length; at += 1) {
    let joinedTo = -1
    let letters = pieces[at]!.letters
    for (let to = at + 1; to < pieces.length && to < at + 8; to += 1) {
      if (!SPLIT_ONLY.test(text.slice(pieces[to - 1]!.end, pieces[to]!.start))) break
      letters += pieces[to]!.letters
      if (letters.length > 16) break
      if (JOINED_WORD_SET.has(letters.toLowerCase()) || JOINED_CODES.test(letters)) joinedTo = to
    }
    if (joinedTo < 0) continue
    out += text.slice(from, pieces[at]!.start) + pieces.slice(at, joinedTo + 1).map((piece) => piece.letters).join('')
    from = pieces[joinedTo]!.end
    at = joinedTo
    changed = true
  }
  return changed ? out + text.slice(from) : null
}

/**
 * Misspelt refused words (round 14): a word one edit away from a refused word of five letters or more is read as that
 * word, so "reprot", "suspicous" and "polise" are refused. The written word must have five letters or more too:
 * a four-letter word one edit from "filed" is the ordinary "file", "fled" or "filo", and from "goaml" is "goal". One edit is one letter put in, taken out or changed, or two
 * letters side by side swapped (the optimal string alignment distance of Damerau and Levenshtein). Words of four
 * letters or fewer ("hold", "STR") are left out, and so is "holds", the plural of one: its neighbours are ordinary
 * ("holes", "folds", "hoods", "molds"). Ordinary English words one edit away from a refused word are listed in
 * ORDINARY_NEIGHBOURS and read as written; a word that is not listed is read as the refused word, so a rare ordinary
 * word can be newly refused (question 238).
 */
export const MISSPELT_WORDS: readonly string[] = [
  'report', 'reports', 'reported', 'reporting',
  'filed', 'filing',
  'suspicion', 'suspicious',
  'goaml',
  'investigate', 'investigated', 'investigating', 'investigation', 'investigator',
  'freeze', 'freezing', 'frozen',
  'sanction', 'sanctions', 'sanctioned',
  'matched', 'flagged',
  'terrorism', 'terrorist',
  'police',
  /* Adversarial review of round 14: the other forms the patterns refuse, which the first list left out. */
  'suspicions', 'suspiciously',
  'investigates', 'investigations', 'investigators',
  'freezes',
  'terrorists',
]

/**
 * The words of the refused phrases ("money laundering", "financial intelligence", "compliance concern"; adversarial
 * review of round 14), read like MISSPELT_WORDS: a word one edit from one of these is read as it. None is refused
 * alone, so this refuses nothing unless the rest of the phrase is there too ("Demo Honey Trading" reads "Demo money
 * Trading" and passes, "monye laundering" is refused).
 */
export const MISSPELT_PHRASE_WORDS: readonly string[] = ['money', 'laundering', 'financial', 'intelligence', 'compliance', 'concern']

/** Ordinary words one edit away from a word of MISSPELT_WORDS, read as written (round 14; question 238). */
export const ORDINARY_NEIGHBOURS: ReadonlySet<string> = new Set([
  /* report, reports, reported, reporting */
  'repot', 'resort', 'resorts', 'resorted', 'resorting', 'deport', 'deports', 'deported', 'deporting', 'repost', 'reposts', 'reposted', 'reposting', 'retort', 'retorts', 'retorted', 'retorting', 'repots', 'reporter',
  /* filed, filing */
  'filey', 'files', 'filled', 'field', 'failed', 'fined', 'fixed', 'fired', 'filer', 'filet', 'filmed', 'foiled', 'flied', 'tiled', 'piled', 'oiled', 'riled', 'wiled', 'filling', 'failing', 'ailing', 'fling', 'tiling', 'piling', 'oiling', 'riling', 'fixing', 'firing', 'fining', 'filming', 'foiling', 'wiling',
  /* freeze, freezing, frozen */
  'freese', 'breeze', 'breezes', 'frieze', 'friezes', 'breezing',
  /* matched, flagged */
  'watched', 'patched', 'latched', 'batched', 'hatched', 'marched', 'flogged', 'blagged', 'slagged', 'fragged',
  /* police */
  'policy', 'polite',
])

/** True when two words are at most one edit apart (optimal string alignment): one letter in, out or changed, or two side by side swapped. */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1) return false
  if (a.length === b.length) {
    const diff: number[] = []
    for (let at = 0; at < a.length; at += 1) if (a[at] !== b[at]) diff.push(at)
    if (diff.length === 1) return true
    return diff.length === 2 && diff[1] === diff[0]! + 1 && a[diff[0]!] === b[diff[1]!] && a[diff[1]!] === b[diff[0]!]
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  let at = 0
  while (at < short.length && short[at] === long[at]) at += 1
  return short.slice(at) === long.slice(at + 1)
}

/** The refused word a written word is a misspelling of, or null (see MISSPELT_WORDS). */
export function misspeltWordOf(word: string): string | null {
  const lower = word.toLowerCase()
  if (lower.length < 5 || ORDINARY_NEIGHBOURS.has(lower) || MISSPELT_WORDS.includes(lower) || MISSPELT_PHRASE_WORDS.includes(lower)) return null
  return MISSPELT_WORDS.find((refused) => withinOneEdit(lower, refused)) ?? MISSPELT_PHRASE_WORDS.find((word) => withinOneEdit(lower, word)) ?? null
}

/** The text with each misspelt refused word written as the refused word; null when there is none. */
export function misspeltReading(text: string): string | null {
  let changed = false
  const out = text.replace(/\p{L}+/gu, (word) => {
    const refused = misspeltWordOf(word)
    if (refused === null) return word
    changed = true
    return refused
  })
  return changed ? out : null
}

/**
 * Every reading the word check reads, besides the text as written: normaliseForWordCheck, otherReadingsForWordCheck,
 * the substitutes, the Hangul fillers as spaces (round 14), and each of these again with split pieces joined (round
 * 14). Misspellings are read in every reading but the one, l and I readings: those already change a letter, and a
 * second change would make ordinary words refused ("Fled" read "Fied" is one edit from "filed").
 */
export function wordCheckReadings(text: string): string[] {
  const others = new Set(otherReadingsForWordCheck(text))
  const base = [normaliseForWordCheck(text), ...others, ...substitutedReadings(text), fillersAsSpacesReading(text)]
  const readings = new Set<string>()
  for (const reading of base) {
    readings.add(reading)
    const joined = joinedPiecesReading(reading)
    if (joined !== null) readings.add(joined)
  }
  for (const reading of base) {
    if (others.has(reading) && reading !== base[0]) continue
    const joined = joinedPiecesReading(reading)
    for (const each of joined === null ? [reading] : [reading, joined]) {
      const misspelt = misspeltReading(each)
      if (misspelt !== null) readings.add(misspelt)
    }
  }
  return [...readings]
}
