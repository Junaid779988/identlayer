# Direction B: layer

## The idea

An **i** (the person, the identity) stands behind a file. Where it rises above the file's top edge it shows as a solid dot, like an index tab; where the file covers it, it shows as a slot of light cut through the sheet.

So the two planes are told apart by a flip of figure and ground, not by drawing two stacked cards.

## Files

| File | Use |
|---|---|
| `mark.svg` | The mark, cobalt #2E48D6, 64 x 64 viewBox |
| `mark-mono.svg` | Same path in ink #15203A. Any single colour works |
| `favicon.svg` | Redrawn on a 16 x 16 grid for 16 px. Switches to cobalt-100 #DDE5FF in dark colour schemes |
| `lockup.svg` | Mark plus wordmark, all paths, no font needed |
| `sheet.png` | Every size and colourway, pixel-true enlargements, and the rejected variants |
| `variants/` | The four rejected sketches |

## Construction grid

The mark sits on a 64 x 64 grid with a 4 unit module, so one module is one pixel at 16 px.

| Part | x | y | Size | Corner radius |
|---|---|---|---|---|
| Dot | 16 to 28 | 0 to 12 | 12 x 12 | 4 |
| Gap between dot and sheet | | 12 to 16 | 4 | |
| Sheet | 8 to 56 | 16 to 64 | 48 x 48 | 12, top left 6 |
| Slot (the stem) | 16 to 28 | 16 to 48 | 12 x 32 | 2 at all four corners |

- Across the sheet: wall 8, slot 12, body 28. Down the sheet: slot 32, floor 16.
- The dot and the slot share the same width and the same left and right edges.
- The top left corner is 6 because the wall is only 8 wide: 6 plus the slot's 2 fills it exactly, so the wall top is one continuous curve.
- The mark is 48 wide and 64 tall, centred in the square viewBox with 8 units free on each side.

`favicon.svg` is the same drawing divided by 4, with two changes for 16 px: the dot radius drops from 1 to 0.75 so the 3 px dot stays dense, and the slot radius is 0.5.

## Lockup

- The sheet's height is the wordmark's cap height. Its bottom edge sits on the baseline, and the dot rises above the cap line.
- In `lockup.svg`: baseline y = 64, cap line y = 16, sheet x = 0 to 48.
- Distance from the sheet's right edge to the stem of the wordmark's i: 20 units (5 modules).
- Wordmark: Readex Pro at weight 520, default spacing and kerning, converted to outlines. One change: the dot of the i is redrawn as a rounded square (1.22 x stem width, radius one third) so it echoes the mark.
- Mark in cobalt, wordmark in ink. On cobalt, both go white.

## Clear space

Keep one slot length clear on every side: 32 grid units, which is half the mark's height, or two thirds of the cap height in the lockup. Nothing else enters that area.

Smallest sizes: mark 16 px high (use `favicon.svg` at 16 px), lockup 16 px cap height.

## What was tried

1. `v1-step`: two offset sheets joined, the i on their seam with the slot open at the lower step. Reads as a lumpy h.
2. `v2-doors`: two offset sheets side by side, the gap between them widened into an i. Too many notches; closes up at 16 px.
3. `v3-stack`: three sheets seen from the front, the i cut through the front two. Has charm large, falls apart at 16 px.
4. `v4-overlap`: two offset sheets with the i in their overlap. Sturdy, but the silhouette is a blob and it reads as an "info" badge.
5. `v5-behind`: chosen. Refined over several rounds for wall width, slot depth, sheet proportion and radii.

## Honest weaknesses

- **It is the least literal answer to "offset planes".** There is one visible sheet; the second plane is implied by the flip from solid dot to cut stem. Someone expecting to see two sheets will not see them.
- **Other readings.** Some people will see a lowercase b with a dot, "iD", a ballot dropping into a box, or a mug. The first two are harmless; the ballot box is the one to test on people.
- **Close to the tab idea.** The dot doubles as the product's index tab. If another direction is built on the tab, the two will overlap.
- **Not symmetrical.** The dot makes the mark tall and left-weighted, so in a square app icon or avatar it needs optical centring by hand rather than centring by bounding box.
- **The dot and stem are equal by measurement, not by eye.** White on cobalt looks slightly wider than cobalt on white, so the stem can look a touch heavier than the dot at large sizes. I kept the exact grid; a 0.5 unit correction is an option.
- **Top left radius is 6 against 12 elsewhere.** Forced by the 8 unit wall. It reads as a page edge, but it is an inconsistency.
- **Small sizes.** At 16 px the gap between dot and sheet is a single pixel, and at sizes that are not multiples of 16 (24 px, for example) edges land between pixels and soften.
- **Wordmark is borrowed.** It is Readex Pro with one changed dot, not a drawn wordmark. Spacing is the font's own; I did not find a pair that needed correcting, but nobody has checked it in print.
- **Outlines came by an indirect route.** No font tooling was installed, so the glyph outlines were taken from a PDF that Chromium printed with the variable font at weight 520. Curves are cubic conversions of the originals, rounded to 0.001 unit. Check the Readex Pro licence (SIL Open Font License) permits this use before release; I believe it does but did not read the licence file.
- **No Arabic lockup.** The product is bilingual; this covers Latin only.
- **Originality was checked from memory only.** I know of no well-known mark with this construction, but no trademark or image search was run.
