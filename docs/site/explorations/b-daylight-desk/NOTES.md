# b-daylight-desk: files in daylight

Open `index.html` in a browser. Everything is in that one file; fonts load from `fonts/`.

## The idea

Compliance work is files, so the hero is a desk seen from above: a pile of file cards with coloured index tabs on a pale surface, white paper in daylight. One file slides forward and opens into the real product (checklist, progress ring, risk meter, status pill), a report draft follows it out of the pile, and a record line draws down from the checks and collects one entry per event. The three beats are the three sentences of the headline: checked, drafted, kept.

## What is in the prototype

- Navigation bar with the logo lockup (inlined from `apps/compliance/public/brand/logo-lockup.svg`), a hairline that appears on scroll, and a working menu on phones.
- Hero: headline, subline, "Start free", "Book a walkthrough", one line on who decides, and the hero film on the desk. A pause button and three act markers (Checked, Drafted, Kept) sit under the film.
- Section 2, sectors: one large real estate file listing what the pack checks, and three smaller files stepped inward for the sectors labelled "Coming next". One sector colour per card.
- Section 3, how it works: three numbered steps on a mist panel, tied together by a rail that fills as you scroll. Each step has a product vignette drawn in code: the deal card with the buyer's phone screen, the buyer file with its spine, the decision card with its toast.
- A short footer line that says what would follow.

## The film

18 seconds, loops. Every frame is a pure function of time (`render(t)` in the script), so it is identical on every run and sharp at any size. Nothing is a video or an image on the page.

- `index.html?t=12.4` freezes the film at 12.4 s. `window.__seek(t)` does the same from the console.
- `index.html?film` is the 16:9 composition used for the encoder (no navigation, no controls).
- `index.html?static` shows every scroll reveal at once, for full-page screenshots.

Easings: "out" is the token `--ease-out`, cubic-bezier(0.22, 1, 0.36, 1). "in-out" is cubic-bezier(0.65, 0, 0.35, 1), used only for things that travel. Fades are linear.

| Time (s) | What happens | Easing |
|---|---|---|
| 0.00 to 0.45 | Rest. Five files in a pile, tabs down. | |
| 0.45 to 1.70 | Tabs rise from back to front, 0.14 s apart, 0.7 s each: Real estate, Seller, Payments, Report draft, Buyer file. | out |
| 1.90 to 3.20 | The pile recedes to the top corner (scale 1 to 0.56). The buyer file slides forward and resizes into the open file. | in-out |
| 2.70 to 3.60 | The file's contents arrive: status pill "In progress", ring, checklist, risk meter. | out |
| 3.70 to 5.95 | Four checks tick, 0.6 s apart, 0.45 s each: identity, owners, source of funds, screening. The ring fills to 4/4. | out |
| 5.30 to 6.60 | The record line draws down from the ring, through the file's lower edge. It is cobalt while it draws, then settles to the hairline colour. | in-out, then linear |
| 6.00 to 6.70 | Risk meter fills "Low"; two reasons appear. | out |
| 6.30 to 6.80 | First entry joins the record: "Screening run, no match", with time, actor and hash. | out |
| 6.70 to 7.90 | The report draft slides out of the pile and opens. | in-out |
| 7.80 to 9.80 | The draft writes itself: two rows wipe in left to right (0.6 s each), then "Draft ready for review", then "Only your officer sees this draft." | out |
| 9.50 to 10.00 | Second entry joins at the top and pushes the first down one slot. | out |
| 12.00 to 12.50 | Third entry: "Decision recorded: cleared", by "Sara Demo, compliance officer". | out |
| 12.50 to 12.74 | The status pill changes from "In progress" to "Cleared" (240 ms, the product's own status timing). | linear |
| 12.90 to 13.60 | The "Record kept, at least five years" card arrives. | out |
| 13.60 to 15.20 | Hold. This frame (14.2 s) is the poster and the reduced-motion state. | |
| 15.20 to 15.90 | Entries and the kept card fade, the line retracts upward. | linear, in-out |
| 15.40 to 16.40 | The report draft closes and returns to its place in the pile. | in-out |
| 16.35 to 17.50 | The buyer file closes, the pile comes back to the centre. | in-out |
| 17.30 to 17.90 | Tabs lower. Frame 18.0 equals frame 0. | in-out |

The pill only turns to "Cleared" after the officer's entry lands. That order is the product's first rule (the software recommends, a named officer decides) shown as motion.

On phones the film uses a second composition of the same timeline: the buyer file folds to its header when the report arrives, so the whole record fits in one column.

Depth comes from scale and overlap only. There are no shadows in the hero. The one shadow on the page is the token `--shadow-floating`, on the "Decision recorded" toast, which is a floating layer.

`prefers-reduced-motion`: the film shows the hold frame and does not run, the pause button is hidden, scroll reveals are instant, the rail is drawn full.

## Video files

- `hero.mp4`: H.264, yuv420p, 1920 x 1080, 60 fps, crf 16, faststart. 18 s, loops cleanly.
- `hero.webm`: VP9, same frames.
- `poster.png`: the hold frame, 1920 x 1080.
- Captured by seeking the page frame by frame (1,080 frames), not by screen recording.

## How the concept extends

- Sector pages: the same desk, with that sector's tab colour and its own pile. The film's middle beat changes per sector (the real estate activity report here, supplier checks for refiners later). One sector colour per page.
- How it works: the rail from section 3 becomes the page. Each step gets a full-width desk and a short scroll-driven scene cut from the hero film (send link, checks, decision).
- What an inspector sees: the record line becomes the hero. One long file spine fills as you scroll, and at the end the entries gather into a single card: the inspection pack, with "Export inspection pack" as the only button.
- Security: the pile closed, tabs down. Quiet cards, one question each (where data lives, who can see what, what is never shown to agents or buyers). Hashes in mono carry the visual interest.
- Pricing: three files side by side with tabs as plan names, read from config. No animation beyond the tab rise.
- Guides: each guide is a file with a tab naming the rule and a source line under the title. The index is the desk with many tabs showing.
- Sign up: the first frame of the film with one file forward and empty. The form fills the file; the tab takes the brokerage's name as it is typed.

## Decisions that depart from the brief, and why

- Hero type is 64 px at 1440 wide, against the 61 px display token. It scales with the viewport (4.45vw) so the three sentences always sit one per line. Section headings are 49 px, the token's figure size.
- The hero is split 6 and 6 columns, not 7 and 5, because the film needs the width to keep product text at its real size.
- Buttons are 52 px tall with the 12 px radius token.
- The desk uses a soft white wash in its top corner. The brief's "no gradients" rule is for product illustration; the owner's note allows soft light on the marketing site. It can be removed without loss.

## Facts used in copy, and where they come from

- "Compliance for UAE real estate brokers, built on the rules the Ministry enforces": brief 7.5.
- Customers and anyone acting for them identified; owners traced at 25% or more through every layer; source of funds verified in every property transaction; screening against the UAE and UN lists before the deal; activity report for cash of AED 55,000 or more or any virtual asset; records kept at least five years; the officer decides: REGULATORY_MAP Part A and CLAUDE.md rule 1.
- All names and figures in the drawn UI are demo data and contain "Demo". Hashes and times are made up for the drawing.
- The report draft appears only in the officer's console, and says so on the card. Nothing shows an agent or buyer seeing a report.

## Weaknesses, honestly

- It is a split hero. It is well made, but the layout itself is familiar. A centred hero with the desk full width would be bolder and would let the headline go larger.
- The first eight seconds leave the lower half of the desk nearly empty on desktop. It reads as calm to me; it may read as unfinished to someone else.
- The pile at rest is plain: five white cards and five tabs. The first second of the film is its weakest frame, and it is what a slow connection shows first.
- "Depth through scale and overlap only" means white cards on a pale desk with hairlines. On a poor laptop screen the mist and white are close, and the layering can flatten.
- The report draft sits in the pile before anything has been drafted. It is a film convenience, not how the product behaves.
- On phones the desk is about 720 px tall, so the film cannot be seen with the headline in one screen.
- The phone composition folds the buyer file, so the checklist is not visible in the final frame there.
- Sections 2 and 3 use reveal-on-enter, not true scroll-driven scenes. Only the rail follows the scroll.
- The sector illustration (folder tabs as a skyline) is the least resolved graphic on the page.
- Navigation links other than the two built sections point at placeholders. "Sign in", "Start free" and "Book a walkthrough" go nowhere.
- The nav has no blur or translucency by design, so content cuts hard under it on scroll.
- Not tested in Safari or Firefox. `text-wrap: balance` and `clip-path` insets are used; both degrade safely but wraps may differ.
- The film runs on requestAnimationFrame and sets inline styles on about thirty elements per frame. It is light, but it is not compositor-only, so a busy main thread will show.
- The mp4 has no audio track and no captions; the page carries a text description of the film for screen readers instead.
