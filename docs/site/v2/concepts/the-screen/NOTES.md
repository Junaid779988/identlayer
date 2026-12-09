# The screen

Concept for the identlayer.com home page. Prototype: `index.html` (open it directly; fonts in `fonts/`, logo inlined). Stills in `stills/`.

## The idea

The product is the picture: one deal in Dubai (Marina Gate 2, unit 1804, bought by Demo Holdings Ltd) is followed through five real screens, each drawn at the size the app draws it, each with one thing to understand. Nothing floats and nothing is decorative; the only things that move are the things that move in the product: entries landing on the file record, a status changing after a named officer records a decision, a draft report appearing in one view and not in the other.

## The page, screen by screen

1. **Hero.** "The compliance file for a property sale, written while the sale happens." Under it, a coded film of the officer's deal page at 1:1 (1280 wide, 15 to 34 px type): the buyer's checks arrive, each lands on the file record with its time and a real SHA-256 chained hash (computed in the page), the engine recommends, Sara Demo picks "Proceed", types her reason and records it; the pill goes from Open to Cleared and her entry lands on top. A synced caption line with the deal's clock time narrates each step. `?t=` freezes it; reduced motion shows the last frame; pause button; it stops when it leaves the viewport.
2. **The buyer.** The real buyer link, step 4 of 5 (source of funds), at phone size, beside the five steps in plain words. Brokerage name at the top, identlayer at the foot.
3. **The owners.** The party review's Ownership section at full size, with the rule's citation (ER-055, Article (10)(1)(a), page 19) on screen, and two editorial annotations with leader lines, the only graphic device on the page.
4. **The cash (the one scroll moment).** Pinned. A counter runs AED 0 to 60,000 past a mark at AED 55,000; the officer's view grows a Real Estate Activity Report draft with its source (CR-004); the agent's view of the same deal stays "With compliance" and is labelled "Nothing new here." This is the no-tipping-off rule shown, not stated.
5. **The inspector.** The record check as a table: five entries, real hashes, entry 4's time moved by 24 minutes, check fails at entry 4. Then "What a hash does not do" set large, because it is the most honest paragraph the company has.
6. **Coming next**, one paragraph. **Book a walkthrough**, a contact block that does not repeat the hero. Ink footer.

## Type

Readex Pro (the product's face) for everything, so the page and the screens read as one voice; IBM Plex Mono for amounts, times and hashes, as in the app. Display 76 px, weight 540, tracking -0.032em; section heads 54 px; lede 20 px; product screens at their real sizes (12 to 34 px). At 390: 44 / 36 / 17. No eyebrows, no all caps, no highlighted words.

## Grid

12 columns, 24 px gutters, 1280 content, 48 px margins (20 at 390). Every text section is asymmetric: headline on 7 or 8 columns, lede on the last 4 or 5 aligned to the headline's foot; the phone sits on columns 2 to 5 against text on 7 to 11; the ownership screen takes 9 columns and its annotations 3. 200 px between sections.

## Colour

White page, ink type. Colour appears only where the product uses it and means the same thing: cobalt for actions and the decision card, lagoon on the buyer tab and the brokerage's buttons, green for cleared and checked, orange for "counts towards a report", red only for the failed record check. Mist appears only as the background of a real app screen, always framed by a 1 px edge and a top bar so it reads as a screen, not a panel. One ink band: the footer. One shadow: the toast, which is the product's only floating layer.

## Motion

Two moments only. The hero film is a pure function of time (`film(t)`, 26 s loop). The cash section is a pure function of scroll progress (`cash(p)`; `?p=` freezes it). No fade-up reveals, no staggered entrances, no hover lifts. At 390 the film keeps the same timeline: the latest file record entry sits above the checklist, the frame scrolls down to the decision at 14.6 s as a reader would, and the caption becomes a sticky subtitle at the foot of the viewport. The cash section is static at 390 (final state).

## How it extends to the other pages

- **Real estate**: the same device, one screen per rule. Each check (identity, owners, source of funds, screening, cash and virtual asset reports) gets one real screen at full size, the rule and its citation as an annotation, and the source as a footnote. No widget repeats.
- **How it works**: the hero film's timeline, unrolled: one screen per step, buyer side on the left at phone size, officer side on the right, same clock times as the film.
- **What an inspector sees**: the inspection pack screen, then the record check table from the home page carried further (remove an entry, swap two), then the manifest refusal ("Export refused, nothing was sent") as a real screen.
- **Security**: a document, not screens: real headings, tables of who sees what, with one exception, the agent and officer views side by side (the cash section's pair, applied to a match review).
- **Pricing**: what a plan will include, as a plain list, and one line that prices are not set. No cards.
- **Guides**: a typographic index (title, source, date). Each guide opens with the screen where its rule appears.
- **About**: "Most compliance today is a consultant's templates in a shared folder" set at display size, then the team and status in text.
- **Contact**: the contact block from the home page, with the form beside it.

## Weaknesses

- It is the least "branded" of possible directions. The page is white, the screens are mist, and the only drawn things are the screens and two leader lines; someone wanting a memorable illustration or a signature graphic of the file will not find one. The logo carries almost all of the brand.
- The screens are rebuilt in HTML to match the app's screens in `docs/screens/`, not live components. If the app's UI changes, the home page lies until it is redrawn. The deal (Marina Gate 2, owners, times, the decision reason) is invented demo data and simplifies the flow: both owners show "Identity checked" the moment they are added, and the risk rating appears without a named assessor.
- Mist-inside-a-frame is close to the "pale panel on a pale page" the audit bans. It is defensible only because it is the app's real background, and it depends on the top bar to read as a screen. A dark stage for the hero would separate it more, at the cost of the white-space feel the owner asked for.
- The hero film is information-dense for a first screen (a full deal page). It explains the product to a broker or an officer; a casual visitor will read the headline and the caption, not the screen.
- At 390 the film is a scrolling window inside a scrolling page, and the full-page still shows the sticky caption overlapping the film (a capture artefact; in the viewport it sits at the foot). The cash scroll moment does not run on phones.
- The annotation positions on the ownership screen are measured in JS; with no JS they fall back to the top of their column.
- "A test fails the build if a rule has no source" is true of the engine's packs (brief, ground rule 4); legal should confirm it is fine to say publicly.
- Regulatory statements used: ER-055 (25 percent beneficial owner), CR-004 (AED 55,000 cash, freehold), CR-010 (filed through goAML), RE-026 (UAE and UN lists), and the hash wording from the existing inspection page. Nothing else on the page is a regulatory claim.
