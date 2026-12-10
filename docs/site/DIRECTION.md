> Superseded for the build on 9 December 2026 by [`docs/site/v2/DIRECTION.md`](v2/DIRECTION.md) (reference: `docs/site/v2/reference/index.html`). Kept for history; routes and the copy of pages v2 does not restate are still read from here where v2 points to it.

# identlayer.com: design direction

9 December 2026. This is the document the build team follows. The pixel reference is `docs/site/reference/` (open `index.html` directly; `?t=12` freezes the film, `?film=1` is the video composition, `?static` turns the entrance off). Why this direction was chosen is in `docs/site/DECISION.md`.

Where this document and the reference disagree, the reference wins for the hero, nav, statement, sectors, journey and closing sections at 1440 and 390, and this document wins for everything else.

## 1. The idea

**The file assembles.** identlayer's product is a file: every deal, buyer and report is a card with an index tab that someone may one day have to show a regulator. So the site shows files being made. On the home page a buyer file fills in while you watch: identity, owners, source of funds, screening. A named officer records the decision. A cash payment causes a report to be drafted. Every step lands on the file spine, and one hash seals the record. Each later page takes one of those objects and enlarges it: the ownership tree, the report draft, the inspection pack. Nothing on the site is a picture of something else. It is the product, drawn in code, at rest on white paper in daylight.

Three adjectives govern every decision:

1. **Plain.** One idea per screen, one sentence per idea, words a broker uses. If a section needs a second paragraph to make sense, the graphic is wrong.
2. **Exact.** Every graphic is a real product component with believable demo data. Every factual line has a source. Every spacing value is a token.
3. **Unhurried.** A great deal of white space, large type, slow and short motion that moves only when it explains something. Nothing bounces, glows or competes.

A test for any new section: cover the text. If the graphic alone does not say what the product does there, redo the graphic.

## 2. Type

Family: Readex Pro variable for everything; IBM Plex Mono for identifiers, hashes and amounts only. Both self-hosted with `next/font/local` from the `@fontsource` packages already in `node_modules`, Latin subset, `font-display: swap`. Preload Readex Pro only.

The marketing scale is the product scale (ratio 1.25) with two more steps on top. **76 and 95 are new and must be added to `packages/ui/tokens.css` as `--text-display-xl` and `--text-display-2xl` before the build uses them.** Everything else already exists.

| Role | Token | Size | Weight | Line height | Tracking | Used for |
|---|---|---|---|---|---|---|
| Hero display, wide | `--text-display-2xl` (new) | 95 | 600 | 1.05 | -0.025em | Home h1 at 1680 px wide and 1000 px tall or more |
| Hero display | `--text-display-xl` (new) | 76 | 600 | 1.05 | -0.025em | Home h1 from 1200 px; closing headline |
| Display | `--text-display` | 61 | 600 | 1.05 | -0.02em | Page h1 on inner pages; home h1 from 840 to 1199 px |
| Section heading | `--text-figure` | 49 | 600 | 1.1 | -0.02em | Section h2 on desktop; statement |
| Page | `--text-page` | 39 | 600 | 1.15 | -0.015em | Section h2 on tablet; guide h1 |
| Section | `--text-section` | 25 | 600 | 1.25 | 0 | Card titles in large cards; h3 |
| Lead | `--text-card` | 20 | 400 | 1.5 | 0 | Hero subline, section lead paragraphs |
| Body | `--text-body` | 16 | 400 | 1.6 | 0 | Paragraphs |
| Label | `--text-label` | 14 | 500 | 1.4 | 0 | Nav, buttons (small), captions under graphics |
| Caption | `--text-caption` | 12 | 500 | 1.4 | 0 | Tabs, hashes, fine print inside graphics |

Rules:

- Phones: home h1 is `clamp(28px, 8.55vw, 39px)`, so "Every report drafted." always fits on one line at 320 to 460 px. Section h2 is 32 on phones (the one size between tokens; it is 39 scaled by 0.82 and is used nowhere else).
- The three sentences of the headline are three lines at every width. Never let one wrap.
- Sentence case everywhere. No all-caps, no eyebrow text over headings, no single coloured word in a headline. The statement section sets its second sentence in `ink-3`; that is the only two-tone heading on the site and it is used once.
- Paragraphs never exceed `--measure` (30em, about 68 characters). Headings use `text-wrap: balance`, paragraphs `text-wrap: pretty`.
- Inside product graphics, type sizes are the product's own (20, 16, 14, 12). Never scale text inside a graphic below 11 px on screen: change the composition instead (see the camera rule in section 7).
- Numbers in graphics use tabular figures. Amounts and hashes are mono.

## 3. Grid, rhythm and space

- 12 columns, `--gutter` 24, content `--content-max` 1280, page padding `--page-pad` (48, 32 at 1023 and under, 20 at 639 and under).
- Reading pages (guides, legal, security text) use `--reading-max` 680 in a single centred column.
- Space steps are the tokens only: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128. One composite is allowed on marketing pages: 160 (128 + 32) for the top of a major section on desktop.

Section rhythm, desktop / tablet / phone:

| Place | Space |
|---|---|
| Nav to hero headline | 56 / 56 / 24 |
| Headline to subline | 24 / 24 / 16 |
| Subline to buttons | 32 / 32 / 24 |
| Buttons to stage | 64 / 64 / 40 |
| Major section, top and bottom | 160 and 128 / 96 / 80 |
| Section heading to its content | 80 or 96 / 56 or 64 / 40 or 56 |
| Between cards | 24 across; 40 down when the cards have tabs (the tab needs air) |
| Inside index cards | 28 to 32 / 24 on phones |
| Closing section | 160 and 144 / 96 |

Layout rules:

- The home hero is centred: headline, subline, buttons, then the stage across all 12 columns. The brief's 7 and 5 split is replaced on the home page by owner direction of 9 December; inner pages do use 7 and 5 (text left, graphic right).
- Never four equal tiles. Use 7 + 5, 8 + 4 or 6 + 3 + 3. The sector section is 7 + 5 with three cards stacked in the 5.
- Section backgrounds alternate between `canvas` and `mist`, and only where the content changes kind (words on canvas, product on mist). No borders between sections. The nav hairline and the footer hairline are the only full-width lines.
- Logical properties only (`margin-inline-start`, `inset-inline-end`), as in the product.

## 4. Image and graphic rules

- No photographs, no people, no 3D, no stock or generated imagery, no screenshots of the app. Every picture is HTML, CSS and inline SVG built from `packages/ui` components or copies of them.
- Colour comes from `tokens.css` and means what it means in the product: lagoon is real estate, saffron precious metals, iris corporate services, rose auditors, cobalt is actions and "in progress" and files with no sector, green is cleared, orange is on hold, red is declined. Never use a sector or status colour as decoration.
- **Soft light, allowed in two places only.** (1) A stage: a `mist` surface with a white radial highlight at top centre and two faint tints in the bottom corners (`lagoon-50` and `cobalt-50`, each fading to nothing inside 45% of the stage). (2) Nothing else. No gradient on text, buttons, cards or page backgrounds. No blur, no translucent panels.
- One shadow: `--shadow-floating`, on floating layers only (the decision card while it is raised, toasts, the mobile menu sheet). Cards have a 1 px `line` border and no shadow.
- Radii by role, from tokens: index cards 20, summary cards and stages 24, decision cards 20, row cards 14, evidence cards 12, tabs 10, floating layers 16. Buttons use 10.
- The index tab is drawn exactly as in the product: 22 high, 24 in from the leading edge, rising 13 above the card's top edge, `100` shade fill, `700` shade label at 12/500.
- Status is always icon plus label. "Coming next" is a clock icon plus the words in `ink-2`; it is not a status pill, because it is not a product status.
- All demo data is fake and says so: Demo Holdings Ltd, Demo Offshore Ltd, Demo Owner One, Demo Owner Two, Demo Seller, Demo Agent, Sara Demo, Demo Realty; identifiers start `DEMO-`. The one property is "Marina Gate 2, unit 1804", freehold sale, AED 3,450,000: bank transfer AED 3,390,000 and cash AED 60,000. Use this one deal everywhere so the site tells one story.
- Any view that shows a report, a risk reason, a match or a decision is captioned as the officer's view ("What your compliance officer sees"). Agent and buyer views never show them. No graphic anywhere shows or names a suspicious transaction report; the only report drawn is the Real Estate Activity Report, which is a threshold report.
- Icons: Lucide, 1.75 stroke, 20 px in UI, 16 px (`ICON_SIZE.inline`) beside dense text such as a pill; no other size (`apps/compliance/src/test/icons.test.ts`, polish pass).
- Before finishing any section, remove one element.

## 5. Motion system

Motion exists to show cause and effect in the product. If a movement does not show one thing causing another, it is an entrance, and entrances are small and happen once.

### Easings and durations

| Name | Curve | Use |
|---|---|---|
| `--ease-out` | cubic-bezier(.22, 1, .36, 1) | Everything that arrives or settles |
| in-out | cubic-bezier(.65, 0, .35, 1) | Things that travel from one resting place to another; things that leave |
| linear | | Scans, drawn lines, typed hashes, progress bars |

| What | Duration |
|---|---|
| Hover and press colour or border changes | 160 ms |
| Status pill change | 240 ms (`--motion-status`, as in the product) |
| Spine entry sliding in; older entries stepping down | 200 to 320 ms (`--motion-spine` in the product is 200; the film uses 320 so it reads at video size) |
| Check mark drawing | 450 to 600 ms (`--motion-check`) |
| Card or window entering | 450 to 600 ms, 18 px rise plus fade |
| Tab rising out of its card | 550 to 700 ms, starts 200 to 300 ms after its card |
| Section reveal on scroll | 700 ms, 20 px rise plus fade, stagger 80 to 90 ms, at most four items staggered |
| Hero entrance | lines 700 ms each at 0, 70, 140 ms; subline at 260; buttons at 340; stage 900 ms at 420 (40 px rise, scale .97 to 1) |
| Nothing | longer than 900 ms, except the film's linear scans and the typed hash (1.2 s) |

### Entrance choreography

- Hero: as in the table. Runs once per page load, CSS only, so it works before JavaScript loads.
- Sections: elements with the reveal class rise once when 25% visible (root margin -8% at the bottom). Text first, graphic 90 ms later. Never re-run on scroll up.
- Index cards anywhere on the site arrive the same way: card rises, then its tab rises out of it. This is the site's signature and it is the only flourish.

### Scroll-linked behaviour

Only three things are tied to scroll position:

1. **The stage grows.** Over the first 320 px of scroll the hero stage scales from 1 to 1.03 (ease-out), from its top centre. Desktop only.
2. **The journey** ("How it works" on the home page): a pinned stage, 620 x 600, on the right; three text chapters scroll past on the left, each `100vh` tall. One set of cards is interpolated between four layouts (arriving, deal, report draft, inspection pack). Each state holds for the first 22% and last 22% of the gap and travels in the middle 56% with in-out easing. Cards that leave fade in the first 45% of the move; cards that arrive fade in the last 55%. Chapter text is at 25% opacity until it is the active one. Under 900 px the stage pins to the top under the nav and the chapters scroll beneath it.
3. **The nav** compresses (section 6).

No parallax. No scroll-jacking: the page always moves at the speed of the user's scroll. No horizontal scroll sections.

### Hover and press

| Element | Hover | Press | Focus |
|---|---|---|---|
| Primary button | `cobalt-600` to `cobalt-700`, 160 ms | scale .98, 80 ms | 2 px `cobalt-500` ring, 2 px offset |
| Quiet button | inset border `line` to `ink-3` | border `ink-2`, scale .98 | same ring |
| Text link | underline thickens from 1 px to 2 px | colour `cobalt-700` to `ink` | same ring |
| Arrow link ("See the real estate pack") | arrow moves 4 px along the inline axis, 200 ms | none | same ring |
| Linked index card | border `line` to `ink-3`; no lift, no shadow | border `ink-2` | 2 px `cobalt-500` outline on the card |
| Nav link | `ink-2` to `ink` | none | same ring |
| Film pause button | border `line` to `ink-3`, icon `ink-2` to `ink` | scale .96 | same ring |

Cards that are not links do not react to hover.

### Reduced motion

With `prefers-reduced-motion: reduce`:

- Hero entrance, section reveals, tab rises and the stage scale are off; everything is in its final place at first paint.
- The film does not play. It shows its final frame (18.6 s): file cleared, report drafted, spine folded and sealed. The pause button is hidden. On narrow screens the three columns are stacked in full, in the order file, report, record, so nothing is hidden behind the camera.
- The journey snaps between states at the midpoint of each gap, with no travel.
- Smooth scrolling is off. Colour and border changes on hover stay (they are not motion).

Other rules: the film pauses when less than 15% of it is on screen and when the tab is hidden. It has a visible pause control (WCAG 2.2.2) because it runs longer than five seconds.

## 6. Navigation

Contents, left to right: logo lockup (28 px box height, links home); Real estate; How it works; What an inspector sees; Security; Pricing; Guides; then at the trailing end Sign in (text link) and Start free (small primary button, 40 high).

Behaviour:

- Sticky at the top, solid `canvas`. No blur, no translucency.
- At the top of the page it is 72 high with no border. After 8 px of scroll it becomes 56 high over 240 ms (ease-out) and gains a 1 px `line` hairline over 200 ms. It never hides: a compliance officer comparing sections should always have it.
- The current page's link is `ink`; others `ink-2`. No underline or pill marker.
- "Real estate" goes straight to the built sector's page. The other three sectors are reached from the home sector section and the footer, so the nav never advertises something that is not built. When a second sector is built, the item becomes "Sectors" with a floating menu (radius 16, the one shadow) listing the four with their tab colours.
- Under 1024 px: logo, Start free and a menu button (44 px target). The menu opens a full-height sheet from the top on `canvas`: the six links at 25/600 with 24 between them, a hairline, then Sign in and Book a walkthrough as full-width buttons. The sheet fades and rises 12 px in 240 ms; focus is trapped; Escape and the same button close it; the page behind does not scroll.
- Skip link "Skip to content" is the first focusable element.

Footer: logo; four columns (Product: Real estate, How it works, What an inspector sees, Security, Pricing. Sectors: the four. Learn: Guides, About, Contact. Legal: Privacy, Terms, Status); one line: "identlayer is software. It does not give legal advice, and it does not replace your compliance officer." No social icons until accounts exist.

## 7. The hero film

### What it is

A 20 second loop showing one buyer file from first link to sealed record, in three chapters named for the headline: Checked, Drafted, Kept. It is drawn at 1060 x 512 in three columns:

- **Left, 268 wide:** three index cards stacked: the deal (lagoon tab "Real estate"), its payments (lagoon tab "Payments"), the report draft (cobalt tab "Report draft").
- **Centre, 440 wide, at x 290:** the buyer file (lagoon tab "Buyer file"): name and status pill, progress ring with four checks, and a "window" 204 high where each check is shown.
- **Right, 308 wide, at x 752:** the file spine, newest entry on top.

It sits on the stage (section 4). Under the stage's film: at the leading side the caption "What your compliance officer sees. Demo data."; at the trailing side the three-part legend and a pause button.

### Storyboard

Times in seconds. "Rise" means 18 px up plus fade with ease-out.

| Time | Chapter | On screen | Copy on screen |
|---|---|---|---|
| 0.0 to 0.9 | | Stage is empty mist. Deal card rises (0.15) and its tab rises out of it (0.45). Buyer file rises (0.1) with its tab (0.4): ring at 0 of 4, four hollow circles, pill "In progress" with a slowly turning loader. Spine line draws downward (0.3 to 1.2). First spine entry slides in (0.7). | Deal: "Marina Gate 2, unit 1804", "Freehold sale, AED 3,450,000", Buyer "Demo Holdings Ltd", Seller "Demo Seller", Agent "Demo Agent". File: "Demo Holdings Ltd", "Marina Gate 2, unit 1804". Spine: "10:24 Demo Agent / Buyer link sent / 5d02e8b1" |
| 0.9 to 2.65 | Checked | Window 1. Two document cards rise (1.12, 1.26). A cobalt scan line sweeps down each (linear, 0.68 s). A green check lands on each (2.05, 2.25). At 2.4 the first check mark draws in the list, "Checked" slides in beside it, the first quarter of the ring closes (0.7 s in-out), the ring number becomes 1. Spine entry at 2.5. | Window caption: "Identity: documents read and checked". Cards: "Trade licence DEMO-TL-481207", "Passport DEMO-P7731942". Spine: "10:31 identlayer / Identity checked / 4c1e9a07" |
| 2.8 to 5.05 | Checked | Window 2. The ownership tree draws: company node (3.0), line down (3.28), holding company node (3.5), line down and across (3.78 to 4.33, linear), two person nodes in cobalt (4.18, 4.3). Tick at 4.7, ring to 2. Spine entry at 4.8. | "Owners: traced to the people behind the company". Nodes: "Demo Holdings Ltd", "Demo Offshore Ltd 100%", "Demo Owner One 60%", "Demo Owner Two 40%". List: "Traced, 2 of 2". Spine: "10:33 identlayer / Owners traced, 2 of 2 / b07d52e1" |
| 5.2 to 6.95 | Checked | Window 3. Two payment rows rise (5.4, 5.58), then the total with a green check (5.88, 6.15). Tick at 6.4, ring to 3. Spine entry at 6.5. At the same moment the Payments card rises in the left column (6.5) and its tab rises (6.75): the payments have joined the deal. | "Source of funds: how this purchase is paid". "Bank transfer AED 3,390,000", "Cash AED 60,000", "Purchase price AED 3,450,000". List: "Received". Spine: "10:36 Buyer, by link / Source of funds received / 9f3a6c44" |
| 7.1 to 8.95 | Checked | Window 4. Three list rows; a cobalt sweep crosses each in turn (7.38, 7.58, 7.78; 0.52 s linear) and leaves "No match" with a green check (7.82, 8.02, 8.22). Tick at 8.45, ring to 4. Spine entry at 8.55. At 9.05 the ring number is replaced by a drawn check. | "Screening: sanctions and watch lists". "UN consolidated list", "UAE terrorist lists", "Politically exposed persons", each "No match". Spine: "10:37 identlayer / Screening run, no match / e2085b9d" |
| 9.1 to 9.9 | Checked | Window 5. Risk meter: the Low segment fills green (9.4, 0.45 s). Three reasons rise as links (9.5, 9.6, 9.7). | "Risk, with the reasons behind it". "Low / Medium / High". "Why": "Owners traced, 2 of 2", "No match on any list", "Paid mostly by bank transfer" |
| 9.9 to 11.35 | Checked | The decision card (cobalt-50, radius 20, the one shadow) rises 28 px over the lower half of the file. A focus halo appears on "Record decision" (10.55). The button is pressed (11.07: scale .95, darker, 120 ms down, 220 ms up). The card sinks and fades (11.35, 240 ms). | "Is Demo Holdings Ltd cleared to buy?" "All four checks are complete and the risk is low. The recommendation is to clear. You decide, and your decision is recorded with your name." Buttons: "Record decision", "Ask for documents" |
| 11.47 to 12.3 | Checked | The pill cross-fades from "In progress" to "Cleared" in 240 ms. The decision entry slides into the top of the spine with a filled green dot (11.5). A toast rises under the file (11.75) and leaves at 13.3. First legend bar is full at 11.7. | Pill: "Cleared". Spine: "10:42 Sara Demo, officer / Decision recorded: cleared / 71ac0f3e". Toast: "Decision recorded" |
| 12.3 to 14.9 | Drafted | In the Payments card the cash row gains a cobalt-50 highlight and the card a 2 px cobalt-500 outline (12.3, 0.4 s in-out): this payment is the cause. The Report draft card rises beneath it (12.75), tab at 13.0. Its two fields start as mist bars and resolve to text (13.35, 13.7). A pill and a note rise (14.3). Spine entry at 14.5. The outline fades at 15.2. | "Real Estate Activity Report". "Why it is due: Cash of AED 55,000 or more". "Cash received: AED 60,000". Pill: "Draft ready for review". Note: "Only your officer sees this draft." Spine: "10:44 identlayer, officer only / Activity report drafted / 0d5e72c9" |
| 15.5 to 18.3 | Kept | The spine folds (15.5, 0.7 s in-out): each entry shrinks from 64 to 34 high, keeping its title and hash and dropping its time line, so all seven fit. A cobalt-50 seal card rises under them (16.1). A 64-character hash types across three lines, 1.2 s linear, placeholders at 22% opacity ahead of the cursor (16.5 to 17.7). Every entry's hash chip turns cobalt (17.75). "7 entries match" slides in with a check (17.9). | Seal: "Record hash", "9f2c41e7 a05b6d38 c1e47f92 / 0b3ad615 5e08c7f2 4d91b36a / 8207fe5c 13d49a6b", "7 entries match", "Change one entry and this no longer matches." |
| 18.3 to 19.2 | | Hold. 18.6 is the poster and the reduced-motion frame. | |
| 19.2 to 20.0 | | Everything fades and sinks 14 px (0.7 s in-out); legend bars empty. Loop. | |

Legend: three bars, 112 wide, labelled "Checked", "Drafted", "Kept". Each fills linearly across its chapter (0.9 to 11.7, 12.3 to 14.9, 15.5 to 18.3) and its label turns from `ink-3` to `ink` when it starts.

Narrow screens (under 1024 px): the film is one column wide (up to 440) and a camera pans between the three columns with in-out easing: the buyer file from 0 to 12.1; the left column from 12.1 (0.8 s pan) for Drafted; across the file to the spine from 15.3 (0.9 s pan) for Kept. Type stays at product sizes. On phones the deal card drops its three party rows to save height.

### How it is built

- One client component, `HeroFilm`, in the marketing route. Markup is real `packages/ui` components where they exist (index card, status pill, progress ring, risk meter, evidence card, decision card), with a `film` prop or wrapper that lets styles read CSS custom properties.
- **The whole film is one pure function of time.** `frame(t)` sets about seventy CSS custom properties on the film root (`--in`, `--fold`, `--seal`, per-entry `--e` and `--pos`, and so on) and three text values (ring number, typed hash, legend state). CSS turns the variables into opacity and transform only. No CSS transitions or keyframes inside the film, no timers, no state machine. This is what makes every still, every video frame and the reduced-motion frame exact and repeatable. Copy `frame()` and its helpers `r(t, start, duration, easing)` and `bez()` from the reference.
- A `requestAnimationFrame` loop calls `frame((now - t0) / 1000 % 20)`. It runs only while the film is at least 15% in view and the document is visible.
- Scale: the film is laid out at 1060 x 512 and scaled to the stage's inner width, clamped between .8 and 1.1. The reference uses CSS `zoom`; in production use `transform: scale()` on a wrapper with an explicit height, which behaves the same in every browser.
- Controls for QA, to be kept in production behind the query string: `?t=12.4` freezes a frame; `window.seekFilm(t)`; `?film=1` renders only the stage at 1920 x 1080.
- The film is `role="img"` with one `aria-label` that tells the whole story in words; everything inside is `aria-hidden`. The pause button is a real button with `aria-pressed`.
- Only `opacity`, `transform` and `clip-path` are animated, plus five height or padding values during the spine fold (seven small elements, 0.7 s). No layout work outside the fold.

### Export

Script: `scripts/site/render-hero-film.mjs` (to be written from the method below, which is how the reference files were made).

1. Start the site, open `/?film=1` in Playwright Chromium at 1920 x 1080, device scale factor 1. Wait for `document.fonts.ready`.
2. For `i` from 0 to 1199: `window.seekFilm(i / 60)`, then screenshot to `frames/f%05d.png`. 1,200 frames, 60 fps, 20 s.
3. `ffmpeg -framerate 60 -i frames/f%05d.png -c:v libx264 -pix_fmt yuv420p -crf 16 -preset slow -movflags +faststart -an hero.mp4`
4. `ffmpeg -framerate 60 -i frames/f%05d.png -c:v libvpx-vp9 -pix_fmt yuv420p -crf 28 -b:v 0 -row-mt 1 -an hero.webm`
5. `window.seekFilm(18.6)`, screenshot to `poster.png`.
6. Check: extract frames at 4, 11 and 17 s from both files and compare with `?film=1&t=`.

The video is the stage only: no headline, no logo, no legend. Text baked into video cannot be read by search engines or screen readers and goes soft when scaled.

### Where the video is used and where the live film is used

| Place | What |
|---|---|
| Home hero, all modern browsers | The live coded film. It is sharp at every size, weighs less than the video, reflows for phones and respects reduced motion |
| Home hero before JavaScript runs, and with JavaScript off | The server-rendered final frame (the same markup with the 18.6 s values as inline defaults). No `<video>`, no layout shift |
| Home hero, reduced motion | The final frame, static |
| `<noscript>` | `poster.png` as an `<img>` with the same alt text |
| Email, slides, social posts, the product's sign-up screen, sales walkthroughs | `hero.mp4`, with `hero.webm` first in the source list, `poster.png` as poster, `muted playsinline loop`, and controls |
| Open Graph and other link previews | A still, not the video (section 11) |

## 8. The graphics system

Seven product-true illustrations, drawn once as components in `apps/compliance/src/app/(marketing)/_graphics/` and reused. Each takes a `progress` value from 0 to 1 (so it can be driven by time, by scroll or shown complete) and renders complete when motion is reduced.

1. **Buyer file.** Index card, lagoon tab "Buyer file". Head: name at 20/600, subline at 14, status pill at the trailing side. Body: 88 px progress ring in four cobalt-500 segments on a cobalt-50 track, number and "of 4" inside, becoming a drawn check at 4; a four-row checklist (Identity, Owners, Source of funds, Screening) with a result word at the trailing side of each. Optional window below on mist, radius 12, 204 high, showing one of five panels: documents, ownership tree, payments, screening lists, risk meter with reasons. Progress: checks complete in order.
2. **Ownership tree.** Nodes are 30 px high chips, radius 10: companies on canvas with a `line` border, people on cobalt-50 with cobalt-700 text; each carries its share in mono. Connectors are 1.5 px `ink-3` lines, drawn top down, then across, then down. Large version for the real estate page and the beneficial owner guide: three layers (company, holding company, two people), with one line of caption "25% or more of shares or voting rights, direct or indirect". Progress: lines and nodes draw from the top.
3. **File spine.** A 1.5 px vertical line; evidence cards (radius 12, 64 high) joined to it by a 9 px ring and a 13 px tick. Each card: time in ink, actor in ink-2, title at 14/500, 8-character hash chip in mono at the trailing side. A decision's ring is filled green. Newest on top. Two states: open (64 high) and folded (34 high, title and hash only). Optional seal card under it: cobalt-50, "Record hash", 64 characters in three lines of mono, "n entries match". Progress: entries arrive one at a time; at 1 it folds and seals.
4. **Queue.** For the home "who it is for" row and the real estate page: three row cards (radius 14, 4 px status dot at the leading edge) under the heading "Due today", each with a deal name, one line on what is waiting, a deadline chip and a status pill. Demo rows: "Marina Gate 2, unit 1804: decision needed" (in progress), "Creek Vista, unit 702: report draft ready" (in progress, chip "2 business days" on the hold tint), "Palm Court, villa 11: buyer has not opened the link" (on hold). No row mentions a match or a suspicion. Captioned "What your compliance officer sees". Progress: rows rise in order; one moves from "In progress" to "Cleared" and leaves.
5. **Report draft.** Index card, cobalt tab "Report draft". Title "Real Estate Activity Report", line "Drafted from the file. Waiting for your officer." A four-field grid (Property, Buyer, Cash received, Why it is due); a footer with "Nothing is filed until your officer has reviewed it." and the button "Review draft". Fields begin as mist bars and resolve to text. Small version (two fields, a "Draft ready for review" pill, "Only your officer sees this draft.") is used in the film. Always inside an officer's view.
6. **Inspection pack manifest.** Index card, cobalt tab "Inspection pack", with two card edges peeking above it (a pack is a stack). Left: rows for Deal files, Buyer and seller files, Screening results, Decisions, Reports, Access log; each with a one-line description, a hash chip and a green "Matches" mark with a check. Right: "Record hash" in three lines of mono, "Recomputed before every export. A file that no longer matches is refused.", "Exported by Sara Demo, compliance officer", the date, and the button "Export inspection pack". Progress: rows arrive, each "Matches" lands, then the hash types.
7. **Sector tabs.** Four index cards whose tabs carry the sector colours: lagoon "Real estate", saffron "Precious metals and stones", iris "Corporate services", rose "Auditors and accountants". Used large in the sector section (7 + 5), and as a row of four bare tabs on a hairline (72 x 22 each, rising in sequence) above closing headlines and on the 404 page. The real estate card has a green "Available now" pill; the others have a clock and "Coming next".

Also needed, small: the buyer's phone view for "How it works" step 1 (a 280 px wide card on canvas, brokerage name "Demo Realty" at the top, "Prove who you are", "We ask because the law requires your broker to know who is buying.", a dashed upload tile "Passport photo", the button "Start identity check", a four-step stepper). It shows nothing about screening, risk, decisions or reports.

## 9. Site map

All routes live in `apps/compliance/src/app/(marketing)/`. Copy goes in `apps/compliance/src/messages/en/marketing.json`.

| Route | Page |
|---|---|
| `/` | Home |
| `/real-estate` | Sector: real estate brokers and agents (built) |
| `/sectors/precious-metals-and-stones` | Sector: dealers in precious metals and stones (coming next) |
| `/sectors/corporate-service-providers` | Sector: corporate service providers (coming next) |
| `/sectors/auditors-and-accountants` | Sector: auditors and accountants (coming next) |
| `/how-it-works` | How it works |
| `/inspection` | What an inspector sees |
| `/security` | Security and data handling |
| `/pricing` | Pricing |
| `/guides` | Guides index |
| `/guides/[slug]` | A guide (six at launch) |
| `/about` | About |
| `/contact` | Contact and "Book a walkthrough" |
| `/sign-in`, `/sign-up` | Entry points (exist under `(auth)`) |
| `/privacy`, `/terms` | Legal drafts |
| `not-found` | 404 |
| `/status` | Exists; linked from the footer |

Sector status was read from `packages/core/src/sectors` on 9 December 2026: `ae-real-estate.ts` has `status: 'built'`; `ae-dpms.ts`, `ae-csp.ts` and `ae-auditors.ts` have `status: 'not_built'` with empty rule lists. The site must read status from `builtSectorPacks()` at build time so a page can never say "Available now" for a pack the engine refuses to run.

## 10. Pages: outline and copy

Copy rules (brief, section 17): plain, warm, exact. Sentence case. No em dashes. Say why before asking. Buttons say what happens. No invented numbers, customers, awards, certifications, prices or guarantees. "identlayer" is always lower case, even at the start of a sentence. The Ministry is "the Ministry of Economy and Tourism" on first mention on a page, "the Ministry" after.

Buttons used across the site: **Start free** (to `/sign-up`), **Book a walkthrough** (to `/contact`), **Sign in**.

Source codes after a line (for example RE-030) are rows in `docs/REGULATORY_MAP.md`; they are for the build team and are not printed on marketing pages. Guides do print their sources.

### 10.1 Home

**Hero.** Centred.

- h1: Every buyer checked. / Every report drafted. / Every record kept.
- Subline: Compliance for UAE real estate brokers, built on the rules the Ministry enforces.
- Buttons: Start free. Book a walkthrough.
- Stage: the hero film. Caption: What your compliance officer sees. Demo data. Legend: Checked, Drafted, Kept.

**Statement.** Canvas. Heading across 10 columns, three points in 4 + 4 + 4, each with a 40 px tab-shaped glyph whose mark draws in.

- h2: Compliance work is files. *(in ink-3:)* identlayer builds each one as the work happens, and keeps it ready for the day someone asks to see it.
- The software recommends. A named officer decides. / No buyer is cleared and no report is filed without a recorded decision from your compliance officer.
- Every check points to its rule. / Each step is tied to the UAE rule that requires it, so you can show an inspector why it was done.
- The record is never rewritten. / Every entry on the file spine carries a hash. Nothing is edited or removed, and records are kept for at least five years. (DG-343)

**Sectors.** Canvas. Heading in columns 1 to 7, paragraph in 9 to 12, then graphic 7 (sector tabs).

- h2: Built for real estate first.
- Paragraph: Each sector gets its own pack of rules, and every rule in a pack cites its source. The real estate pack is built. Three more come next.
- Real estate card (lagoon, "Available now"), title: Brokers and agents. Lead: What the pack checks on every sale, and what it drafts when a payment calls for a report.
  - Customers and the people behind them identified. Including anyone acting on a customer's behalf. (RE-015, DG-192)
  - Owners traced to a person. Through every layer, at 25% or more of shares or voting rights. (DG-177, DG-178)
  - Source of funds verified. In every property transaction. (RE-030)
  - Names screened. Against the UAE terrorist lists and the UN consolidated list, before the deal. (RE-026, RE-052)
  - Real Estate Activity Report drafted. For cash of AED 55,000 or more, or any payment in virtual assets. (RE-112, RE-113)
  - Link: See the real estate pack
- Dealers in precious metals and stones (saffron). Customer checks for dealers, and supplier checks for refiners. Coming next.
- Corporate service providers (iris). The same file and the same record, with the rules for your sector. Coming next.
- Auditors and accountants (rose). One pack of rules for the profession, each rule with its source. Coming next.

**How it works.** Mist. The pinned journey. Three numbered steps, because it is a sequence.

- 1, The deal. h2: The file takes its place in the deal. / Buyer, seller and payments sit together. Each party is a file with its own checks, and the deal moves only when your officer has recorded a decision.
- 2, The report. h2: The report is drafted before you ask. / When cash on a freehold sale reaches AED 55,000, a Real Estate Activity Report is due. identlayer drafts it from what is already on file. Your officer reviews it, files it and records the reference. (RE-112)
- 3, The record. h2: Inspection day is one click. / Every check, decision and report folds into one inspection pack, in order, each part carrying its hash. Export it the moment an inspector asks.
- Link under step 3: See how it works, step by step (to `/how-it-works`).

**What an inspector sees.** Canvas. Heading and paragraph in 7 columns, then graphic 6 across 12, then three facts in 4 + 4 + 4.

- h2: On inspection day, one click.
- Paragraph: Export inspection pack gathers every file, decision and entry into one pack. This is the page an inspector reads.
- Append only. / Entries are added, never edited. What happened on a deal stays exactly as it was recorded.
- Kept for at least five years. / The retention date comes from the rule, and moves when an inspection or a court judgment is recorded. (DG-343)
- Reports stay with your officer. / Agents, buyers, sellers and developers see what they need to do their part, and nothing about reports.
- Link: See what an inspector sees

**Security.** Mist. 7 + 5: text left; right, a small "who sees what" table drawn as four row cards (Agent, Compliance officer, Buyer, Developer) with one line each.

- h2: Each person sees only their part.
- Paragraph: Access is decided in the data layer, not only on the screen. An agent sees their own deals. A buyer sees their own steps. Only your compliance officer sees risk, matches, decisions and reports.
- Rows: Agent: their own deals and the people on them. / Compliance officer: everything in your organisation. / Buyer: their own steps, on their own phone. / Developer: buyer files you choose to share, checked before they open.
- Link: Read how we handle data

**Pricing.** Canvas, short, centred, 6 columns.

- h2: Pricing is being finalised.
- Paragraph: We are setting prices with our first brokerages. Tell us how many deals you close in a month and we will give you a straight answer.
- Button: Book a walkthrough

**Guides.** Canvas. Heading, then three guide cards in 6 + 3 + 3 (index cards, cobalt tab "Guide"), each with title, one line and "Source:" line.

- h2: The rules, in plain words.
- Paragraph: Short explainers of what the law asks of a brokerage. Each one names its source.
- Cards: the first three guides from 10.10.
- Link: All guides

**Closing.** Canvas, centred. Row of three bare tabs rising (lagoon-100, cobalt-100, cobalt-50), then:

- h2 (76): Open your first file today.
- Paragraph: Set up your brokerage, send a buyer link, and watch the file build itself.
- Buttons: Start free. Book a walkthrough.

### 10.2 Real estate (`/real-estate`)

1. **Hero**, 7 + 5. Lagoon tab chip "Real estate" above nothing: it is drawn as the tab of the graphic, not as an eyebrow. h1 (61): Compliance for real estate brokers and agents. Subline: Every check the Ministry's guidance asks of a brokerage, run on each deal and kept on one record. Buttons: Start free. Book a walkthrough. Graphic: buyer file (graphic 1), complete, lagoon.
2. **Who supervises you.** Canvas, reading width. h2: Who the rules come from. Paragraph: The Ministry of Economy and Tourism supervises real estate brokers and agents in the mainland and in commercial free zones. Firms in the DIFC answer to the DFSA, and firms in ADGM to the FSRA. identlayer records where your firm is licensed, and the real estate pack follows the Ministry's rules. (DG-001, RE-009)
3. **What is checked on every deal.** Mist. Four blocks alternating text and graphic, each a 5 + 7:
   - h3: Who the customer is. / Customers, the people who own or control them, and anyone acting for them are identified before the deal goes ahead. Graphic: the documents panel. (RE-015, DG-192)
   - h3: Who is behind a company. / A company is traced through every layer to the people who hold 25% or more of its shares or voting rights, or who control it another way. If nobody does, the senior managing official is identified. Graphic: ownership tree, large. (DG-177, DG-178, DG-202)
   - h3: Where the money comes from. / Source of funds is verified in every property transaction. For higher-risk customers and politically exposed persons, source of wealth is added. Graphic: payments panel. (RE-030)
   - h3: Whether a name is on a list. / Customers, owners and related parties are screened against the UAE terrorist lists and the UN Security Council consolidated list before the deal, and again regularly. Graphic: screening panel. (RE-026, RE-052)
4. **When a report is due.** Canvas, 5 + 7, graphic 5 (report draft, officer's view caption). h2: The report is drafted when a payment calls for it. Paragraph: On a freehold sale or purchase, a Real Estate Activity Report is due when a payment includes cash of AED 55,000 or more, in one payment or several; when any part is paid in virtual assets; or when the funds were converted from or to a virtual asset. identlayer drafts the report from the file. Your compliance officer reviews it, files it and records the reference. (RE-112, RE-113, RE-114) Fine line: identlayer never submits a report for you.
5. **Your officer decides.** Mist, 7 + 5, the decision card. h2: The software recommends. Your officer decides. Paragraph: Every buyer gets a risk rating with the reasons behind it, each linked to its evidence. Your compliance officer records the decision under their own name. Until they do, the deal does not move.
6. **Kept.** Canvas, graphic 3 folded and sealed. h2: Kept for at least five years. Paragraph: Records are kept for five years from the latest of these: the end of the relationship, the completion of the transaction, the end of an inspection, or a final court judgment. identlayer works out the date and moves it when one of them changes. (DG-343)
7. **Closing**: as home.

### 10.3 The three other sector pages

One template. Status is truthful: the pack is not built, the page says so in the first screen, and the only action is to ask to be told.

1. **Hero**, 7 + 5. h1 (61): the sector name. Under it, clock icon and "Coming next". Subline (below). Graphic: one large index card with the sector's tab, empty except for four grey checklist rows and the line "This pack is not built yet."
2. **What is true today.** Reading width. h2: Where this stands. Paragraph (below).
3. **Tell me.** Mist. h2: Hear when it is ready. A one-field form (work email, visible label, error text that says how to fix it) and the button "Tell me when it is ready". Consent line: We will email you once, when this pack is available. Nothing else.
4. **Meanwhile.** Link row: See how the real estate pack works. Read the guides.

Copy per page:

- **Dealers in precious metals and stones** (saffron). Subline: The same file, checks and record, with the rules for dealers and refiners. / Where this stands: The pack for dealers in precious metals and stones is the next one we build. It will cover customer checks for dealers and supplier checks for refiners. We do not publish a date, and we will not open it to you until every rule in it cites its source.
- **Corporate service providers** (iris). Subline: The same file, checks and record, with the rules for company service providers. / Where this stands: The pack for corporate service providers comes after precious metals and stones. It is not built yet. We do not publish a date, and we will not open it to you until every rule in it cites its source.
- **Auditors and accountants** (rose). Subline: The same file, checks and record, with the rules for the profession. / Where this stands: The pack for auditors and accountants comes after precious metals and stones. It is not built yet. We do not publish a date, and we will not open it to you until every rule in it cites its source.

No rule, threshold or deadline for these sectors is stated on these pages, because their packs hold none.

### 10.4 How it works (`/how-it-works`)

1. **Hero**, centred. h1 (61): From first link to finished record. Subline: Three steps. A brokerage can set up and send its first buyer link in one sitting. *(No time is promised: the brief's 15 minute target is a goal, not a measured fact.)*
2. **Step 1.** Canvas, 5 + 7. Numbered chip "1". h2: Send a buyer link. Paragraph: Start a deal and send one link. The buyer proves who they are on their own phone, names the people behind any company, and shows where the money comes from. Each step says why it is needed before it asks. Graphic: new deal card with "Send link", beside the buyer's phone view. Captions: What your agent sees. What the buyer sees.
3. **Step 2.** Mist, 7 + 5. "2". h2: The checks run. The record builds. Paragraph: Identity, owners, source of funds and screening run as the buyer finishes each step. Every result joins the file with a time, a name and a hash. Graphic: buyer file with spine (the film's centre and right columns, driven by scroll progress).
4. **Step 3.** Canvas, 5 + 7. "3". h2: Your officer decides. Paragraph: identlayer gives a risk rating and its reasons. Your compliance officer records the decision under their own name. If a payment calls for a report, the draft is waiting for them. Graphic: decision card, then the cleared pill and "Decision recorded" toast. Caption: What your compliance officer sees.
5. **After.** Mist, three facts 4 + 4 + 4: Share with a developer. / With the buyer's consent, send the finished buyer file to the developer. It is checked against its hash before it opens. | Keep watching. / Names are screened again as lists change. | Show an inspector. / Export the inspection pack in one click.
6. **Who does what.** Canvas, a four-row table as row cards: Agent: starts the deal and sends the link. / Buyer: completes their steps on a phone. / identlayer: runs the checks, rates the risk, drafts the report, keeps the record. / Compliance officer: makes every decision and files every report.
7. **Closing**: as home.

### 10.5 What an inspector sees (`/inspection`)

1. **Hero**, centred. h1 (61): What an inspector sees. Subline: One pack, in order, with nothing missing and nothing changed.
2. **The pack.** Mist, graphic 6 across 12 columns, large, rows arriving on scroll.
3. **What is in it.** Canvas, 7 + 5; a six-row list: Deal files: every entry on every deal. / Buyer and seller files: identity, owners, source of funds. / Screening results: each run, each list, each decision on a match. / Decisions: who decided, when, and on what evidence. / Reports: drafts, and the references your officer recorded. / Access log: who opened which file.
4. **Why it can be trusted.** Mist, graphic 3 folded and sealed, 5 + 7. h2: Change one entry and it shows. Paragraph: Every entry carries a hash that ties it to the one before. The pack's hash is recomputed before every export, and a file that no longer matches is refused.
5. **The rest of the programme.** Canvas, four row cards: Business-wide risk assessment: documented, approved by senior management and kept up to date. (DG-152) / Policies: written, approved and shared with staff. / Training: who was trained, on what, and when. (DG-108) / Compliance officer: appointed with the supervisor's prior written approval. (DG-083) Lead line above: The same record holds the documents an inspector asks a firm for.
6. **Three facts**: as home (append only; kept for at least five years; reports stay with your officer).
7. **Closing**: as home.

### 10.6 Security and data handling (`/security`)

Written from `docs/DATA.md`. It states only what is built or decided. Reading width with one graphic.

- h1 (61): Security and data handling. Subline: What we keep, who can see it, and what is not decided yet.
- h2: What we keep and why. / A table in plain words: your firm's details; your team's names and roles; each deal; each party and who owns a company; the result of each identity check and screening; source of funds; payments; risk ratings with reasons; decisions; reports; the record of everything that happened. One line on why for each, taken from `DATA.md`.
- h2: What we do not keep. / Link tokens: only a hash is stored, and the link is shown once. Personal details in logs: logs carry error names only. Card details: these stay with the payment provider.
- h2: Who can see what. / Graphic: the five-row "who sees what" table (Agent; Compliance officer and deputy; Owner; Buyer, seller or company owner with a link; Developer), wording from `DATA.md`. Under it: Agents, buyers, sellers and developers never see reports, matches, risk reasons or the wording of a decision. This is enforced where the data is read, and tested.
- h2: How the record is protected. / Entries are added, never edited. Each one is hashed and chained to the one before. Files and inspection packs are checked against their hash before they are served, and refused if they do not match. Files are private, and opened through links that expire in minutes. Privileged roles sign in with a second factor.
- h2: What is not decided yet. / Where data will be hosted, and which company runs identity checks and where it processes them, are not final. We will name the region and each processor here before we hold any real customer's data. Until then, identlayer runs only with made-up data.
- h2: Questions. / Write to us and a person will answer. Button: Contact us.

No certification, audit, encryption standard, uptime figure or hosting region is claimed anywhere on the site until `DATA.md` records it as decided.

### 10.7 Pricing (`/pricing`)

Prices are not set. The page reads plans from config; while the config holds no prices it renders this:

- h1 (61): Pricing is being finalised.
- Subline: We are setting prices with our first brokerages, and we would rather give you a straight answer than a placeholder.
- Three lines, as row cards: What you would pay for: the platform for your brokerage, and identity checks as you use them. / What we need to know: how many deals you close in a month, and how many people will use it. / What you get back: a price in writing.
- Button: Book a walkthrough. Secondary: Start free.
- Fine line: When prices are set, they will be listed here in full.

No currency amount, discount, "from" price, trial length or plan name appears until the owner sets them. "Start free" stays only if the owner confirms that starting is free; see open point 3 in `DECISION.md`.

### 10.8 Guides index (`/guides`)

- h1 (61): Guides. Subline: What the rules ask of a UAE brokerage, in plain words. Each guide names its source, and none of them is legal advice.
- Six index cards with the cobalt tab "Guide", laid out 6 + 6, 4 + 4 + 4, then one at 8: title, one-line summary, "Source:" line, reading time omitted.
- Fine line at the foot: These guides describe published rules and guidance as we read them on 8 December 2026. Where guidance and the law differ, the law applies.

### 10.9 Guide page template (`/guides/[slug]`)

Reading width. h1 (39). A one-paragraph answer first. Then h2 sections. A "Source" box (evidence card, radius 12) after each claim group: document name, section, and a link to the published document from the Sources table of `REGULATORY_MAP.md`. One graphic per guide from section 8. Foot: "How identlayer handles this" (two sentences), then the fine line above, then Book a walkthrough.

### 10.10 The first six guides

Every claim below is in `REGULATORY_MAP.md` Part A. Guides must quote the row's own words where they state a rule, and must include each "not stated" point exactly as honestly as written here.

1. **Who supervises real estate brokers in the UAE** (`who-supervises-real-estate-brokers`). Summary: The Ministry of Economy and Tourism, in the mainland and commercial free zones. Says: the Ministry supervises brokers and agents there; DIFC firms fall under the DFSA and ADGM firms under the FSRA; a firm must register on goAML, keep the registration active, and its compliance officer registers as the user. Sources: MoET DNFBP Guidelines, March 2026 (DG-001, DG-273, DG-275); MoET Supplemental Guidance for Real Estate Agents and Brokers, 2026 (RE-009); MoET goAML registration guide. Graphic: sector tabs.
2. **Who counts as a beneficial owner** (`beneficial-owners-25-percent`). Summary: Anyone with 25% or more, direct or indirect, or control by other means. Says: look through every layer; if nobody meets the threshold, identify the senior managing official; identify both a nominee and the owner behind them; listed companies are exempt under conditions. Source: MoET DNFBP Guidelines, March 2026 (DG-177, DG-178, DG-202). Graphic: ownership tree.
3. **Source of funds on every property deal** (`source-of-funds`). Summary: It must be verified in every property transaction, not only the risky ones. Says: verification is part of standard checks for real estate; source of wealth is added for higher-risk customers and politically exposed persons. Source: MoET Supplemental Guidance for Real Estate Agents and Brokers, 2026 (RE-030). Graphic: payments panel.
4. **Sanctions screening: which lists, and when** (`sanctions-screening`). Summary: At least the UAE terrorist lists and the UN consolidated list, before the deal and regularly after. Says: screen customers, beneficial owners, relevant parties and transactions; before the relationship or any transaction, then regularly; the guidance gives no fixed frequency; a confirmed match means freezing without delay and without prior notice to the customer, under separate sanctions guidance that these documents do not set out. Sources: MoET Supplemental Guidance for Real Estate Agents and Brokers, 2026 (RE-026, RE-052); MoET DNFBP Guidelines, March 2026 (DG-006, DG-007, DG-243). Graphic: screening panel. This guide states no deadline in days.
5. **The Real Estate Activity Report** (`real-estate-activity-report`). Summary: Due on a freehold sale or purchase when cash reaches AED 55,000, or when virtual assets are involved. Says: cash of AED 55,000 or more, in a single payment or multiple payments; any portion paid in virtual assets, with no minimum; funds converted from or to a virtual asset; the guidance read gives no deadline and does not define when payments count as linked, so the guide says so. Source: MoET Supplemental Guidance for Real Estate Agents and Brokers, 2026 (RE-112, RE-113, RE-114); MoE Circular No. 5 of 2022 is named as the place the timelines should be. Graphic: report draft, officer's view.
6. **How long to keep records** (`record-keeping-five-years`). Summary: At least five years, counted from the latest of several events. Says: five years from the latest of the end of the relationship or closure of the account, completion of an occasional transaction, completion of a supervisory inspection, a final court judgment, or dissolution of a legal person; authorities may extend it. Source: MoET DNFBP Guidelines, March 2026 (DG-343). Graphic: file spine, sealed.

Next guides, when written: appointing a compliance officer (DG-083, DG-085); the business-wide risk assessment (DG-152, DG-009); when checks apply to a one-off transaction of AED 55,000 or more (DG-186).

Not to be written until the sources are read: anything on penalties with amounts, anything saying the sector is rated at a named residual risk (Part A corrects this), anything giving a filing deadline for the Real Estate Activity Report, and anything on tipping off beyond what Part B rows state.

### 10.11 About (`/about`)

Reading width, one graphic (the logo construction: the sheet, the tab, the slot).

- h1 (61): About identlayer.
- Paragraph: identlayer is compliance software for UAE businesses the law requires to check their customers. We started with real estate brokerages.
- h2: Why we built it. / Most compliance today is a consultant's templates in a shared folder. Templates do not run checks, and they do not prove what happened. We replace them with a living record.
- h2: What we believe. / Software should do the work and people should make the decisions. Every rule should cite its source. A record should be impossible to quietly change.
- h2: What the name means. / Every record in identlayer is a file with an index tab. The logo is one of those files, with the person it is about standing behind it.
- h2: Where we are. / The real estate pack is built. Precious metals and stones, corporate service providers, and auditors and accountants come next.
- Button: Book a walkthrough.

No team photos, founder biographies, investor names, customer counts or office addresses until the owner supplies them.

### 10.12 Contact and "Book a walkthrough" (`/contact`)

7 + 5. Left: form. Right: what happens next, as three numbered lines.

- h1 (61): Book a walkthrough.
- Subline: We will show you one deal from first link to inspection pack, on your screen, with made-up data.
- Fields, each with a visible label and an error that says how to fix it: Your name. Work email. Brokerage name. Where your firm is licensed (Mainland; a commercial free zone; DIFC; ADGM; Not sure). About how many deals you close in a month (optional). Anything you want us to cover (optional).
- Why we ask, under the licence field: The rules differ by where a firm is licensed, so we ask before we talk.
- Button: Request a walkthrough. Success: Request sent. A person will reply to you by email.
- Right column: 1. A person reads your note. 2. We agree a time by email. 3. We walk through one deal together. Then: Prefer to write? Email us. *(The address is set by the owner; the page shows none until it exists.)*

No response time is promised and no calendar widget is embedded until the owner chooses one.

### 10.13 Sign in and sign up

These are the `(auth)` pages and keep the product's restraint: no film, no scroll motion. Canvas, one centred column of 440, logo above.

- Sign in. h1 (39): Sign in. Fields: Work email, Password. Button: Sign in. Link: Forgot your password? Foot: New to identlayer? Start free.
- Sign up. h1 (39): Set up your brokerage. Line: You will add your firm, name your compliance officer and send your first buyer link. Fields: Your name, Work email, Brokerage name, Password. Button: Create account. Foot: Already have an account? Sign in. Fine line: By creating an account you agree to the terms and the privacy notice. *(Both linked; both drafts, so sign-up is not opened to the public until they are reviewed.)*
- On desktop, the trailing half of the screen may show one static graphic on mist: the buyer file, complete. It does not animate.

### 10.14 Legal placeholders (`/privacy`, `/terms`)

Reading width. Each begins with a hold-tint summary card (icon plus label, never colour alone):

- Label: Draft. Text: This page is a draft and has not been reviewed by a lawyer. It is not in force. Do not rely on it.

- Privacy. h1 (39): Privacy notice (draft). Headings only, each with one line of plain description taken from `DATA.md`: What we collect. Why we collect it. Who can see it. Where it is processed (not decided yet). How long we keep it. Your choices. How to contact us.
- Terms. h1 (39): Terms of service (draft). Headings only: What identlayer is. What it is not (it is software, not legal advice, and your compliance officer makes every decision). Your account. Your data. Fees (not set yet). Ending the agreement. Contact.

Both pages carry `noindex` until legal review is recorded.

### 10.15 404

Canvas, centred, in the same language as the empty states.

- Graphic: one index card with a cobalt tab reading "Not found", empty, with a hollow ring where the progress ring would be.
- h1 (61): This file is not here.
- Line: The page may have moved, or the link may be mistyped.
- Buttons: Go to the home page. Read the guides.

## 11. SEO and sharing

Titles are sentence case, under 60 characters, and end with "identlayer" after a separator bar. Descriptions are under 155 characters and say something true and specific.

| Page | Title | Description |
|---|---|---|
| Home | Compliance for UAE real estate brokers \| identlayer | Every buyer checked. Every report drafted. Every record kept. Compliance for UAE real estate brokers, built on the rules the Ministry enforces. |
| Real estate | Compliance for real estate brokers and agents \| identlayer | Customer checks, owner tracing, source of funds, sanctions screening and report drafts for UAE brokerages, kept on one record. |
| Precious metals and stones | Dealers in precious metals and stones \| identlayer | The identlayer pack for dealers and refiners is coming next. Ask to hear when it is ready. |
| Corporate service providers | Corporate service providers \| identlayer | The identlayer pack for corporate service providers is not built yet. Ask to hear when it is ready. |
| Auditors and accountants | Auditors and accountants \| identlayer | The identlayer pack for auditors and accountants is not built yet. Ask to hear when it is ready. |
| How it works | How it works \| identlayer | Send a buyer link, let the checks run, and have your compliance officer decide. Three steps, one record. |
| What an inspector sees | What an inspector sees \| identlayer | One inspection pack with every file, decision and entry, in order and checked against its hash. |
| Security | Security and data handling \| identlayer | What identlayer keeps, who can see it, how the record is protected, and what is not decided yet. |
| Pricing | Pricing \| identlayer | Pricing is being finalised. Tell us about your brokerage and we will give you a price in writing. |
| Guides | Guides to UAE compliance rules for brokers \| identlayer | Plain explainers of what the rules ask of a UAE brokerage. Each guide names its source. |
| Guide | [Guide title] \| identlayer | The guide's one-line summary. |
| About | About \| identlayer | identlayer is compliance software for UAE businesses the law requires to check their customers, starting with real estate brokerages. |
| Contact | Book a walkthrough \| identlayer | See one deal from first link to inspection pack, with made-up data. |

Technical:

- `lang="en"`, `dir="ltr"`. One h1 per page; headings in order. Canonical URL on every page. `metadataBase` set to `https://identlayer.com`.
- `sitemap.ts` lists every route in section 9 except `/sign-in`, `/sign-up`, `/privacy`, `/terms` (until reviewed), `/status` and the 404. Coming-next sector pages are included: they are honest pages. `robots.ts` allows everything public and disallows `/app`, `/console`, `/admin`, `/desk`, `/developer`, `/dev`, `/design`, `/api` and `/l` (buyer links).
- Buyer link pages (`/l/...`) carry `noindex, nofollow` and are never in the sitemap.

Open Graph image, 1200 x 630, generated with `next/og` from the same tokens (no screenshot):

- `canvas` background. Logo lockup top left at 40 px box height, 64 from the edges.
- Left, in columns 1 to 7: the page's headline at 61/600 in ink, at most three lines. On the home image it is the three sentences.
- Right: one index card, cropped by the right and bottom edges, on a mist panel with radius 24: the buyer file, complete, pill "Cleared", ring closed. Sector pages use the sector's tab colour; coming-next pages show the empty card with the clock and "Coming next"; guides show a cobalt "Guide" tab and the guide's graphic.
- No gradient, no photo, no tagline beyond the headline. Text never closer than 64 px to an edge.
- `twitter:card` is `summary_large_image` with the same image. Alt text describes the image in one sentence.

Structured data (JSON-LD), limited to what is true:

- Site-wide: `Organization` with `name` "identlayer", `url`, `logo`. No `sameAs`, address, founder, phone or founding date until the owner supplies them. `WebSite` with `name` and `url`.
- Home and real estate: `SoftwareApplication` with `name`, `applicationCategory` "BusinessApplication", `operatingSystem` "Web", and a `description`. **No `offers`, no `aggregateRating`, no `review`**: there are no prices and no reviews.
- Guides: `Article` with `headline`, `datePublished`, `dateModified`, `author` and `publisher` as the Organization, and `citation` entries naming each source document and its URL. Add `BreadcrumbList` on guides and sector pages.
- No `FAQPage` markup unless a page truly shows the questions and answers.

## 12. Performance and accessibility budgets

Measured on the home page with Lighthouse mobile (slow 4G, 4x CPU) and checked in CI. A page that misses a budget does not ship.

| Budget | Limit |
|---|---|
| Largest Contentful Paint | 1.8 s or less on mobile; the LCP element is the h1, which is text |
| Cumulative Layout Shift | 0.02 or less. The stage has a fixed aspect at every breakpoint; fonts use `size-adjust` fallbacks; the film's first paint is server-rendered |
| Interaction to Next Paint | 200 ms or less |
| Total Blocking Time (lab) | 150 ms or less |
| JavaScript for the marketing route | 90 KB gzip or less in total, including the framework runtime; the film, journey and reveal code together 12 KB gzip or less. No animation library, no analytics that blocks, no third-party script in the head |
| CSS | 30 KB gzip or less |
| Fonts | Two files before first paint is complete: Readex Pro variable Latin (preloaded) and IBM Plex Mono 400. Plex Mono 500 loads on idle. About 60 KB in total |
| Images | None on the home page except the logo SVG, inline. `poster.png` loads only inside `<noscript>` |
| Video | Not loaded on the site's pages (section 7) |
| Requests before first paint | 6 or fewer |
| Film frame time | 4 ms or less of script per frame on a mid-range phone; the loop stops when the film is off screen or the tab is hidden |

Marketing sections below the hero are server components. Only three client islands exist on the home page: the film, the journey, and the reveal observer (which is under 1 KB and shared).

Accessibility, WCAG 2.2 AA:

- Contrast: body and heading text at least 4.5:1; large text and the meaningful parts of graphics at least 3:1. Text on a tint uses that family's 700 shade. `ink-3` is used only for decorative or inactive text (the second sentence of the statement is repeated in full, in ink, in the accessible name; legend labels not yet reached). Every marketing text and background pair is added to `scripts/check-contrast.mjs`.
- Keyboard: everything works without a pointer. Order is skip link, logo, nav links, Sign in, Start free, then the page. The film has one stop, its pause button. The journey has none: its content is plain text in reading order. The mobile menu traps focus and returns it to the menu button on close.
- Focus: 2 px `cobalt-500` ring with 2 px offset on every focusable element, never removed, never hidden under the sticky nav (`scroll-padding-top` equals the nav height plus 16).
- Targets: at least 44 x 44 on touch screens; at least 24 x 24 everywhere (2.5.8).
- Motion: section 5. Nothing flashes. Nothing moves for more than five seconds without a pause control.
- Graphics: each is `role="img"` with an `aria-label` that says what it shows in one or two sentences, and its inner markup is hidden from assistive technology. Text that matters is never only inside a graphic: it is also in the section's copy.
- Status and state are never colour alone: icon plus label.
- Forms: visible labels, errors that say how to fix the problem, errors announced with `aria-live="polite"`, autocomplete attributes set.
- Zoom: the page works at 200% zoom and at 320 px wide with no horizontal scroll and no clipped text.
- Tested before launch in Chromium, Safari and Firefox on desktop, and in Safari on iOS and Chrome on Android, with VoiceOver and NVDA.

## 13. Build order

1. Add the two display tokens to `tokens.css` (with the owner's yes) and the marketing pairs to the contrast check.
2. Nav, footer, buttons, section shell, reveal observer.
3. The seven graphics as components with a `progress` prop, shown on `/design` in every state.
4. Home: hero and film, statement, sectors, journey, then the remaining sections.
5. `scripts/site/render-hero-film.mjs`; commit `hero.mp4`, `hero.webm`, `poster.png` under `apps/compliance/public/site/`.
6. Real estate, how it works, inspection.
7. Security, pricing, contact, about, the three coming-next sector pages, 404.
8. Guides index and six guides, each reviewed against its rows.
9. Metadata, Open Graph images, sitemap, robots, structured data.
10. Playwright screenshots of every page at 1440 and 390 into `docs/screens/site/`; Lighthouse budgets in CI; a copy pass against `docs/COPY_REVIEW.md`.
