# c-the-record: the record is the product

Open `index.html` in a browser. Everything is in that one file; fonts load from `fonts/`.

## The idea

The file spine is the page. One ink line starts at the deal file in the hero and runs down the whole site; every section hangs off it, and every action the product shows on the left leaves an evidence card on the line at the right, with a time, an actor and a hash. The line ends where the product ends: inside the inspection pack, at the root hash.

## What is in the prototype

- Navigation bar with the logo lockup (inlined from `apps/compliance/public/brand/logo-lockup.svg`), a hairline that appears on scroll, and a working menu on phones.
- Hero: headline, subline, "Start free", "Book a walkthrough", the line "The software recommends. A named officer decides.", and the hero film on the right. A Pause button sits under the film.
- Section 2, how it works: three numbered steps. On the left, the product drawn in code (the agent's deal card and the buyer's first screen; the buyer file with ring, checklist and risk meter; the officer's decision card and toast). On the right, the entries each step leaves on the spine.
- Section 3, what an inspector sees: the spine ends on the top edge of the inspection pack. The pack's inner divider continues the line, so the root hash sits exactly where the spine stops.
- A short closing call to action and a footer line.

Layout rule: the spine sits at 62.5% of the content width on desktop (800 px of 1280), and 8 px from the content edge on phones. Narrative is on the left of the line, evidence on the right. On phones everything hangs to the right of the line.

Scroll behaviour: the line is pale until read. As you scroll, ink is written down the line to 64% of the viewport height, with a cobalt tip while it moves. An entry attaches when the ink reaches its node (node pops, connector grows, card slides out of the line). The ink never retracts when you scroll back up, because the record is append only. Three entries also drive the product drawing beside them: "Link sent to buyer" flips the Send link button and brings in the buyer's screen; "Owners traced" runs the checklist, ring and risk meter; "Decision recorded" flips the status pill in 240 ms and shows the toast.

## The film

18 seconds, loops. Every frame is a pure function of time (`render(t)` in the script), so stills and the encoded video are deterministic, and the page version is sharp at any size.

- `index.html?t=9.4` freezes the film at 9.4 s. `window.__seek(t)` does the same from the console.
- `index.html?film` is the 16:9 composition used for the encoder (1280 x 720 CSS px, captured at 1.5x for 1920 x 1080).
- `index.html?static` attaches every entry and shows every reveal, for full-page screenshots.

Easings: "out" is the token `--ease-out`, cubic-bezier(0.22, 1, 0.36, 1). "travel" is cubic-bezier(0.65, 0, 0.35, 1), used only for things that move along the line. Fades are linear.

| Time (s) | What happens | Easing |
|---|---|---|
| 0.00 to 0.50 | Rest. The deal file (index tab "Deal file", status "In progress") with an empty, pale line below it. | |
| 0.50 to 0.80 | The cobalt writing tip appears on the deal file's node. | linear |
| 0.80 | Entry 1 starts: 09:58, Demo Agent, "Link sent to buyer". | |
| per entry, +0.00 to +0.55 | The tip travels down to the next node, leaving ink behind it. | travel |
| per entry, +0.00 to +0.70 | The camera follows, keeping the tip at 72% of the stage height. Older entries leave under the deal file through a 30 px fade. | travel |
| per entry, +0.42 to +0.72 | The node pops (scale 0 to 1). | out |
| per entry, +0.50 to +0.75 | The connector grows from the line. | out |
| per entry, +0.58 to +1.10 | The card slides 14 px out of the line and fades in (fade ends at +0.83). | out, linear fade |
| per entry, +0.58 to +1.00 | The 8-character hash is computed: it flickers through values at 24 per second, then settles. | stepped |
| 2.00, 3.20, 4.40, 5.60 | Entries 2 to 5, all by identlayer: "Identity checked", "Owners traced, 2 of 2", "Source of funds received", "Screening run, no match". | |
| 6.80 | Entry 6: "Activity report drafted", marked "Officer only" with a lock. | |
| 8.10 | Entry 7: 11:05, Sara Demo, compliance officer, "Decision recorded: cleared". A longer beat follows. | |
| 8.95 to 9.19 | The deal file's status pill changes from "In progress" to "Cleared" (the product's own 240 ms change). | linear |
| 9.80 | Entry 8: 11:20, "Inspection pack exported". | |
| 11.30 to 12.50 | The spine folds: each card closes to one line (summary and hash), time and actor fade, the camera returns to the top so all eight entries are in view. | travel |
| 12.60 to 13.70 | A cobalt pulse runs down the line. As it passes each entry, that hash turns cobalt (220 ms each). | linear |
| 13.50 to 14.00 | The line extends to a last node; the root hash card rises 14 px into place. | out |
| 13.85 to 14.90 | The 64-character root hash is written left to right over pale placeholders. | linear |
| 14.90 to 17.05 | Hold on the root hash: "8 entries", "Change one entry and this no longer matches." | |
| 17.05 to 17.75 | Rewind: entries fade, the ink retracts up the line, the pill returns to "In progress". | linear, travel |
| 17.75 to 18.00 | Rest, identical to frame 0, so the loop has no cut. | |

Reduced motion: the film is replaced by its final frame (t = 16 s), the Pause button is hidden, every entry is attached, the ink is fully written, and no transition runs.

Video: `hero.mp4` (H.264, yuv420p, crf 16, faststart), `hero.webm` (VP9, crf 24), 1920 x 1080, 30 fps, 540 frames. `poster.png` is the frame at 16 s.

## How it extends across the site

The rule for every page: narrative on the left, the record on the right, one line joining them. Each page is a stretch of the same spine and ends on a node that names the next page.

- Sector pages: the spine carries that sector's rules as entries. The actor is the source ("MoET guidance", with the row id from the regulatory map in mono where the hash sits), and the index tab takes the sector colour. Sectors not yet live show a pale, unwritten line and the label "Coming next".
- How it works: this prototype's section 2 at full length, one screen per step, with the buyer's phone flow as its own short spine (a real sequence, so the stepper is honest).
- What an inspector sees: the page starts where this prototype ends. The pack opens, and each manifest row expands to the entries behind it. The film's fold-and-seal moment can be reused here at full width.
- Security: the spine turns into the access log. Entries are "Who opened which file", role by role, with the entries an agent can never see drawn as a locked row that says "With compliance" and nothing more.
- Pricing: no spine animation. A quiet page, with the line reduced to a single node per plan, read from config.
- Guides: each guide is a spine of rules. Every entry cites its source the way an evidence card carries its hash, so "show the reason" holds for our own writing.
- Sign up: the visitor's own first entries. "Account created", "Compliance officer named", "First link sent" appear on a spine beside the form as each field is completed, so the product's main idea is felt before the first deal.

## Honest weaknesses

- Order is reversed from the product. The brief puts the newest entry at the top of the file spine; here time runs downward because the page scrolls downward. The fold at the end of the film softens this, but a reviewer who knows the console will notice.
- The right column is sparse on desktop. Between entries there are long stretches of bare line. That is the white space the owner asked for, but on a tall monitor steps 1 and 3 can feel empty on the right.
- One layout carries everything. Left narrative, right record is strong for three sections; across a whole site it risks monotony unless some pages break it on purpose (pricing, guides index).
- The ink line is ink (2 px, #15203A), not the product's `line` hairline. It is the single loudest graphic decision on the page and departs from the console, where the spine is quiet.
- Display type is 72 px on desktop and 49 px for section headings, above the 61 px and 39 px in the token scale. Families, colours and radii are from `tokens.css`; these two sizes are not. Hash chips use a 6 px radius, which is also not a token.
- The film is less of a spectacle than a "file assembling" hero: it is cards arriving on a line. Its strength is that it explains the product; its weakness is that the first three seconds look like a plain timeline.
- On a phone the stage height is tied to the viewport so the film sits above the fold; on very short screens (under about 700 px) the root hash card is partly below the fold at the end of the loop.
- The hash flicker and the pulse are the closest things to decoration. They explain "computed" and "chained", but they could be cut without losing the story.
- "Activity report drafted" appears in the hero. It is marked "Officer only", it is a cash activity report and not a suspicious transaction report, and nothing shows an agent or buyer seeing it. Even so, it needs a compliance read before it ships.
- The brief orders the home page sectors first. This prototype goes straight from the hero to how it works, because that is where the concept is proven; sector cards still need a home on the spine.
- Copy has not been through `docs/COPY_REVIEW.md`. Lines that state product behaviour ("A file that no longer matches is refused", "Kept for at least five years", the retention date moving with an inspection or judgment) rest on brief sections 15 and 16 and regulatory map Part A. "Source of funds received" describes receipt, not verification.
- Demo figures inside the drawings (times, hashes, the 9 Dec 2026 export date) are invented demo data, not statistics.
- Not tested: Safari and Firefox rendering, real touch scrolling, screen reader output beyond the labels written. Widths between 900 and 1279 px were checked once at 1100 px only.
- Scroll-linked ink is driven by a scroll listener, not CSS scroll timelines, so it can trail by a frame on slow devices.
