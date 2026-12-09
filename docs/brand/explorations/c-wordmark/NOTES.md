# C. Wordmark direction

## The idea

The word identlayer is set in Readex Pro and changed in exactly one place: the dot of the i is an index tab, the product's one signature element, sitting flush with the left edge of the stem and rising to the ascender line. The monogram is that same i, tab and stem, placed in a cobalt tile for square contexts such as the favicon and app icon.

## Files

| File | What it is |
|---|---|
| `wordmark.svg` | The primary signature: the word alone, ink with a cobalt tab. |
| `lockup.svg` | Tile mark plus wordmark, horizontal. |
| `mark.svg` | Tile mark, white glyph on cobalt #2E48D6. Use at 32px and above. |
| `favicon.svg` | Tile mark redrawn so every edge lands on a whole pixel at 16px. |
| `mark-mono.svg` | Tile mark as one ink path, glyph knocked out. Works in any single colour. |
| `sheet.png` | Review sheet: all sizes, mist, reversed, ink, lockups, pixel zooms, and the round 1 candidates. |
| `src/` | `extract.mjs` (Readex Pro outlines via fontkit), `lib.mjs`, `variants.mjs` (round 1), `build.mjs` (writes every file above). Run `node src/build.mjs`. |

All SVGs are flat paths with baked coordinates. No fonts, transforms, gradients or shadows.

## Construction grid

Wordmark (font units, 1000 per em, ascender line at y = 0, baseline at y = 740):

- Letterforms are Readex Pro weight 500, unmodified outlines and the font's own spacing. The i keeps only its stem.
- The module is the stem width of i and l: s = 122.
- Tab: width 2s (244), height 1s (122), top corners radius 50, base square. Its left edge is the stem's left edge (x = 0). Its top is the ascender line shared by d and l (y = 0).
- The gap between tab and stem falls out of those two alignments: 91, about 0.75s.

Mark (64 x 64 grid, every edge on an even unit, so it is pixel-true at 32, 64, 128 and 512):

- Tile: 64 square, corner radius 14.
- Stem: x 22 to 32, y 28 to 52 (10 x 24).
- Tab: x 22 to 42, y 12 to 22 (20 x 10, so 2:1 like the wordmark), top corners radius 5.
- Gap 6. The glyph's bounding box (20 x 40) is centred in the tile.

Favicon (same grid, every edge on a multiple of 4, which is one pixel at 16px):

- Stem: x 20 to 32, y 28 to 52 (3 x 6 pixels). Tab: x 20 to 44, y 12 to 24 (6 x 3 pixels). Gap 4 (1 pixel).

Lockup:

- Tile side equals the ascender height (740), sitting on the baseline, so the tile top, the wordmark's tab top and the tops of d and l share one line, and the tile bottom is the baseline.
- Gap between tile and wordmark: 250, about 2s.

## Clear space

Keep one x-height (525 font units, the height of the letter e) clear on every side of the wordmark or lockup. For the tile mark alone, keep a quarter of the tile's side clear. Smallest sizes: wordmark 14px cap height, tile mark 16px (use `favicon.svg` below 32px).

## Colour

- Colour: ink #15203A letters, cobalt #2E48D6 tab and tile, white glyph.
- Reversed on cobalt: everything white; the tile turns white with a cobalt glyph.
- Single colour: everything ink (or everything white). The tab does not depend on colour to read.

## Round 1 candidates

Five interventions were drawn and rendered (bottom of the sheet): A wide tab for the dot, D stem-width tab for the dot, B baseline step, C the t's bar running into the l, G a tab on the l. B makes the word look broken in two and its monogram reads as a pause symbol. C reads as a capital H. G reads as a Cyrillic or Greek letter and hurts legibility. D is tidy but too quiet to own. A was developed.

## Honest weaknesses

1. In the lockup the i appears twice in a row, once in the tile and once in the word. It reads as a stutter. The wordmark alone is the stronger signature; the tile is best kept for square slots (favicon, app icon, avatar) and not placed beside the word unless a layout needs it.
2. At small sizes the wide tab can be read as a macron over the i ("īdentlayer"). Being flush left and as thick as the stem helps, but it does not fully remove that reading at 14 to 20px.
3. A white i in a rounded blue square sits close to the generic information symbol. The flat-based, offset tab separates it on inspection, but at 16px a hurried eye may still see "info". The idea is simple enough that similar marks may exist; no trademark search has been done.
4. The monogram is plain: two rectangles. It is exact and durable, but it is not a mark people will remark on by itself. The wordmark carries the charm.
5. The 24px favicon render is slightly soft, because the 16px grid does not divide evenly at 24. A dedicated 24px drawing would fix it.
6. The wordmark leans entirely on Readex Pro's own letterforms and spacing. Nothing was redrawn besides the tab, so the word is only as distinctive as the typeface.
7. The tab's meaning depends on knowing the product. Seen cold, it is a shape over an i, not obviously a file tab.
8. No Arabic counterpart has been drawn. The brief gives both scripts equal standing, and an Arabic wordmark has no i to carry the tab.
