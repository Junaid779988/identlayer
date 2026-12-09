# a-file-assembles

Exploration for the identlayer.com hero and home page. Open `index.html` directly in a browser (no server, no build).

## The idea

The product is a file, so the hero is one: a single buyer file card with its index tab, drawn in code, that fills itself in while you watch. Four checks arrive one at a time (identity, owners traced through a company tree, source of funds, screening), each closing a quarter of the progress ring and dropping a hashed entry onto the file spine, then a named officer records the decision and the status settles to cleared. Scrolling carries the same file forward: it takes its place in a deal, feeds a report draft, and folds into the inspection pack.

## What is in the directory

| File | What it is |
|---|---|
| `index.html` | Self-contained prototype: nav, hero with the film, statement section, the scroll journey (deal, report draft, inspection pack), closing call to action, footer |
| `hero.mp4` | The film, 1920 x 1080, 60 fps, 18 s, H.264 yuv420p, crf 16, faststart |
| `hero.webm` | The same frames, VP9, crf 24 |
| `poster.png` | The settled frame at 15.5 s |
| `stills/` | `d-*` at 1440 x 900, `m-*` at 390 x 844 (2x). `t<seconds>` are film moments, `y<pixels>` are scroll positions |
| `fonts/` | Readex Pro variable and IBM Plex Mono 400 and 500, copied from `node_modules` |

Controls for review:

- `index.html?t=7.2` freezes the film at 7.2 seconds. `window.seekFilm(seconds)` does the same from the console.
- `index.html?film=1` is the 1920 x 1080 composition the video was captured from (headline left, film right, on white).
- `window.seekJourney(p)` sets the scroll journey to a state: 0 arriving, 1 deal, 2 report draft, 3 inspection pack. Fractions show the travel.
- `?motion=1` forces motion on when the system asks for reduced motion.

The film is a pure function of time: one `frame(t)` call sets about sixty CSS custom properties and nothing else, so every still and every video frame is exact and repeatable.

## Motion storyboard (18 s loop)

Two easings only. "out" is the product's `--ease-out`, `cubic-bezier(.22, 1, .36, 1)`, for anything arriving. "in-out" is `cubic-bezier(.65, 0, .35, 1)`, for anything leaving or drawing. Scan lines are linear.

| Time (s) | What happens | Duration, easing |
|---|---|---|
| 0.1 | Empty buyer file rises 20 px and fades in. Ring reads "0 of 4", status "In progress" | 0.9, out |
| 0.3 | The spine line draws downward | 0.9, in-out |
| 0.75 | First spine entry: "Buyer link sent" | 0.32, out |
| 1.0 | Identity: the window opens with two document tiles, trade licence and passport | 0.45, out, tiles 140 ms apart |
| 1.6 | A scan line passes over each tile, then a green check lands on each | 0.7 linear, check 0.3 out |
| 2.55 | "Identity" ticks, the first quarter of the ring draws, the count turns to 1 | tick 0.45 out, ring 0.7 in-out |
| 2.65 | Spine entry "Identity checked" slides in on top, older entries step down | 0.32, out |
| 3.3 | Owners: the company tree builds from the buyer down, lines first, then the two people behind it at 60% and 40% | nodes 0.4 out, lines 0.32 and 0.55 |
| 5.3 | "Owners" ticks, ring to 2, spine entry "Owners traced, 2 of 2" | as above |
| 6.3 | Source of funds: bank transfer and cash rows arrive, then the purchase price they add up to | 0.42, out, 180 ms apart |
| 7.5 | "Source of funds" ticks, ring to 3, spine entry | as above |
| 8.5 | Screening: three lists, a sweep crosses each row and "No match" lands | sweep 0.52 linear, 200 ms apart |
| 9.85 | "Screening" ticks, the ring closes, the number becomes a check | ring 0.7 in-out, check 0.5 out |
| 10.7 | The window turns to the risk meter: "Low" fills, three reasons list in | fill 0.45 out, reasons 100 ms apart |
| 11.65 | The decision card rises over the file: "Is Demo Holdings Ltd cleared to buy?" | 0.55, out |
| 12.3 | A focus ring gathers on "Record decision"; at 12.82 the button presses | press 0.12 down, 0.22 up |
| 13.1 | The decision card leaves | 0.24, in-out |
| 13.22 | The status pill changes to "Cleared" | 0.24, out (the product's 240 ms) |
| 13.25 | Spine entry "Decision recorded: cleared", with the officer's name and a green node | 0.32, out |
| 13.5 | Toast: "Decision recorded" | 0.4, out |
| 13.9 to 17.1 | Hold on the finished file. This is the poster | |
| 17.1 | The file lifts 14 px, shrinks 2% and fades, as if filed. The loop starts again with a new empty file | 0.7, in-out |

Under the film, a five-part legend (Identity, Owners, Source of funds, Screening, Decision) fills in step with it, and a pause button stops it. The film pauses when it is off screen or the tab is hidden.

Scroll journey: one set of seven cards and four layouts. Scroll position picks a point between two layouts and every card interpolates position, scale and opacity (in-out, with a hold around each state so a resting reader sees a still page). Leaving cards fade early and arriving cards fade late, so what the eye follows is the buyer file and the payments card travelling. In the report state the payments card takes the product's selected outline and the cash row is tinted, then the report's four fields fill one after another. In the pack state the cards shrink into the pack and its rows list in.

Reduced motion: the film shows the finished frame and does not play, the pause button is removed, reveals are instant, and the journey switches layout in one step at the midpoint between chapters.

## Extending across the site

The rule: every page is one file being opened, and the index tab says which.

- Sector pages. Same film, different file. The tab and tint change to the sector colour (lagoon, saffron, iris, rose) and the four checks change to that sector's pack: a gold dealer's supplier file, a corporate service provider's client file. Sectors not yet live show the empty card at 0 of 4 with "Coming next" where the status pill sits.
- How it works. The three numbered steps are three states of the hero card: link sent (0 of 4), buyer finishes on a phone (the ring closing, shown as a phone-width card), officer decides (the decision card). The scroll journey here is the short form of that page.
- What an inspector sees. The inspection pack from the journey, full width: the pack opens and the file spine runs down the page as the page itself, each entry expandable to its full hash. The reader scrolls the record an inspector would read.
- Security. The spine again, turned to explain itself: one entry enlarged, its hash chained to the one before, with access log entries arriving on a second spine. Plain statements beside it, each traceable to the schema.
- Pricing. Plans as index cards with cobalt tabs, read from config. No film, only the card family and one summary card. Quiet on purpose.
- Guides. Each guide is a file card with a tab naming the rule's source. The card opens into the reading column (680 px), with the cited rule quoted in an evidence card beside the paragraph that explains it.
- Sign up. The hero card, empty, becomes the form: the brokerage's own file opening at 0 of 4 (name, licence, compliance officer, first buyer link). The ring fills as the form does, and the last step is the first spine entry.

## Weaknesses, honestly

- The hero is a split layout with a 54 px headline at 1440. It is calm and everything is above the fold, but it is not "type at enormous scale". A centred 80 px headline with the film below was considered and dropped because the film then falls under the fold at 900 px high.
- The film is information-dense at its native size: caption text in the film is about 11 px at 1440 because the stage is drawn at 740 px and scaled to 0.9. It reads well in the video and on large screens, less well on a small laptop.
- The hero card does not physically travel into the journey. The statement section sits between them, and the journey opens with the buyer card large and alone to suggest the handover. A true shared-element move from hero to deal would need the hero pinned, which costs the statement section.
- On mobile the spine sits under the card and only the newest two entries show, so the "spine grows" beat is weaker on a phone than on desktop. On mobile the journey pins the cards at the top and the text scrolls beneath, which works but leaves about 300 px for copy on a short phone.
- Mid-transition frames of the journey show two cards crossing at low opacity. It reads as motion while scrolling but a paused frame at the wrong point looks muddy.
- The 0.24 s moment where the decision card fades over the risk window is the least clean frame in the film (see `stills/d-t13.35.png`).
- Demo content inside the film is illustrative, not specified: the risk reasons ("Paid mostly by bank transfer"), the 60/40 ownership split, the "Demo Offshore Ltd" layer, hash values and times. The risk engine's real reason strings should replace them.
- Factual lines used, and their support: REAR when cash on a freehold sale is AED 55,000 or more (REGULATORY_MAP Part A, RE-112); records kept at least five years (Part A, DG-099); screening against the UN consolidated list and UAE terrorist lists (Part A, RE-026); owners traced through every layer (Part A). The page says the officer "reviews it and files it" and does not say where, because Part A marks "REAR is filed through goAML" as not stated in the sources read. "Every check points to its rule" describes the product rule that sector packs cite sources; it is a product claim, not a regulatory one. "Politically exposed persons" as a screening row follows the map's PEP section but the exact list source is not specified anywhere.
- "Start free" is the brief's button label. Whether a free tier exists is a pricing question the page does not answer.
- Radii: buttons and small nodes borrow `--radius-tab` (10 px) because tokens.css has no button radius. The mobile headline is 33 px and a few mobile labels are 11 px, which are off the type scale. The film uses `zoom` for crisp scaling, which is fine in current Chrome, Safari and Firefox but is the newest CSS in the file.
- The index tab is drawn straddling the card's top edge, matching the `/design` screenshots, rather than the brief's literal "6 px above the card".
- Nav links, the mobile menu button and the buttons are not wired. The film has no audio and the video has no captions track (the `figure` carries a text description).
- No Arabic, by the owner's decision. Logical properties are used almost everywhere, but the journey's absolute layout tables are left-to-right numbers.
- Tested only in Playwright's Chromium at 1440, 820 and 390 wide.
