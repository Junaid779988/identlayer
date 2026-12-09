# identlayer logo

The final sheet is `logo-sheet.png`. The decision and the rejected directions are in `DECISION.md` and `explorations/`.

## The idea

Every record in identlayer is a file with an index tab. The logo is one of those files with a person standing behind it.

- The sheet is the file.
- The tab above its top edge is the index tab. It is also the dot of a lowercase i.
- The slot cut through the sheet is the stem of that i. The i is the identity the file is about.

So the mark says "identity" and "layer" with one shape: something stands behind the sheet, and you can see it.

## Files

| File | Use |
|---|---|
| `apps/compliance/public/brand/logo-lockup.svg` | Main logo: cobalt mark, ink wordmark |
| `apps/compliance/public/brand/logo-lockup-white.svg` | All white, for cobalt or ink surfaces |
| `apps/compliance/public/brand/logo-mark.svg` | Mark alone, cobalt |
| `apps/compliance/public/brand/logo-mark-ink.svg` | Mark alone, ink (one colour print) |
| `apps/compliance/public/brand/logo-mark-white.svg` | Mark alone, white |
| `apps/compliance/public/brand/favicon.svg` | The 16 px drawing. Turns pale cobalt in a dark colour scheme |
| `apps/compliance/src/app/icon.svg` | The same favicon, served by Next.js |
| `apps/compliance/src/app/apple-icon.png` | 180 x 180, mark on white |
| `packages/ui/src/Logo.tsx` | React component. Paths come from `logo-paths.ts` |

In code, use the component:

```tsx
<Logo />                                  // lockup, brand colours, 32 px high
<Logo variant="mark" size={24} />
<Logo tone="white" size={40} />
<Logo title="" />                         // decorative, hidden from screen readers
```

Every file is built by `node docs/brand/src/build.mjs` from the numbers in `src/geometry.mjs` and `src/build.mjs`. Change the numbers there, never the output files. No file depends on a font.

## Construction

The mark sits on a 64 x 64 grid with a 4 unit module. One module is one pixel at 16 px.

| Part | x | y | Size | Corner radius |
|---|---|---|---|---|
| Tab (the dot) | 16 to 28 | 0 to 12 | 12 x 12 | 4 top, 1 base |
| Gap | | 12 to 16 | 4 | |
| Sheet | 8 to 56 | 16 to 64 | 48 x 48 | 12 |
| Wall (left of the slot) | 8 to 16 | 16 to 64 | 8 wide | top is a half-round, radius 4 |
| Slot (the stem) | 16 to 28 | 16 to 48 | 12 x 32 | 1 at the floor, 2 at the right of the mouth |
| Floor (under the slot) | | 48 to 64 | 16 | |

- The tab and the slot share the same left and right edges.
- Four radii only: 12 for the sheet, 4 for the tab top and wall top, 2 for the slot mouth, 1 for cut edges.
- The mark is 48 wide and 64 tall. In the square file it has 8 units free on each side.

### The 16 px drawing

Under 24 px the mark uses a second drawing on a 16 x 16 grid, so every straight edge lands on a whole pixel: tab 3 x 3, gap 1, sheet 12 x 12, wall 2, slot 3 x 8, floor 4. Radii are tightened (sheet 3, tab 0.75, wall top 1.5) so small parts stay dense. `Logo` switches to it by itself when `size` is under 24.

### The lockup

The lockup box is 401 x 80 units.

- The sheet's base is the baseline (y 64). The sheet's top is the cap line (y 16). The tab rises above it.
- The wordmark is Readex Pro at weight 540, converted to outlines. One unit is 14.58 font units, so the x-height is 36 units.
- The dot of the i is redrawn as a tab: 1.25 stems wide, 1 stem tall, rounded top, flat base, with its top on the ascender line, level with the d.
- Spacing was set by eye: tracking -3 per 1000, i to d closed by 6, t to l opened by 6. The font's own kerning is kept.
- From the sheet's right edge to the stem of the i: 22 units.

### Apple icon

180 x 180, white. The mark is 104 px tall, centred left to right and lifted 2 px, because the small tab makes the top of the box look light.

## Clear space

Keep half the sheet's height clear on every side: 24 units, measured from the edge of the box. Nothing else enters that space: no text, no line, no edge of a card or image.

## Minimum sizes

| Form | Smallest size |
|---|---|
| Lockup | 24 px box height on screen (the mark is then 19 px tall). 8 mm in print |
| Mark | 16 px on screen, using the 16 px drawing. 5 mm in print |

Below these, write the name in text and leave the logo out.

## Colour

| Surface | Mark | Wordmark |
|---|---|---|
| White or mist | Cobalt `#2E48D6` | Ink `#15203A` |
| Cobalt `#2E48D6` or ink `#15203A` | White | White |
| One colour print | Ink | Ink |

- These are the only combinations.
- The mark is never drawn in a sector colour (lagoon, saffron, iris, rose) or a status colour. Those colours mean something in the product.
- On the buyer link, the brokerage's own colour never recolours the identlayer logo.
- On a photograph or a busy surface, put the logo on a white card first.

## Right to left

The logo is never mirrored. In Arabic layouts it moves to the starting edge of the page, but the mark stays to the left of the word and the tab stays over the left wall. `Logo` sets `dir="ltr"` for this. An Arabic wordmark has not been drawn yet.

## Name

Always lowercase, one word: identlayer. This holds at the start of a sentence and in headings.

## Misuse

Do not:

- stretch, squash, slant or rotate the logo;
- change the gap between the mark and the word, or stack them;
- redraw the tab as a circle, centre it over the sheet, or move it to the right;
- fill the slot, or give the slot a different colour from the surface behind the logo;
- add a gradient, a shadow, an outline or a glow;
- put the mark inside a tile, a circle or a shield;
- set the word in another typeface or weight, or type it with a capital letter;
- use the cobalt mark on ink or on a dark photograph (use the white one);
- use the main drawing under 24 px, or the 16 px drawing at large sizes;
- mirror it for Arabic;
- use the mark as a bullet, a status icon or a loading spinner in the product.

## Open points

- No trademark or image search has been run. See `DECISION.md`.
- The Arabic wordmark is not drawn.
- Print minimums are estimates and have not been proofed.
