# Concept: editorial

`index.html` is self-contained (fonts and logo inlined). It is built from `src.html` by `node docs/site/v2/concepts/editorial/build.mjs`, and the stills in `shots/` by `node docs/site/v2/concepts/editorial/shoot.cjs` (both run from the repository root). `?t=<seconds>` freezes the hero film; the cash sequence is driven by scroll.

## The idea

The home page is a long-form feature about one sale: who paid for unit 1804 in Marina Gate 2, and how a Dubai brokerage proves it knew. It reads like a magazine piece, with large type, rules, footnotes that cite the law down to the article, drawn objects instead of photographs, and the product shown once, at real size, at the moment the story reaches the officer's decision.

## Sequence

1. Cover. "Who paid for unit 1804?" at 168 px, a short standfirst, one button.
2. Hero film (16 s, pure function of time). An open buff folder. The cover sheet on the left carries the deal and a clock running 10:24 to 10:44. Six pages land on the right, each adding a stepped index tab: Identity, Owners, Funds, Screening, Decision, Report. The decision page underlines Sara Demo's name; the report page says that only the officer sees it. The row of tabs is the record growing.
3. "Compliance work is files." The lede, with four numbered footnotes in the margin.
4. "Behind Demo Holdings Ltd are two people." The ownership chain drawn full width: 60% and 40% as large numerals, the holding company, the buyer, the unit.
5. "AED 55,000 in cash is a line." The one scroll moment: two cash receipts fill a ruled bar; when it crosses the AED 55,000 line, the line turns cobalt and a report draft appears, marked "Sara Demo only".
6. "The last word on unit 1804 belongs to Sara Demo." The console's decision page at 1:1, beside the agent's view of the same deal: one line, "With compliance".
7. "Five years from now, someone will ask to see this file." Full-bleed ink. The record as a ledger (time, who, what, previous fingerprint, this fingerprint), then the file's fingerprint set large.
8. "The small print, in normal type." What is open now, what is coming next, what identlayer will not do, where the rules come from.
9. "Bring us a deal you closed last month." The only closing call to action, with an offer that differs from the hero's.
10. Footer.

## Type

- Readex Pro (variable). Display at weight 250 to 280, tracking -0.04 to -0.045em: 168 px for the cover, 88 to 120 px for section heads, 64 to 72 px for the last two. The lede is 27 px at weight 320. Body is 20 px at weight 340.
- IBM Plex Mono for everything that is a record: times, identifiers, amounts in tables, fingerprints, footnotes.
- Three steps carry the page: display, lede, footnote. Nothing between 28 and 52 px except inside the drawn objects.

## Grid

12 columns, 24 px gutters, 48 px margins, content to 1344 px. Each section opens on a 1 px ink rule across all 12 columns, then the head ranged left. Text sits off-centre: the lede in columns 5 to 11 with footnotes in 1 to 3; bodies in 9 to 12 against heads in 1 to 7. Drawings run the full 12. At 390, 4 columns, 20 px margins, footnotes follow their paragraph.

## Colour

- White and ink carry the page. Ink is used once as a full-bleed ground, for the record.
- Buff (`#ECE5D4`, edge `#D8CDB2`) is new, and is used only for the paper folder in the film. It is the one warm colour and means "the physical file". Its label colours pass AA (`#4A4230` 7.9:1, `#655C44` 5.3:1). It is not in `tokens.css`; it would need to be added as a marketing-only token, or replaced.
- Cobalt is the action colour: the button, footnote numbers, the threshold once crossed, the decision underline.
- The console screenshot uses the product's own tints (cleared, hold, cobalt-50), because it is the product.

## Motion

- The hero film explains the product: pages land in a file, in order, while a clock moves twenty minutes; the officer decides; a report draft appears that only she sees. Under `prefers-reduced-motion` it shows the last frame. "Play again" replays it.
- One scroll moment: the cash crossing AED 55,000. The bar, the running total, the caption and the draft are all driven by scroll position in a pinned stage.
- Nothing else moves. No reveals on scroll, no hover lifts. The nav gains a 1 px ink rule as the page scrolls.

## Every regulatory statement and its row

| Statement on the page | Rows |
|---|---|
| Identity before the relationship or a one-off transaction (note 1) | ER-038 |
| Owners of 25% or more, alone or jointly (note 2, owners section) | ER-055 |
| Source of funds "in every property transaction" (note 3) | RE-030 |
| At least five years, from the most recent of several events (note 4) | ER-099, ER-100 |
| Cash of AED 55,000 or more, one payment or several, freehold, reported through goAML (note 5) | CR-004, CR-005, CR-010 |
| Any payment in a virtual asset, no minimum (note 6) | CR-008 |
| The officer approved by the supervisor before appointment (note 7) | ER-093 |
| Telling anyone about a report is an offence (note 8) | FL-064, ER-075 |
| Records available to the authorities at once (note 9) | FL-058 |

Product facts used: agents see only "With compliance", "Cleared" or "Declined" (brief section 8); decisions are never changed, a new one is added (console copy); a file that fails its hash check is refused (brief section 15). The demo deal is `apps/compliance/src/components/marketing/graphics/demo.ts`. The two cash receipts (AED 25,000 on 3 December, AED 35,000 on 8 December, DEMO-R-0412 and DEMO-R-0419) are new demo data that split its AED 60,000.

## How it extends to the other pages

The site is a publication; each page is a feature with the same furniture (rule, display head, lede, footnotes, one drawn object, at most one moving thing).

- **Real estate.** The rule digest the audit asked for: each check as a chapter, the rule quoted in mono with its footnote, what identlayer does in the lede column, one drawing per check (the ownership chain, the cash line, the virtual asset trigger). The scroll moment lives here in full; the home page keeps only the cash.
- **How it works.** The film, re-cut into its six pages, each shown full width and still, with the person who does the step named in the margin (agent, buyer, identlayer, officer).
- **What an inspector sees.** The ledger from the home page becomes the whole page: one altered entry, the broken fingerprint drawn as a slip that no longer lines up, and "What a hash does not do" set as the lede.
- **Security.** A document, not a page of cards: numbered clauses, real tables for who can see what, the status of each control as a word in a column.
- **Pricing.** One paragraph in lede type: what a plan includes, that prices are not set, a link to talk to us. No table.
- **Guides.** A contents page: title, source, date, in a ruled list. Each guide is a feature with footnotes to the rows of the regulatory map.
- **About.** Leads with "Most compliance today is a consultant's templates in a shared folder", set large; the rest is a short essay. No team or numbers until they exist.
- **Contact.** The closing offer from the home page as its head, and a plain form in the lede column.

## Weaknesses

- **The cover line needs the film.** "Who paid for unit 1804?" is a hook, not a description. A visitor who never scrolls learns what identlayer is only from the standfirst. A product-naming line under the logo, or a less coy head, may be needed after testing.
- **Readex Pro is not an editorial face.** At light weights and very large sizes it reads cleanly, but it is a geometric interface sans; the page gets its editorial character from scale, rules and footnotes, not from the letters. A serif or a grotesque with more texture would lift it, and would add a second family the brief does not allow.
- **Buff is off-palette.** The folder colour is the most recognisable thing on the page and it is not a token. Without it the file loses its physical reading.
- **The film's pages are still a little like UI.** Rows with mono values on the right read as a table on a web card. A second pass should make the pages more like paper forms (ruled fields, a typed look), and the tabs on a phone are set at 10 px.
- **The cash receipts are invented detail** (dates, numbers) layered on the existing demo deal. They are demo data and marked as such, but they need to be added to `demo.ts` if this goes ahead.
- **Long.** About 9,400 px at 1440 and 11,700 at 390, including the pinned sequence. Every section earns its place, but the small print and the owners drawing could be cut if the page must be shorter.
- **"Sara Demo" as a character** carries the narrative; it relies on the visitor reading "Demo" as invented, which the film caption says once.
- **Not checked:** keyboard focus styles, and the console replica against the live console (it was drawn from `docs/screens/console/decision-1440.png`).
