# Exploration A: the tab

## The idea

The product's one signature element, a file card with an index tab rising from its top edge, is reduced until it becomes the lowercase i of identlayer: the tab is the dot and the card is the stem. In the lockup the mark is the first letter of the name, so the logo is one word with a file standing at its leading edge.

## Files

| File | Use |
|---|---|
| `mark.svg` | The card-i in cobalt #2E48D6, 64 x 64 box |
| `mark-mono.svg` | The same in ink #15203A. Recolour to white for reversed use |
| `favicon.svg` | Cobalt tile with the card-i reversed out, every edge on a whole pixel at 16px |
| `lockup.svg` | Primary lockup: the mark is the i, followed by "dentlayer" in ink |
| `lockup-mono.svg` | Primary lockup in one colour |
| `lockup-tile.svg` | Secondary lockup: tile plus the full word, for app-like contexts |
| `mark-tile.svg` | App icon tile at large sizes |
| `sheet.png` | Final candidate and five rejected sketches under the same tests |
| `src/build.cjs` | Regenerates everything from hand-set coordinates (`node src/build.cjs`) |

No SVG depends on an installed font. The wordmark is Readex Pro at weight 600, extracted to outlines once (`src/extract-glyphs.cjs`, stored in `src/readex-glyphs.json`), tracked at -6 units per 1000, with the font's own kerning pairs (l-a, a-y, y-e).

## Construction grid

The mark sits on a 64 x 64 grid, where 4 units are one pixel at 16px and 2 units are one pixel at 32px.

| Part | x | y | Size | Radius |
|---|---|---|---|---|
| Tab (the dot) | 22 to 34 | 6 to 16 | 12 x 10 | 4 on the two top corners, flat base |
| Gap | | 16 to 22 | 6 | |
| Card (the stem) | 22 to 42 | 22 to 58 | 20 x 36 | 6 on the two bottom corners, flat top |

- The tab is flush with the card's leading edge and is 3/5 of its width. That offset is what separates it from an ordinary i with a centred dot.
- The tab's base and the card's top are both flat and face each other across the gap, so the two parts read as one piece that has been cut.
- The gap of 6 echoes the product rule that the index tab sits 6px above its card. The radius ratio of 4 to 6 keeps the tab tighter than the card, as in the product (10px tab, 20px card).
- The whole mark is 20 x 52, centred in the box at (32, 32).
- For right-to-left layouts the mark mirrors, so the tab stays on the leading edge.

Lockup: the card's height (36 units) equals the x-height of the wordmark (529 font units), so one grid unit is 14.69 font units. The card stands on the baseline. The tab's top lands at 764 font units, just above the ascenders of d and l (740). The space between the card and the bowl of the d is 108 font units, ink to ink.

Favicon (64 grid, full-bleed tile, radius 14): tab x 20 to 36, y 8 to 20, radius 6. Card x 20 to 44, y 28 to 56, radius 6. At 16px that is a 4 x 3 tab, a 2px gap and a 6 x 7 card. The tile is used for the favicon because a bare cobalt mark has poor contrast on dark browser tab bars.

The bare mark has a separate 16px drawing (in `build.cjs`, `M16`) with the same pixel logic. It is used on the sheet for the 16px render only.

## Clear space and minimum size

- Clear space on every side is one card width: 20 grid units for the mark, and the width of the cobalt i for the lockup.
- Minimum size: lockup 16px cap height. Bare mark 16px tall. Below that use the favicon tile.
- Colours: cobalt mark with ink word on white or mist. All white on cobalt. All ink for one colour. Nothing else.

## What was tried and rejected

1. Slot-i: tab as the dot, stem cut out of a square card. Reads as a jerrycan or a thumbs-up.
2. Tab badge: one large tab with an i cut out. Reads as an arch or a capital A.
3. il: the initials of ident and layer as tab-topped stems. Clean, but reads as a bar chart.
4. Notch-i: the dot as a tab-shaped notch in a square card. Reads as a floppy disk.
5. id: the d drawn as a card with its tab as ascender. Legible, but a heavy lowercase id is a crowded space.

Also dropped before the sheet: an i beside a D-shaped card (too close to the iDEAL payment mark), a tab floating over a wide card (briefcase), and a tab over a bar (rubber stamp).

## Honest weaknesses

- It is a very quiet mark. On its own, away from the word, it can read as a plain bold i, a USB stick or a marker pen. The idea only lands fully in the lockup.
- The tile version (white i on a cobalt rounded square) sits near the generic "information" icon. The offset tab helps, but at 16px the offset is one pixel column.
- The bare mark is thin (20 of 64 units wide), so it has little presence as an app icon. That is why the tile exists, which means the system has two forms to manage.
- In the primary lockup the i is about twice the stem weight of the other letters and has rounded bottom corners where the other letters are square. This is deliberate, but some will read it as an inconsistency. In one colour the effect is weaker and the i just looks heavy.
- The off-centre dot can look like an error to someone who has not seen the product's index tabs.
- The wordmark is stock Readex Pro 600 with light tracking. Apart from the first letter, no letterform is custom.
- No trademark or similarity search was done beyond my own knowledge. Marks built on a lowercase i are common, so this needs a proper check before use.
- The 24px render falls between pixel grids and is slightly soft. Only 16px and 32px are pixel-exact.
- Arabic lockup is not drawn. The mark mirrors cleanly, but pairing it with an Arabic wordmark is untested.
