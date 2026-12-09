# Two cards

Symbol-first identity for identlayer. One of three independent explorations. Sheet: `sheet.png` (built from `sheet.html`).

## The idea

Two identical index cards, one turned end for end, laid edge to edge: one stands for the person, one for the record. The two edges between them read as an equals sign, which is the question identlayer puts to every buyer file before a named officer decides.

## Construction

The mark sits on a 64 unit grid with a 4 unit module. It is two copies of one shape; the second is the first rotated 180 degrees about the centre (32, 32).

| Part | Value |
|---|---|
| Card bar | 64 x 10, y 20 to 30 |
| Tab | 24 x 20 on the bar's end, a half-cut tab (24 of 64, three eighths) |
| Gap between the cards | 4, one module |
| Tab outer corner | radius 8, one third of the tab width |
| Other outer corners | radius 2 |
| Inner corners | square |

- Two paths, one per card, or one compound path. `mark.svg` holds one path.
- 32 px drawing (`mark-32.svg`): the main drawing halved. Every edge lands on a whole pixel (bar 5, gap 2, tab 12 x 10, tab corner 4, other corners square). Use from 24 to 47 px.
- 16 px drawing (`mark-16.svg`, `favicon.svg`): bars 2, gap 2, tabs 6 x 5, tab corner 1. The gap is opened from the 1 px a straight scale would give to 2 px, so the equals sign survives antialiasing and dark tab bars. Use under 24 px.
- Every number lives in `src/lib.mjs`. `node src/build.mjs` writes the SVGs and `sheet.html`; `node src/render.mjs` writes the PNGs (Playwright).

### Wordmark

Inter Display Medium (SIL Open Font License 1.1), converted to outlines and changed in four places. No font is needed to show the logo.

1. The i has a square dot, as wide as the stem, with its top on the ascender line level with d and l. The mark is built from rectangles; a round dot was the only circle in the logo.
2. The t loses its hooked foot and becomes a stem and a bar. Same reason, and "ntl" becomes three clean verticals.
3. The y's tail runs straight on to the descender and is cut level. No stroke in the word ends in a hook; every stroke ends in a straight cut, as in the mark.
4. Spacing set by eye, in font units of 2048: tracking -16; t to l opened by 36 (the t no longer has a foot to fill that space); a to y closed by 34; y to e closed by 26; n to t opened by 4.

Why Inter Display: large x-height and flat terminals that hold at 14 px in a nav bar; the Medium stem (7.2 units at x-height 36) matches the mark's bar in the lockup (7.5). Outlines were taken from `/usr/share/fonts/opentype/inter/InterDisplay-Medium.otf` by `src/extract_glyphs.py` (fontTools, installed in a scratch folder only) and are stored in `src/glyphs-Medium.json`.

### Lockup

- Units where the x-height is 36. The mark is 48 tall (4/3 of the x-height) and centred on the x-height, so the gap between the cards sits on the middle of the x-height, where an equals sign sits in a line of type.
- Mark to the stem of the i: 20.
- Clear space: the tab height of the mark (20 units at lockup scale) on every side.
- Box: `0 -50.8 363.4 65.05` in `lockup.svg`.

### Colour

Ink `#15203A` by default, for the lockup and the mark. Cobalt `#2E48D6` for the app icon tile and for the mark alone on white. White on ink or cobalt. The mark is never two colours. These are the existing tokens; no new colour is proposed.

### Files

| File | What |
|---|---|
| `mark.svg`, `mark-cobalt.svg`, `mark-white.svg` | Main drawing, 64 grid |
| `mark-32.svg`, `mark-16.svg` | Small drawings, pixel grid |
| `favicon.svg` | 16 px drawing; turns white in a dark colour scheme |
| `favicon-16.png`, `favicon-32.png` | Raster favicons |
| `wordmark.svg` | Word alone |
| `lockup.svg`, `lockup-white.svg` | Mark and word |
| `app-icon.svg`, `app-icon-180.png`, `app-icon-512.png` | Cobalt tile, white mark at half the tile width, full bleed (the OS applies the mask) |
| `app-icon-ink.svg`, `app-icon-ink-512.png` | Ink alternative |
| `sheet.html`, `sheet.png` | Everything at real size and in context, 2x |

## What it is not

- Not a letter. It is not an i, an l or an S, and it should never be explained as one.
- Not a folder icon. The tab is half the card, and the two cards face opposite ways, which is what keeps it away from the folder silhouette every file-themed mark falls into (sketches of single tabbed cards all read as folders and were dropped).
- Not a check mark, shield, lock, fingerprint or seal, and it says nothing about an outcome. An equals sign is a question here, not an answer.
- Not the old construction. No i, no slot, no sheet with something behind it.

## Risks

- **It can read as an S or a 5.** At 16 to 32 px, and in the app icon, the stepped silhouette is close to a pixel-font S. For a financial crime product an S near a dollar sign is the worst reading available. The square corners and the equals gap keep it from becoming a dollar sign, but people will see an S. This is the biggest weakness.
- **Other readings seen while drawing:** a swap or transfer icon, a plug, a Tetris S piece, the glyph "≒". In the cobalt tile, a broken cross (faintly pharmacy).
- **Small sizes in the lockup:** next to a 14 px word the mark becomes two short bars and two dots and loses the card idea; it is recognisable as a shape, not as cards.
- **The story needs telling once.** Nobody will see index cards unprompted. The silhouette has to carry recognition on its own; the meaning is a second read.
- **Resemblance to existing marks.** Searched how: from memory of fintech, regtech, identity and developer-tool marks (Ledger's corner brackets, HashiCorp's block H, Equals' stacked-coin equals sign, Carta, Plaid, Stripe, Linear, Vercel, Notion, Sumsub, Onfido, Jumio, Veriff, Persona, Shufti Pro, ComplyAdvantage), and four web text searches ("two interlocking L shapes equals sign logo", "two identical L-shaped blocks rotated 180 degrees", "KYC AML compliance software logo blocky S", "Sumsub logo shape"). Text search cannot find shapes; it found nothing matching. The Equals payments brand uses an equals sign as its symbol (two stacked coins); ours shares the concept "equals" but not the drawing. No image search and no trademark search were run. Both are required before any use: a reverse image search (Google Lens, TinEye) of `mark.svg`, and a trademark search in classes 9, 36 and 42 in the UAE, the EU, the UK and the US.
- **Inter** is the most used interface typeface of this decade. Four redrawn glyphs and outlines make the wordmark ours, but a type person will name the source.

## What I would refine

1. Test the S reading on five people who have not seen it. If more than one says "S" or "dollar", try the mirrored mark (tabs top right and bottom left), which reads as Z instead, and the version with tabs one third wide, which reads more as cards.
2. Draw the tab corner as a superellipse instead of a circular arc, so it meets the straight sides without the slight kink visible at 256 px and above.
3. Optical overshoot: the tab corners make the mark look slightly smaller than a square of the same height in the tile; scale the app icon mark to 52 percent and check on a real device.
4. Redraw the wordmark's e and a terminals as straight horizontal cuts to finish the "no hooks" rule, then decide whether the word still looks like Inter. If it does, draw the whole word from scratch on the mark's grid.
5. A one-colour engraving or signage test at 2 m wide: the 4 unit gap is 12 cm there, which should be fine, but check the inner square corners in metal.
