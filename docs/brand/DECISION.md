# Logo decision, version 2

Decided 9 December 2026.

Version 1 (an i whose dot was an index tab, standing in a slot cut into a rounded blue sheet) was retired at the owner's request on 9 December 2026. Its explorations and build scripts are kept in `explorations/` and `explorations/v1-src/`.

Three designers then worked independently. Their folders are in `v2/explorations/`:

- `the-cut`: a lowercase i cut from one bar by one straight blade, and a wordmark drawn from scratch.
- `two-cards`: two index cards, one turned end for end, with an equals sign between them; Inter Display Medium redrawn in four places.
- `wordmark-first`: a grotesque drawn from scratch, with the crossbar of the t running on into the l; "id" as the small mark.

All three were put through the same tests on one sheet, `v2/compare.png` (built by `v2/compare.mjs`): 16, 32, 64 and 256 px, true 1x pixels at 16 and 32, the site nav at 1440 and 390, the favicon among generic browser tabs (light and dark), a printed buyer file header and the app icon on a home screen.

## Decision

**A, "the cut", wins.** One graft from C. Refined and finished in `src/`.

## Scores

Out of 5. The creative director's judgement from the renders, not a survey.

| Test | A. the cut | B. two cards | C. wordmark first |
|---|---|---|---|
| Distinctive and ownable | 4 | 2 | 2 |
| Legible at 16 px | 4 | 3 | 5 |
| Fit with the business | 4 | 2 | 3 |
| Calm confidence | 4 | 3 | 4 |
| Craft of the drawing | 4 | 4 | 4 |
| Wordmark quality | 4 | 2 | 3 |
| Originality | 3 | 2 | 1 |
| Total of 35 | 27 | 18 | 22 |

## Reasons

### A. the cut

- One idea, said once: a person and a record are two parts of one thing, and the proof is that they meet along the same cut. It is said with a letter of the name, not with a security symbol.
- The mark is the first letter of the word, so the lockup is the word alone. There is no symbol sitting in front of the name, which is how Apple, Stripe and Linear read in a nav bar.
- The blade runs through the word: the tops of i, d, t and l are cut at the same angle as the mark. Nothing at the x-height is cut, so the word stays quiet.
- The 16 px drawing reads as an i in a tab bar, light and dark.
- Weak points: an i in a square belongs to the information sign family, and the bare mark is a narrow shape. Both are handled below.

### B. two cards

- Well drawn, but at 16 to 64 px and in the app icon the silhouette reads as an S, close to a dollar sign. For a financial crime product that is the worst reading available.
- The equals sign and the index cards need explaining; nobody sees them unprompted.
- The wordmark is Inter with four changes. It is the most used interface typeface of the decade and is recognisable as such.

### C. wordmark first

- The best letters of the three, and the most legible favicon.
- "id" in a square is the identity verification category's convention, not an owned shape.
- The t to l join reads as "idenHayer" for a moment at nav sizes, and disappears below 13 px.

## What was grafted

From C, one technique: where a bowl or an arch meets a stem, its outer curve stops short of the stem's far face (0.45 of a stem), so the stroke thins as it enters the stem. This is applied to d, a, n and r. The cut's own notes named heavy joins in d and a as the first thing to refine; C had already solved it cleanly. Nothing was taken from B.

## What changed in refinement

- **Mark, dot height 7 to 8 units.** At 7 the dot read as a lid on a block; at 8 it reads as a dot over a stem. Drawn and compared at 7, 8, 9 and 10; 9 and 10 turn it into two stacked blocks.
- **16 px drawing moved up one pixel and lengthened by one.** It now runs from row 1 to row 15 with one pixel clear above and below, instead of 2 to 15. Bar 6 px, dot 4, gap 2, stem 7 to 8; the blade is one step of one pixel at the centre, so no edge is grey.
- **32 px stepped drawing dropped.** Its three treads read as a staircase. At 32 px the master already puts every upright edge on a whole pixel; only the two slanted edges are smoothed, and they look cut, not blurred.
- **Crotches thinned** in d, a, n and r (the graft above).
- **r**: the arm was clipped above the centre of its counter, which left a small ledge where the arm met the stem. The clip now runs below the centre, so the arm grows out of the stem cleanly.
- **App icon redrawn for the pixel grid**: 10 px per grid unit at 512 and 3.5 px at 180, so every upright edge of the mark is on a whole pixel. The mark is lowered by a few pixels because the slanted top makes the upper part look heavier.
- **One colour.** The logo is ink on light surfaces and white on ink or cobalt. Cobalt is the interface's colour for links and actions; a cobalt i in an ink word would read as a highlighted letter. The `brand` tone of `<Logo>` now gives ink. The buyer file PDF header, which painted the first path cobalt, now paints it ink (`packages/core/src/platform/buyer-file.ts`).
- **App icon in ink, not cobalt.** A white i on a blue rounded square is the information sign.

## Not done

- No trademark search and no reverse image search. Resemblance was checked from memory against lowercase i and l marks in finance, identity and software (among them Indeed, Intercom, IMDb, Imgur, Infobip, iA, Linear, Stripe, Revolut, Wise, Onfido, Veriff, Jumio, Sumsub, ID.me, IDnow). None found with a dot and stem cut by one parallel slant. Counsel must search in classes 9, 36 and 42 before the mark is registered or printed at scale.
- Nobody outside the build has seen it. The "information sign" reading of the app icon should be tested on five people.
- The about page's construction drawing (`apps/compliance/src/components/marketing/about/MarkConstruction.tsx` and its messages) still describes the v1 tab, sheet and slot. It draws the new paths, but its callouts and dimensions are wrong until it is redrawn.
