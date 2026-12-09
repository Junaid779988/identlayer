# Home page direction, version 2: decision

Decided 9 December 2026 by the creative director, after the owner's note on the first build: "redo the logo please and make the site 10x better in terms of design and remove ai slop".

Three art directors worked separately on the home page. Their prototypes are in `concepts/`:

- `editorial`: the home page as a long-form feature about one sale, "Who paid for unit 1804?", with footnotes that cite the law down to the article.
- `the-object` (`concepts/the-object/`): one ink folder, filled sheet by sheet in a CSS 3D film, then shown in close-ups.
- `the-screen` (`concepts/the-screen/`): the deal followed through five product screens drawn at 1:1.

Two judges scored them separately (design, and a buyer's read). I then opened all three myself at 1440 and 390, looked at every author still, and took my own captures of the films, the scroll moments and the mobile first screens.

## Decision

**editorial wins.** The judges agreed, and so do I. Grafts from the other two are applied in `reference/index.html`. Where I overrule a judge, the reason is given below.

## Scores

Each judge scored eight criteria out of 10, so the maximum is 80. My own column uses the same criteria.

| | Design judge | Buyer judge | Creative director | Total of 240 |
|---|---|---|---|---|
| editorial | 61 | 68 | 66 | **195** |
| the-object | 60 | 53 | 57 | 170 |
| the-screen | 53 | 55 | 51 | 159 |

My scores:

| | First impression | Originality | Type and composition | Motion | Copy | Credibility | Mobile | Free of slop | Total |
|---|---|---|---|---|---|---|---|---|---|
| editorial | 9 | 8 | 9 | 6 | 9 | 7 | 7 | 9 | 66 |
| the-object | 7 | 9 | 6 | 9 | 8 | 7 | 5 | 6 | 57 |
| the-screen | 6 | 5 | 7 | 7 | 7 | 9 | 6 | 4 | 51 |

## Why editorial

- **It has a voice.** "Who paid for unit 1804?" is the question a brokerage owner is afraid of being asked, set at display size, light weight, ranged left. Nothing else in the category opens like that.
- **It is built on a real grid.** Heads hang on an ink rule, text sits off-centre, and the white space is planned. The page reads as a publication, not a template.
- **It has the most credible device of the three:** margin footnotes that cite the article, each traced to a row in `docs/regulatory/requirements.json`.
- **It has the best single graphic:** the ownership chain, with 60% and 40% set as large numerals.
- **It has the clearest cause and effect:** cash crossing the AED 55,000 line.
- **It is the cleanest:** no box shadows, no pills used as decoration, no banned words.

## What was wrong with it, and what changed

| Problem in editorial | Fix in the reference |
|---|---|
| The film was a flat buff folder with crossfading pages. Frozen mid-transition, two pages of text showed through each other. | The folder is now ink board with white paper. Each sheet is opaque and slides into the folder from the right, over the one before. The text of two sheets never overlaps, at any `?t=`. The index tabs sit down the right edge, so they read as dividers and no longer look like browser tabs. Each tab is 12 px or larger on a phone. |
| Buff was a colour outside the palette. | It is gone. The brand ink is the folder itself. |
| The record fingerprints were typed-in hex, yet the page said "change one entry and it no longer matches". | The fingerprints are real SHA-256, chained in the browser. One button, "Change 10:36 to 10:12", makes the claim testable: that row reads Changed, every row after it reads Unproven, and the file fingerprint turns red. |
| The headline was coy: a visitor had to read the standfirst to learn what identlayer is. | The standfirst now opens with a plain line from the-screen, set in a heavier weight: "identlayer writes the compliance file for a property sale while the sale happens." |
| The 1:1 console replica repeated the decision the film already shows, and brought back mist panels, pills and tinted boxes. | Replaced by a flat drawing: on one side what identlayer recommends, on the other what Sara Demo decides, divided by a rule. |
| The cash scroll moment's report draft floated on the open page, and two receipt cards were made up for it (DEMO-R-0412, DEMO-R-0419). | From the-screen, the draft appears under "Sara Demo, compliance officer, sees". Beside it is "Demo Agent, who sold the unit, sees", whose row stays "With compliance" from start to finish. The receipts are gone; the bar shows two payments. |
| A four-column "small print" block. | One paragraph at lede size: what is open now, what comes next, and what identlayer will not do. |
| The Menu button did nothing. | It now opens a full-height sheet. Escape closes it. |
| Footnote 8 tied the agent's view to the tipping-off offence (Decree-Law Article 29(1)). | Cut. Article 29(1) and Executive Regulations Article 19(1) are about suspicious transaction reports, and a real estate activity report is not one. The page now says what the product does, citing nothing: "identlayer never shows an agent, a buyer, a seller or a developer that a report exists." |

## Grafts

From the-object:

1. **The folder as the film's object.** I took the object and its stepped side tabs. I did not take the CSS 3D, for three reasons:
   - The sheets were 7 to 11 px after perspective, so they could not be read.
   - The perspective needed cast shadows and haze, which the brief bans.
   - The film exists to make the file legible. A flat, top-down folder at 1:1 does that, and still feels like an object because the paper moves.

   This overrules the design judge's first graft in part.
2. **The tamper sequence and its real hashes**, as the motion inside editorial's ink ledger. It is not a second scroll moment: the visitor presses a button. That keeps one scroll moment on the page (cash), and the claim becomes something the visitor does, not something they watch.
3. **"What a fingerprint cannot do."** Kept almost word for word.
4. **"Two people will ask to see it."** The inspector's whole file beside the developer's one sheet, drawn flat. The developer's sheet carries the product's own footer from `apps/compliance/src/messages/en/files.json`.

From the-screen:

5. **The plain product line**, as the first sentence of the standfirst.
6. **The officer and agent framing** of the report draft.
7. **The synced caption** under the film: the deal's clock, one sentence per step, a progress segment for each chapter (each one a button that jumps to its step), and a pause control.

Not taken:

- The-object's signature scribble, its "IL-" file number (demo identifiers must start with `DEMO-`), its lagoon tab and its name for the officer (Layla Demo).
- The-screen's pills, mist panels and title-case report name.

## One cast

| Role | Name |
|---|---|
| Compliance officer | Sara Demo |
| Agent | Demo Agent, Demo Realty |
| Buyer | Demo Holdings Ltd |
| Holding company | Demo Offshore Ltd |
| Owners | Demo Owner One (60%), Demo Owner Two (40%) |
| Seller | Demo Seller |

All of this matches `apps/compliance/src/components/marketing/graphics/demo.ts`. The one addition, for the build to put into `demo.ts`, is the split of the AED 60,000 cash into two payments: AED 25,000 and AED 35,000.

## Weaknesses that remain

- **The page is long.** It is about 10,500 px at 1440 with the scroll moment flattened. With the scroll runway it is longer than the 9,000 px the design judge asked for. The decision exhibit and the two readers drawing are where to cut if testing says so.
- **Readex Pro is an interface face.** The editorial feel comes from scale, rules and footnotes, not from the letters themselves.
- **The film is flat.** Someone expecting a "product video" may find it quiet. That is deliberate.
- **The tamper button wants a reader willing to press it.** If analytics show nobody does, play it once when the section comes into view, with no scroll link.
- **Not yet done:** screen reader testing, Safari, and legal review of the copy.
