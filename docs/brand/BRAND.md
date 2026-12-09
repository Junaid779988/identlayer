# identlayer logo

Version 2, December 2026. The sheet is `logo-sheet.png` (built from `logo-sheet.html`). Why this logo, and what it replaced, is in `DECISION.md`.

## The idea

The i of identlayer is one bar cut by one blade. The dot is the part that goes with the person, the stem is the part the record keeps, and the same blade cuts the top of every tall letter in the word.

## Files

| File | Use |
|---|---|
| `apps/compliance/public/brand/logo-lockup.svg` | The logo: the wordmark, ink |
| `apps/compliance/public/brand/logo-lockup-white.svg` | The wordmark, white, for ink or cobalt surfaces |
| `apps/compliance/public/brand/logo-mark.svg` | The mark alone, ink |
| `apps/compliance/public/brand/logo-mark-ink.svg` | The same, kept under its v1 name |
| `apps/compliance/public/brand/logo-mark-white.svg` | The mark alone, white |
| `apps/compliance/public/brand/favicon.svg` | The 16 px drawing. Ink, white in a dark colour scheme |
| `apps/compliance/src/app/icon.svg` | The same favicon, served by Next.js |
| `apps/compliance/src/app/apple-icon.png` | 180 x 180 app icon: ink square, white mark, full bleed |
| `packages/ui/src/Logo.tsx` | React component. Paths come from `logo-paths.ts` |

In code, use the component (in the app, through `BrandMark`):

```tsx
<Logo />                                  // the wordmark, ink, 32 px box
<Logo variant="mark" size={24} />         // the mark alone
<Logo tone="white" size={40} />           // on ink or cobalt
<Logo title="" />                         // decorative, hidden from screen readers
```

Every file is built by `node docs/brand/src/build.mjs` from `docs/brand/src/identity.json`. Change the numbers there, never the output files. The wordmark is drawn by `src/glyphs.cjs` with paper.js, which is not a dependency of the repo: put `paper` on `NODE_PATH` to redraw it. Without it the build uses the outlines last drawn, stored in `src/wordmark.json`. No file depends on a font.

## Construction

### The mark

A 32 x 32 grid. At 32 px one unit is one pixel.

| Part | Geometry |
|---|---|
| Bar | 12 wide, x 10 to 22, base on y 31 |
| Blade | rises 1 in 4 from left to right (14.04 degrees). Every slanted edge in the logo uses this angle |
| Top cut | (10, 4) to (22, 1) |
| Dot | 8 tall at every point, base (10, 12) to (22, 9) |
| Gap | 3, measured upright |
| Stem | top (10, 15) to (22, 12), down to y 31 |
| Corners | none rounded |

Path: `M10 4L22 1V9L10 12Z M10 15L22 12V31H10Z`. In `Logo` the same drawing sits in a 64 box at twice the size.

### The 16 px drawing

Used under 24 px, and as the favicon. Every edge on a whole pixel: bar 6 (x 5 to 11), dot 4, gap 2, stem 7 to 8, rows 1 to 15. The blade becomes one step of one pixel at the centre, so no edge renders grey on a white or a dark tab bar. Path: `M5 2H8V1H11V5H8V6H5Z M5 8H8V7H11V15H5Z`. `Logo` switches to it by itself when `size` is under 24.

### The wordmark

Drawn letter by letter from rectangles, squared ellipses and one blade; not set in a typeface. Units where the x-height is 520:

- Ascender 740 (d, l), t 650, i 716, descender 210. Overshoot of round letters 10.
- Stems 92, bowl and arch strokes 80. Bowls are a squared ellipse (curve handles at 0.60 of the radius; a true ellipse is 0.552), which keeps round letters firm beside straight ones.
- Where a bowl or arch meets a stem (d, a, n, r), its outer curve stops 0.45 of a stem short of the stem's far face, so the join thins without a notch.
- The tops of i, d, t and l are cut on the mark's blade. Nothing at the x-height is cut.
- The i is the mark at text weight: the same bar, the same blade, a gap of 44.
- Single storey a, drawn from the same bowl as d. The e's aperture is cut on a radius at 28 degrees. The y is two straight arms; the right one runs to the descender and is cut level. The r's arm ends in an upright cut.
- Spacing set by eye at 128 px and checked at 16 px. Pairs: nt -12, tl +6, ay -34, ye -34, la -4.

### The lockup

The lockup is the wordmark. The mark is its first letter, so it never stands in front of the word ("i identlayer").

In `Logo` and the SVG files the lockup box is 356 x 80 units, from the left of the i to the right of the r and from the top of the l to the foot of the y. The baseline is at 62.5 and the x-height is 43.2.

### App icon

Ink square, white mark, full bleed; the platform applies its own corner mask. At 512 the mark is drawn at 10 px per grid unit (bar 120 px, 300 px tall), at 180 at 3.5 px per unit (bar 42 px, 105 px tall), so every upright edge lands on a whole pixel. It sits a few pixels below centre because the slanted top makes the upper part look heavier.

## Clear space

One x-height on every side of the wordmark's box. For the mark alone, half the bar's width (6 grid units) on every side. Nothing enters that space: no text, no line, no edge of a card or image.

## Minimum sizes

| Form | Smallest size |
|---|---|
| Wordmark | 16 px box height on screen (x-height about 9 px). 4 mm box height in print |
| Mark | 16 px on screen, using the 16 px drawing. 4 mm in print |

Below these, write the name in text and leave the logo out.

## Colour

The logo is always one colour.

| Surface | Logo |
|---|---|
| White, mist or paper | Ink `#15203A` |
| Ink `#15203A` or cobalt `#2E48D6` | White |
| One colour print | Black or ink |

- Cobalt belongs to the interface (links and actions), not to the logo. Never colour the i, or any letter, differently from the rest.
- Never in a sector colour (lagoon, saffron, iris, rose) or a status colour. Those colours mean something in the product.
- On the buyer link, the brokerage's own colour never recolours the identlayer logo.
- On a photograph or a busy surface, put the logo on a white card first.

## Name

Always lowercase, one word: identlayer. This holds at the start of a sentence and in headings.

## Misuse

Do not:

- stretch, squash, slant, rotate, mirror or flip the logo;
- change the angle of the blade, close the gap in the i, or round any corner;
- cut letters the blade does not cut (nothing at the x-height is cut);
- put a symbol in front of the wordmark, or the mark in front of the word;
- colour one letter differently, or use two colours;
- add a gradient, a shadow, an outline or a glow;
- put the mark in a tile other than the app icon, or in a circle or a shield;
- set the word in a typeface, or type it with a capital letter;
- use the ink logo on ink or on a dark photograph (use the white one);
- use the main drawing under 24 px, or the 16 px drawing at large sizes;
- use the mark as a bullet, a status icon or a loading spinner in the product.
