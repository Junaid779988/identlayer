# identlayer: the cut

## The idea

A medieval chirograph was one agreement written twice on one sheet, then cut apart through a word between the copies; each party kept a half, and a copy was proved genuine when the two halves met along the cut. The identlayer i is that sheet: one bar cut by one blade, the dot is the half that goes with the person, the stem is the half the record keeps, and the same blade cuts every letter in the word that rises above the x-height.

Why it is right for this company: it is about matching a person to a record and keeping the proof, which is the product, and it says so with a letter of the name instead of a symbol borrowed from security (no shield, lock, check mark, fingerprint).

Historical source checked: the chirograph and indenture entries on Wikipedia and Medieval Writing (the cut ran through the word chirographum, first straight and later toothed, hence "indenture"). The sheet only states what those say. If the story is used on the site, keep it to that.

## Files

| File | What |
|---|---|
| `mark.svg`, `mark-cobalt.svg`, `mark-white.svg` | Master mark, one path, two pieces. Ink is the one colour version. |
| `mark-16.svg`, `favicon-16.png`, `favicon.svg` | 16 px drawing. `favicon.svg` turns white in a dark colour scheme. |
| `mark-32.svg`, `favicon-32.png` | 32 px drawing |
| `app-icon.svg`, `app-icon-180.png`, `app-icon-512.png` | Ink square, white mark, full bleed. `app-icon-cobalt.svg` is the rejected cobalt version, kept for comparison. |
| `wordmark.svg`, `wordmark-white.svg`, `wordmark-cobalt.svg` | The wordmark, outlines, no font needed |
| `lockup.svg`, `lockup-white.svg` | The lockup (the wordmark itself, see below) |
| `lockup-tile.svg` | Compact lockup, app icon plus word, for app stores and profile pages only |
| `sheet.html`, `sheet.png` | The sheet, 1600 px wide at 2x |
| `src/` | `glyphs.js` draws every letter, `make.js` sets the word, `params.json` holds every number, `build.js` writes all files above, `sheet.js` writes the sheet. Run with `paper` and `playwright` on `NODE_PATH`; neither is installed in the repo. |

## Construction

### Mark

- 32 x 32 grid. At 32 px one unit is one pixel.
- One bar, 12 wide (x 10 to 22), base on y 31.
- The blade rises 1 in 4 from left to right (14.04 degrees). Every slanted edge in the identity uses this angle.
- Top cut (10,4) to (22,1). Dot base (10,11) to (22,8), so the dot is 7 units tall at every point.
- Gap 3 units measured upright. Stem top (10,14) to (22,11).
- No rounded corners. An edge is either cut by the blade or the sheet's own straight edge.
- Path: `M10 4L22 1V8L10 11Z M10 14L22 11V31H10Z`

### 16 px drawing

Bar 6 px (x 5 to 11), dot 4 px, gap 2 px, stem 6 to 7 px. The blade becomes one 1 px step at the centre, so no edge renders grey. Checked at 1x on white and on a dark tab bar: the antialiased slant read as a blur, the step reads as a cut.

### 32 px drawing

The master, with each slanted edge redrawn as three 4 px treads of 1 px rise. Use the 16 px drawing under 24 px, the 32 px drawing from 24 to 39 px, the master above.

### Wordmark

Drawn from scratch in `src/glyphs.js` from rectangles, rings and half-planes (paper.js boolean operations, real curves). Not a modified typeface. Units where the x-height is 520:

- Ascender 740 (d, l), t 650, i 716, descender 210.
- Vertical stems 92, horizontal strokes of bowls 80. Bowls are a squared ellipse (curve handles at 0.60 of the radius, an ellipse is 0.552), which keeps the round letters firm beside the straight ones.
- Single storey a, built from the same bowl as d, so the two read as a pair.
- The tops of i, d, t and l are cut by the mark's blade (14.04 degrees). Nothing at the x-height is cut. That rule is the whole personality of the word; everything else is kept plain on purpose.
- The i is the mark redrawn at text weight: same blade, same idea, thinner bar.
- e: aperture cut radially at 28 degrees. A cut along the blade was drawn and rejected: it left a sharp spike.
- Spacing by eye at 128 px and checked at 16 px. Pairs adjusted: nt -12, tl +6, ay -34, ye -34, la -4.

### Lockup

The lockup is the wordmark. The mark is its first letter; a symbol beside the word would read "i identlayer". Clear space: one x-height on every side. The compact lockup (tile plus word) exists only for places that show an avatar beside a name.

## What it is not

- Not a stencil or a "glitch": there is one cut, it is straight, and the halves are not displaced.
- Not an exclamation mark upside down, though the silhouette is related (see risks).
- Not a document, card, tab, folder, shield or person icon.
- No gradient, no second colour, no rounded "friendly" corners.

## Risks

- An i in a square is the information sign family. The blade is what separates it. Mitigations taken: ink square, not blue; no circle; parallelogram dot. It is still the biggest risk, and it is why the cobalt app icon was rejected.
- The bare mark is a narrow shape. It holds in a favicon and on the app icon, but on its own on a page it is a thin vertical and needs the word or the square.
- Upside down it is close to the Spanish inverted exclamation mark. Unlikely to matter in use.
- The cut tops on d, l, t are a known humanist type detail; the wordmark's ownership rests on the cut i plus the rule, not on any single letter.
- The geometric skeleton (single storey a, straight y, squared bowls) sits in the Futura and Avenir family. It is calm, but it is not exotic; at 16 px it reads like a good geometric sans, which is what it is meant to do.
- The chirograph story needs one sentence of explanation. Without it the mark is "a sharp i". That is acceptable for a mark, but the story should live on the about page, not be forced into the logo.
- Resemblance search: one web search for lowercase i marks with a slanted or parallelogram dot (no match found; the nearest is a square dot, as in Intel's former wordmark), plus checking from memory against well-known i and l marks in finance, identity and software (Indeed, Intercom, IMDb, Instagram, Imgur, Linear, Stripe, Revolut, Wise, Onfido, Veriff, Jumio, Sumsub). I found nothing with a dot and stem cut by one parallel slant. No trademark register or reverse image search was run. Counsel must search before registration.

## What I would refine

- Ink traps or tapered joins where bowls meet stems in d and a. A first attempt with notches looked like defects and was removed; it needs proper tapering of the bowl stroke.
- The shoulder of n and r: the flat stem top meets the arch with a small corner. Acceptable at logo sizes, visible at 200 px and above.
- A second weight of the wordmark for use under 16 px ascender, with larger gaps in the i.
- Test the 16 px drawing on Windows and on non-retina screens, and test the story and the "information sign" reading on five people who have not seen it.
- Motion for the site: the blade passing once and the dot parting by the gap, 300 ms, never repeated.
