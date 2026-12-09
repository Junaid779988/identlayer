# Site direction: decision

9 December 2026. Three hero prototypes were reviewed for identlayer.com: `explorations/a-file-assembles`, `explorations/b-daylight-desk`, `explorations/c-the-record`.

## Decision

**A, "the file assembles", is the direction**, restaged at a much larger scale and with five grafts from B and four from C. The refined pixel reference is `docs/site/reference/`. The build brief for the team is `docs/site/DIRECTION.md`.

The short reason: A is the only prototype where someone who has never heard of identlayer understands, without reading, what the software does. A buyer file fills in check by check, the officer decides, the status changes. B and C look better in the first second and say less. A's faults were all faults of scale and staging, and those are fixable. B's and C's faults were faults of content.

## How it was reviewed

- Each `index.html` was opened in Playwright Chromium at 1440 x 900 and 390 x 844. The film was frozen at ten moments (0.5 s to 17.5 s) with `?t=`, and the page was scrolled by mouse wheel in steps of 0.9 of a viewport, so that scroll-linked motion ran.
- The designers' own stills were read, and three frames (3 s, 9 s, 15 s) were extracted from each `hero.mp4`. All three videos are 1920 x 1080, 18 s, H.264 yuv420p (A and B at 60 fps, C at 30 fps), and their frames match the coded film.
- No prototype logged a console error. None was opened in Safari or Firefox.

## Scores

Each out of 10. I was deliberately hard on anything that could sit on any software company's site.

| Criterion | A, the file assembles | B, daylight desk | C, the record |
|---|---|---|---|
| First-second impact | 5 | 7 | 7 |
| Clarity of what the product does | 9 | 6 | 5 |
| Craft: type, spacing, rhythm | 7 | 6 | 8 |
| Motion quality and meaning | 8 | 6 | 7 |
| Originality | 6 | 6 | 9 |
| Fit with the product's visual language | 9 | 8 | 6 |
| Mobile quality | 7 | 5 | 8 |
| Extends to a full site | 8 | 6 | 8 |
| **Total (of 80)** | **59** | **50** | **58** |

## A, the file assembles

Stills: `explorations/a-file-assembles/stills/d-t2.0.png`, `d-t4.9.png`, `d-t9.3.png`, `d-t12.4.png`, `d-t15.5.png`, `d-y1700.png`, `d-y2700.png`, `d-y3500.png`, `m-t4.9.png`, `m-t12.4.png`, `m-y2600.png`.

What is good:

- The film explains the product. Each check has its own small picture: two documents scanned (`d-t2.0.png`), an ownership tree drawn down to two people at 60% and 40% (`d-t4.9.png`), payments adding up to the price, three lists screened one after another (`d-t9.3.png`). Nobody else drew the ownership tree, and it is the one picture a broker will recognise at once.
- The decision moment is right (`d-t12.4.png`): a decision card rises, "Record decision" is pressed, and only then does the pill change to Cleared and the entry land on the spine. That is rule 1 of the product, shown and not stated.
- It is the most faithful to the product: index card, tab, progress ring, risk meter with reasons as links, decision card, evidence cards, newest entry on top.
- The scroll journey (`d-y1700.png` to `d-y3500.png`) moves one set of cards through deal, report draft and inspection pack. It is real continuity, not three unrelated illustrations.
- The statement line, "Compliance work is files", is the best sentence in any of the three.

What is wrong:

- It is timid. A 54 px headline and a film about 640 px wide leave a third of a 1440 screen empty (`d-t0.6.png`). In the first second it reads as a competent template: headline left, widget right.
- Film captions are about 11 px at 1440.
- The film never shows a report being drafted, so the middle sentence of the headline is not illustrated until the user scrolls.
- The five-step legend (identity, owners, source of funds, screening, decision) names the checks, not the promise.
- On phones the spine is a faded strip under the card (`m-t12.4.png`), so "record kept" has no moment.
- The cobalt and lagoon glows behind the film are the nearest thing in any prototype to a generic gradient.

## B, daylight desk

Stills: `explorations/b-daylight-desk/stills/desktop-02-tabs-rise-t1.6.png`, `desktop-04-checks-t5.4.png`, `desktop-06-report-drafted-t9.3.png`, `desktop-07-decision-t12.4.png`, `desktop-08-hold-t14.2.png`, `desktop-full-page.png`, `mobile-00-first-screen.png`, `mobile-06-report-drafted-t9.3.png`, `mobile-full-page.png`.

What is good:

- The largest product picture of the three, on a mist "desk" that reads as daylight and paper (`desktop-07-decision-t12.4.png`).
- The opening shot: a stack of files whose tabs rise one after another (`desktop-02-tabs-rise-t1.6.png`). It is the logo's idea in motion.
- The legend is "Checked, Drafted, Kept", the headline's own three words.
- It shows the report draft, with "Only your officer sees this draft" (`desktop-06-report-drafted-t9.3.png`).
- The sector section has the right shape: one large real estate card and three smaller "Coming next" cards, not four equal tiles.

What is wrong:

- The checks are four circles filling in (`desktop-04-checks-t5.4.png`). The film says checks happen and never shows what a check is. This is the main reason it loses.
- The composition scatters: a miniature stack top right with text too small to read, a card, a spine, a draft, then a "Record kept: at least five years" card that appears from nowhere (`desktop-08-hold-t14.2.png`). The lower half of the desk is empty for the first eight seconds.
- The decision is a spine entry only. Nobody is seen deciding.
- On phones the desk is about 720 px tall and the headline, buttons and film never share a screen (`mobile-00-first-screen.png`).
- Still a split hero.

## C, the record

Stills: `explorations/c-the-record/stills/desktop-hero-05.2s.png`, `desktop-hero-09.4s.png`, `desktop-hero-13.2s.png`, `desktop-hero-16.0s.png`, `desktop-full-page.png`, `mobile-hero-09.4s.png`, `mobile-hero-16.0s.png`, `mobile-full-page.png`.

What is good:

- The most ownable idea: one ink line that starts at the deal file and runs the length of the page, ending on the inspection pack's root hash (`desktop-full-page.png`).
- The best type: a 72 px headline with real authority (`desktop-hero-09.4s.png`).
- The ending: the spine folds to one line per entry, each hash is sealed, and a 64-character root hash is typed with "Change one entry and this no longer matches" (`desktop-hero-16.0s.png`). This is the only prototype that makes "kept" mean something.
- "What an inspector sees", with a "Matches" mark against each part of the pack, and the three plain facts under it (append only, kept for at least five years, reports stay with your officer).
- The best phone hero (`mobile-hero-09.4s.png`).

What is wrong:

- The hero is a log. Eight rows of text arrive in a column. It is elegant and it tells an owner nothing about what the software does to a buyer; "Owners traced, 2 of 2" is a line, not a picture. For a compliance officer it is the right page. For a brokerage owner in the first second it is an audit trail for an unknown product.
- It uses one component, the spine, and leaves out the card, ring, meter and decision card that carry the product's character.
- Time runs downward. The product puts the newest entry on top.
- The right column is sparse on desktop, and the left column's vignettes are small.
- "Activity report drafted" in the public hero carries an "Officer only" lock. It is accurate, but a lock in the hero invites the question the product must never raise for agents or buyers. Kept in the chosen direction only inside a view that is plainly labelled as the officer's.

## What is grafted, exactly

From B:

1. **The stage.** The film sits on a mist surface with soft daylight, not on bare white with coloured glows. A's two radial glows are removed.
2. **Checked, Drafted, Kept** as the film's three chapters and its legend, replacing A's five check names.
3. **The report draft beat**, with the line "Only your officer sees this draft."
4. **Tabs that rise.** Every index card in the film and every sector card on the page arrives with its tab rising out of it.
5. **The sector section's shape**: one large real estate card, three smaller "Coming next" cards, varied widths.

From C:

1. **Scale.** Display type at 76 px on desktop (95 px on very wide screens) and 49 px section headings.
2. **The seal.** The film ends with the spine folding to one line per entry and one hash typed over all of them, with "Change one entry and this no longer matches."
3. **"What an inspector sees"** as its own section and page, with the pack manifest, a "Matches" mark per part, and the three facts row.
4. **The nav label** "What an inspector sees" in place of "Inspection".

Not taken:

- C's page-long line. It fights A's pinned journey for the same space, and it makes the spine the hero of every section, which is the fault that cost C the decision. The record still closes the story: in the film (the seal), in the journey (the inspection pack) and on the inspector page.
- C's downward time order. The product's order (newest on top) is kept.
- B's miniature card stack and its "At least five years" card.

## What changed in the reference

`docs/site/reference/index.html` is A's prototype with these changes:

- Hero restaged: centred headline at 76 px, subline, two buttons, then the film on a stage as wide as the content (1280 px). The film is drawn at 1060 x 512 and scaled to the stage.
- The film is now 20 s and has three columns: the deal with its payments and report draft, the buyer file, the file spine. Storyboard in `DIRECTION.md`.
- Under 1024 px the film is a camera on one column at a time: the file, then the report, then the record. This gives the spine its own moment on phones.
- New sector section. Statement, journey and closing sections kept, with larger type.
- New `hero.mp4`, `hero.webm` and `poster.png`: the stage only, with no headline baked in.

## What I am least sure about

1. **The centred hero puts most of the film below the fold on a 1440 x 900 laptop.** The first screen shows the headline, buttons and the top 300 px of the stage: the card heads, the ring and checklist, and the first spine entries. The check pictures (documents, ownership tree) are one short scroll away. I chose scale and calm over fitting everything in one screen. If testing shows people do not scroll, fall back to 61 px type under 900 px of height (the rule is already in the CSS at 800 px).
2. **76 px and 95 px are not in `tokens.css`.** They continue the same 1.25 scale (61, 76, 95) and are proposed as two new tokens. This needs the owner's yes.
3. **"Start free"** is the brief's button, but no free plan is confirmed and prices are not set. The pricing page says so plainly. If there will be no free start, the button must change everywhere.
4. **The report in the hero.** The film shows a Real Estate Activity Report draft, which is a threshold report (cash of AED 55,000 or more), never a suspicious transaction report, inside a view labelled "What your compliance officer sees." I believe this is safe and it should still get a compliance read.
5. **Browsers.** Everything was checked in Chromium only. The film relies on the CSS `zoom` property and `color-mix()`; both need checking in Safari and Firefox before the build copies the technique.
