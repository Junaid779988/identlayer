# Wordmark-first

## The idea

The logo is the name, drawn letter by letter as a calm grotesque, with one join: the crossbar of the t runs on into the l, at the exact point where "ident" meets "layer". It is the only place in the word where two letters touch, and it says what the product does: it binds an identity to the record that proves it.

## Files

| File | What it is |
|---|---|
| `wordmark.svg`, `wordmark-white.svg`, `wordmark-cobalt.svg` | The logo. One path each. Box 4234 x 944 units, ascender to descender |
| `mark.svg`, `mark-white.svg`, `mark-cobalt.svg` | The small mark, "id", on a 1440 artboard |
| `mark-tile.svg` | The mark white on a cobalt rounded square |
| `mark-16.svg/.png`, `mark-32.svg/.png` (and `-white`) | Separate drawings for 16 and 32 pixels |
| `favicon.svg` | The 16 drawing; turns white in a dark colour scheme |
| `app-icon-180.svg/.png`, `app-icon-512.svg/.png` | App icons, full bleed (the phone applies its own corner mask) |
| `lockup.svg`, `lockup-white.svg` | Tile plus word |
| `construction.svg`, `mark-construction.svg` | Construction drawings |
| `sheet.html`, `sheet.png` | The sheet, 2x |
| `src/` | `geom.py`, `glyphs.py`, `word.py`, `build.py` draw everything from numbers; `raster.mjs` makes the PNG icons; `sheet.mjs` renders the sheet |

Rebuild: `python src/build.py && node src/raster.mjs && node src/sheet.mjs`. The Python needs `skia-pathops` and `fonttools`, installed in a scratch virtualenv, never in the repo. No font is used: every letter is drawn from rectangles and ovals joined and cut with boolean operations.

## Construction

### The word

- 1000 units to the em, y up, baseline 0. The grid step is 8 units: every vertical metric and every stem is a whole number of steps.
- Ascender 736 (92 steps): the tops of d and l and the top of the dot of the i all sit on it.
- x-height 520 (65). Top of t 648 (81). Descender -208 (26). Overshoot of round forms 12.
- Stem 112 (14 steps). Horizontal strokes 96 (12 steps), so bowls and arches are a little thinner at top and bottom than at the sides, which keeps the joins open.
- Bowls are superellipse-like ovals (cubic handles at 0.62 of the radius, against 0.55 for a circle). Slightly square shoulders read as calm and precise at nav sizes; true circles looked geometric and soft (tried first, rejected: it read like a default geometric sans).
- Terminals are cut square to the stroke: the e, the a and the arm of the r are cut on a horizontal or vertical line, never on a slant. The y has a straight descender cut flat.
- The dot of the i is a square, exactly one stem wide, not a circle. A round dot was tried and dropped: it softened the word and is the most familiar look in geometric sans.
- Bowls meet stems with the outer curve stopping short of the stem (the d at 0.55 of a stem, the a likewise, the n arch 0.45 of a stem inside its left stem), so every crotch thins naturally without ink traps.
- The join: the crossbar of the t (top at the x-height, 96 thick) continues right and enters the stem of the l. Nothing else in the word changes. The t keeps its left arm and its foot, which is what stops "tl" reading as an H.
- Spacing (font units, left/right): i 38/38, d 24/38, e 24/21, n 38/35, t 11/24, l 38/38, a 16/37, y 6/5, r 38/3. Set by eye at 22 px and 200 px. No kerning pairs.

### The small mark

- "id": the first two letters taken from the word without change, i to d 64 units apart. 680 x 736 units.
- On a 1440 artboard the mark sits with its left edge at 376 and its baseline at 1088 (both whole steps), so at 180 px (scale 1/8) every straight edge lands on a whole pixel: stem 14 px, x-height 65 px. At 512 px it is drawn at 3/8: stem 42 px.
- 32 px drawing, by hand: ascender line y 4, x-height y 11, baseline y 28. Stems 4 px, dot 4 x 4, bowl walls 3 px.
- 16 px drawing, by hand: ascender line y 2, x-height y 6, baseline y 14. Stems 2 px, dot 2 x 2, the counter of the d 4 x 4. The bowl's rounding is one pixel removed from each outer corner, so the drawing has no grey pixels at all.
- On a 2x screen the browser uses the 32 drawing at 16 points; that is what the sheet shows in the tab.

### Lockup and colour

- The word is the logo and is used alone almost everywhere. The tile plus word exists only for places where the app icon also shows (sign-in screen, store listing). Tile side = the word's full box height (944); gap 272.
- Colours from `packages/ui/tokens.css`: ink #15203a for the word, cobalt-600 #2e48d6 for the app icon. One colour only, ever, per use. No two-tone word, no coloured dot.
- Clear space: the x-height (520 units) on every side.

## What it is not

- Not a symbol. There is no shield, lock, check mark, fingerprint, globe, hexagon, swoosh or gradient, and no invented monogram.
- Not a typeface with a trick. One change from a plain grotesque, and it sits at the seam of the name.
- Not the old index-tab dot. The square dot is an ordinary dot, one stem wide.
- Not a second colour on the i.

## Risks

- **The mark is the weakest part.** "id" in a cobalt square is clear and legible at 16 px, and it means what the product checks, but it is plain. It carries none of the join, so the favicon and app icon have no idea of their own; they are only good letters. Identity verification is full of "ID" marks (ID.me, iDenfy, IDnow, authID, a USPTO "iD" mark in the results), so "id" is a category convention, not an owned shape. I tried the alternatives: "i" alone (reads as the information symbol in a tile), "il" (too sparse, reads as a pause sign), "tl" (looks like a typo), and joining the dot of the i to the d (loud, reads as a bracket). "id" was the least bad. A stronger favicon idea is still owed.
- **The join can be missed.** At 13 px and below it disappears into the t. That is acceptable for a quiet detail, but it means the word alone at small sizes is just a well-made grotesque.
- **The join can be misread.** A few people may read "idenHayer" for a moment. The t keeps its left arm and foot to prevent this; it reads correctly in every size on the sheet, but nobody outside the build has tested it.
- **Closeness to neo-grotesques.** The letters sit in the family of Helvetica, Inter and Neue Haas Unica. They are drawn from scratch, not traced, but a type designer would see the lineage. That is intended (calm, familiar) and also the reason the word is not instantly ownable without the join.
- **How I searched for resemblance.** Two web searches: "wordmark tl ligature logo crossbar of t joined to l" and "lowercase id app icon logo identity verification company". The first turned up only generic TL monograms and USPTO TL filings, none with a t crossbar running into an l inside a word. The second turned up the crowded "ID" category above. I also checked from memory against wordmarks with tl in them (GitLab, Atlassian, Netlify) and recall none with this join, but I have not checked their current artwork. No image search and no trademark search by counsel was run; both are needed before registration.

## What I would refine

1. Find a favicon that carries the join instead of "id". Starting point: a single t whose crossbar runs to the edge of the tile, tested against legibility at 16 px.
2. A second pass on the a: the top terminal and the join of the bowl to the stem are correct but stiff at display sizes.
3. Optical tuning of the dot: at 200 px it looks very slightly light; try 116 x 116, centred on the stem.
4. Kerning pairs for "nt" and "ay", now set by sidebearings alone.
5. Test the "tl" reading on five people who have not seen it, at 16, 22 and 32 px.
6. Draw the remaining lowercase so the site could use the same letters for headings, or decide firmly that the letters live only in the logo.
