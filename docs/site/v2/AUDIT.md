# identlayer.com v1: design audit

9 December 2026. A critic's read of the marketing site as built, before the v2 redesign. Nothing in the code was changed.

## How this was looked at

- Dev server on port 3401 (`NEXT_DIST_DIR=.next-audit3401`), Chromium through Playwright, device scale 1. Stopped and its build folder removed afterwards.
- Every route was shot at 1440 x 900 and 390 x 844, first screen and full page, after a wheel scroll through the page so that reveals ran: `/`, `/real-estate`, `/how-it-works`, `/inspection`, `/security`, `/pricing`, `/about`, `/contact`, `/privacy`, `/terms`, the three `/sectors/*` pages and the 404.
- Full-page captures flatten the pinned scroll sequences (the sticky stage is drawn once and the chapters show half faded). Every pinned sequence was therefore also shot in the viewport while being scrolled: `home-1440-journey-0..7`, `home-390-journey-0..7`, `how-it-works-1440-seq-0..3`, `inspection-1440-seq-0..3`, `real-estate-1440-seq-0..3`. Where this audit criticises a pinned section, it is from the viewport shots.
- The hero film was frozen with `?t=` at 2.2, 4.6, 10.7, 13.8 and 17.9 s at 1440, and 4.6, 13.8 and 17.9 s at 390.
- The current logo files were rendered large and small: `logo-current.png`.
- `/guides` returns 404. It is in the main nav, the footer, the home "All guides" link and the sector pages' "Read the guides" link.

All screenshots are in `docs/site/v2/shots/`. File names below are relative to that folder. "y 2700" means about 2,700 px down the full-page capture.

## The verdict in one paragraph

The site is honest, careful and correct, and it looks like every other B2B SaaS site of 2024: a centred three-line slogan, a widget on a pale grey stage, a big grey statement, three icon features, a card grid, a pinned scroll sequence, a "talk to us" pricing band, three guide cards and a closing band that repeats the hero. The one object at the centre of this business, the file, is drawn only as a small rounded web card with a coloured pill on top. The same buyer-file card (ring, four ticks, "Low / Medium / High", three blue links) appears about eight times across five pages, so by the second page it has stopped meaning anything. The words are careful to the point of having no voice: "every" appears around fifty times in the copy. Nothing on the site could not be moved to a different compliance start-up by changing the logo.

---

## 1. Logo

Shots: `logo-current.png`, nav in every `*-1440-first.png`, `about-1440-full.png` y 1350 to 2100.

| Element | What fails | What a great studio would do |
|---|---|---|
| Wordmark `identlayer` | Readex Pro set in its own weight with the tops of `i d t l` sliced at a slight angle. At nav size (about 26 px high) the slice is invisible, so the wordmark reads as the font, unmodified. Nobody could draw it from memory. | Draw the wordmark, do not type it. One decision that shows at 16 px: for example a single index tab cut into the `i`, or a ledger rule that runs under the word and stops at a tab. Custom spacing; the default Readex tracking leaves `ntl` loose and `ay` tight. |
| Mark (slanted `i`) | Two parallelograms. Reads as an "info" glyph, a bar chart or a door; it does not read as a file or a tab. The about page claims "the logo is one of those files, with the person it is about standing behind it" (`about-1440-full.png` y 1350): the drawing does not show a file or a person, so the explanation is a story told after the fact. | A mark whose silhouette is the subject: a card with a tab, seen edge on, or a stack of index tabs. Test: a broker who sees it once can sketch it on a napkin. |
| Favicon | At 64 px it is a different, blocky shape; at 16 px it is two dark smudges (`logo-current.png`, middle row). | A favicon drawn for 16 px on its own pixel grid, not a scaled mark. |
| About page "construction" drawing | A blue shape on a graph-paper grid with "48" and "64" dimension lines and numbered callouts (`about-1440-full.png` y 1450). This is the brand-book trope of every agency case study, used here to dress a shape that has no construction to explain. The "2" callout floats on the shape at 30% opacity. | Cut the section, or show the mark doing its job: the tab on a real file, at three sizes, in the product. |

## 2. Home `/`

### 2.1 Nav

`home-1440-first.png`, `home-390-first.png`

- Six links plus sign in plus a filled button. "What an inspector sees" is a sentence in a nav bar and is the widest item. "Guides" leads to a 404.
- Mobile: logo, a "Get started" button and a hamburger. The filled button competes with the hero's own "Get started" 60 px below it.
- Instead: four links at most (Real estate, How it works, Inspection, Pricing), the button in outline until the hero has scrolled away.

### 2.2 Hero

`home-1440-first.png`, `home-390-first.png`

- **"Every buyer checked. Every report drafted. Every record kept."** Anaphora plus rule of three, the exact pattern banned in the brief. It is also a promise of an outcome ("every report drafted" is not true for reports a payment does not trigger, and the site must not promise outcomes). It is the line a model writes when asked for a SaaS tagline.
- Centred 76 px headline, centred grey subline, two centred buttons: the default landing page skeleton.
- Subline **"Compliance for UAE real estate brokers, built on the rules the Ministry enforces."** "Built on" is filler; "the Ministry" is unexplained to anyone outside the UAE and vague to anyone inside.
- The film stage starts at y 565 on a 900 px laptop; the first screen shows three card heads and a lot of pale grey (`home-1440-first.png`). On phones the buttons are crammed edge to edge and "Book a walkthrough" touches the right margin (`home-390-first.png`).
- Instead: one sentence with a point of view, set large and ranged left on the grid, with the subject in it (a deal in Dubai, a buyer, a file). The film begins in the first screen, not under it.

### 2.3 Hero film

`film-1440-t2.2.png`, `film-1440-t4.6.png`, `film-1440-t10.7.png`, `film-1440-t13.8.png`, `film-1440-t17.9.png`, `film-390-t4.6.png`, `film-390-t13.8.png`, `film-390-t17.9.png`

- It is a dashboard collage on a mist stage: three columns of small cards with pastel tab pills ("Real estate", "Buyer file", "Payments", "Report draft"), hash chips as texture, a "File spine" of white rows. At 1440 the type inside is 12 to 16 px. It is the brief's "many small product cards floating on a pale gradient stage".
- The stage has the soft radial white, a lagoon tint bottom right and a cobalt tint bottom left (visible in every frame): the "soft glow" the brief bans.
- The ownership tree (`film-1440-t4.6.png`) is the best moment on the whole site and it is drawn at 440 px wide inside a grey box inside a card, with 13 px labels.
- At 10.7 s the decision card sits on top of the risk meter, and the meter's "Low / Medium / High" labels are cut in half behind it (`film-1440-t10.7.png`). It looks like a z-index bug.
- At 13.8 s the left column has a blue outline on "Payments" and two other cards greyed (`film-1440-t13.8.png`); the cause and effect is real but too small to see without being told.
- At 17.9 s (`film-1440-t17.9.png`) the seal is a pale blue box with three lines of hex; "Change one entry and this no longer matches" is 14 px blue text. The climax of the film is the smallest thing in it.
- The deal card on the left is greyed for most of the film and never does anything until 12 s.
- Legend "Checked / Drafted / Kept" repeats the headline's triplet.
- Caption "What your compliance officer sees. Demo data." under the stage (and under about fifteen other graphics on the site).
- Phones (`film-390-*.png`): the camera pans between columns, so on a phone you never see the file and the record at the same time, which is the one relationship the film exists to show.
- Instead: one object, drawn large. A single paper file that fills the stage, its index tab readable from across a room; each check is a page that lands in it; the decision is a signature; the seal is the file closing. Two or three type sizes, all of them legible. No pills, no chips, no glow.

### 2.4 Statement

`home-1440-full.png` y 1350 to 1700, `home-390-full.png`

- **"Compliance work is files. identlayer builds each one as the work happens, and keeps it ready for the day someone asks to see it."** The two-tone statement paragraph (first sentence ink, the rest grey), the exact pattern banned. The first four words are the best line on the site; the grey remainder is a sales sentence and buries it.
- Instead: "Compliance work is files." alone, very large, with white space and nothing else. Or with one drawn file beside it.

### 2.5 Three principles

`home-1440-full.png` y 1770 to 1950

- Three equal columns, each a tiny icon in a lavender tile with a tab on top, a bold line and two lines of grey: **"The software recommends. A named officer decides."**, **"Every check points to its rule."**, **"The record is never rewritten."** The banned feature grid, and the third "every" of the page.
- The icons (a tick, three lines, an L-shape) are generic and the "tab" on top of each icon tile is the brand motif reduced to decoration.
- Instead: pick the one that matters ("A named officer decides") and give it a whole screen with a real picture: the decision, with a name and a time, at full size.

### 2.6 Sectors, "Built for real estate first."

`home-1440-full.png` y 2050 to 2900

- **"Built for real estate first."** "Built for" is on the banned list.
- Large card plus three stacked cards, each with a coloured category pill (lagoon, saffron, iris, rose) on top: coloured pills as decoration, plus a green "Available now" pill.
- The real estate card is a checklist of five ticks with grey second lines: a feature list dressed as a card.
- The three "Coming next" cards say almost nothing ("The same file and the same record, with the rules for your sector.") and each has an arrow to a thin page.
- Right-hand lead "A pack opens only when it is built." is a sentence nobody needed.
- Instead: one plain line for the three coming sectors ("Dealers in precious metals and stones, corporate service providers, and auditors and accountants come next.") and spend the space on real estate.

### 2.7 Journey (pinned)

`home-1440-journey-0..7.png`, `home-390-journey-0..7.png`

- Eyebrow labels with numbered circles: **"1 The deal", "2 The report", "3 The record"**. Banned.
- Titles **"The file takes its place in the deal."**, **"The report is drafted before you ask."**, **"Inspection day is one click."** "One click" is banned and is also a promise.
- The stage is again small cards with pastel pills, at about half the screen width, re-arranging themselves (`home-1440-journey-0.png`). The "Decision recorded, Cleared to proceed" card is a pale green panel: colour as decoration.
- Mid-transition on phones the cards overlap each other at half opacity and the chapter text slides under the pinned stage; "Inspection day is one click." is clipped at the bottom with the "3" circle cut in half (`home-390-journey-0.png`, `-1.png`).
- The third chapter ends on the inspection pack, and the very next section opens with **"On inspection day, one click."** and the same inspection pack again (`home-1440-journey-5.png`, `-6.png`, `-7.png`). The page says the same thing twice, back to back, with the same picture.
- Instead: one scroll moment, not three, and only if the motion explains a cause (cash payment causes report draft). Drawn at full width.

### 2.8 Inspector

`home-1440-full.png` y 4740 to 5900

- Duplicate of the journey's last chapter (see above). The hash panel on the right is a large empty mist box with three lines of hex at the top and "Exported by Sara Demo" at the bottom, with 250 px of nothing between.
- Then three ruled columns: **"Append only." "Kept for at least five years." "Reports stay with your officer."** The third three-up grid on the page.
- Instead: merge into one section. The pack as a physical object, a bound file with six tabs, each tab a part.

### 2.9 Security teaser, "Each person sees only their part."

`home-1440-full.png` y 5750 to 6400

- Four stacked white cards (Agent, Compliance officer, Buyer, Developer); the officer card is tinted blue with four white pill chips "Risk, Matches, Decisions, Reports" and an "Only this role sees" eye badge. Tag chips as texture.
- The idea (agents never learn a report exists) is one of the strongest facts about the product and it is presented as a permissions table.
- Instead: show the same file twice, side by side, as an agent and as an officer. The agent's copy has no report page. That one picture says "no tipping off" without a word.

### 2.10 Pricing band, "Pricing is being finalised."

`home-1440-full.png` y 6600 to 7300

- Placeholder honesty dressed as content, exactly the banned case: a centred 49 px headline announcing that there is nothing to show, then three cards that each say "Talk to us for pricing".
- "Tell us how many deals you close in a month and we will give you a straight answer." "Straight answer" is a cliché.
- Instead: remove from the home page. Pricing lives on its own page with one honest sentence.

### 2.11 Guides, "The rules, in plain words."

`home-1440-full.png` y 7400 to 8000

- Three cards with a "Guide" pill each, title, two grey lines, a source line and a lone arrow. Tag chips on every card; equal cards with uneven text heights.
- Every card and "All guides" lead to `/guides`, which is a 404.
- Instead: until guides exist, cut. When they exist, a typographic list (title, source, date), no cards.

### 2.12 Closing band, "Open your first file today."

`home-1440-full.png` y 9650 to 10000

- Three empty pastel tabs on a hairline above a centred headline and the hero's two buttons again: a closing band that repeats the hero, banned. The three tabs are the logo motif as ornament.
- **"Set up your brokerage, send a buyer link, and watch the file build itself."** Rule of three, and the file does not build itself.
- The same band closes `/real-estate`, `/how-it-works` and others with the same headline (`real-estate-1440-full.png` bottom, `how-it-works-1440-full.png` bottom).

### 2.13 Footer

`home-1440-full.png` y 10000 to end

- Standard four-column sitemap. "Guides" 404s. Two disclaimers at 12 px. Fine and forgettable; the logo is the font again.

## 3. Real estate `/real-estate`

`real-estate-1440-first.png`, `real-estate-1440-full.png`, `real-estate-1440-seq-0..3.png`, `real-estate-390-*`

- Hero **"Compliance for real estate brokers and agents."** is a category label, not a headline. 7 + 5 split with the buyer-file card again (copy 3 of the card), on a mist stage with the corner glows.
- "Who the rules come from." with a radio-list "Your firm" card (Mainland, Commercial free zone, DIFC, ADGM, "Other pack, not built"). Small UI used as an illustration of a fact that is better said in one sentence.
- "What is checked on every deal." pinned sequence (`real-estate-1440-seq-*`): left column carries an eyebrow ("1 Identity"), a title, "The rule" label, a paragraph, "What identlayer does" label, a paragraph and a source line: three levels of grey on a mist background. The right side is the buyer-file card again (copy 4), at about 450 px wide. This is the most useful content on the site (each check with its rule and source) and it is the least readable.
- "The report is drafted when a payment calls for it." Three equal cards with a mini illustration each and a "No minimum" chip on two of them (`real-estate-1440-full.png` y 5800). Banned three-card grid. The small slider with "AED 55,000" is the one graphic here that explains something; it is 330 px wide.
- Report graphic (y 6550 to 6900): payments card, a cash slider, an arrow, and a report draft whose fields are blank mist bars in the static state. When not scrolled into its animation, the report is empty placeholders.
- "The software recommends. Your officer decides." with the buyer-file card again (copy 5) and a ghosted "Decision recorded" toast at 20% opacity under it (y 6900 to 7200). It looks broken.
- "Kept for at least five years." Six numbered rows next to the file spine (copy 2 of the spine) on a mist stage (y 8350 to 9100). The spine is not about retention; the picture does not illustrate the words.
- The page is 10,300 px tall at 1440 and 12,600 px at 390. It is the home page again, longer.
- Instead: this page is the product page. One long editorial document of the four checks and the report, set like a well designed regulation digest: rule on the left in serif or mono, what the software does on the right, the source as a footnote. One large drawn picture per check, not a widget.

## 4. How it works `/how-it-works`

`how-it-works-1440-full.png`, `how-it-works-1440-seq-0..3.png`

- Hero **"From first link to finished record."** Centred, with a three-step rail ("1 Send a buyer link, 2 The checks run, 3 Your officer decides") that is decoration: three dots on a line under the headline.
- Pinned sequence: "Step 1" eyebrows; step 1 shows two small phone-ish cards joined by a hairline curve, about 250 px each (`how-it-works-1440-seq-0.png`); steps 2 and 3 are the buyer-file card and spine again (copies 6 and 7) and the decision card again.
- **"The checks run. The record builds."** Two-beat slogan.
- "After the decision." Three ruled columns ("Share with a developer.", "Screen again when a list changes.", "Show an inspector."). Third-column grid.
- "Who does what." Four stacked numbered cards with the officer card tinted and a "Decides" chip. Same pattern as the home security teaser.
- Same closing band.
- Instead: this page should be the one place the product is shown at real size, as screens, with nothing floating. Or drop it and let the home film carry it.

## 5. What an inspector sees `/inspection`

`inspection-1440-full.png`, `inspection-1440-seq-0..3.png`

- Hero **"What an inspector sees."** centred, with a pill holding the 64-character hash (`inspection-1440-first.png`). A hash in a pill is texture.
- "Six parts, in order." pinned sequence: "Part 1 of 6" eyebrows, the inspection pack card (copy 3 of the pack) filling row by row while the rest are skeleton bars (`inspection-1440-seq-0.png`). Six scroll steps to fill six rows of a table.
- "Change one entry and it shows." The chain graphic with "Previous" and "Hash" mono pairs and a red "Changed after it was recorded" row. This is the most specific graphic on the site and it is about 600 px wide in the right half.
- "Checked again before it leaves." / "What a hash does not do." Two columns of small grey text plus a pink "Export refused" error card. "What a hash does not do" is the best paragraph on the site (it says what the product cannot do) and it is set at 14 px.
- "The rest of the programme." Status rows with "In identlayer" green ticks and "Not in identlayer yet" clocks. Honest and useful; presented as yet another stacked card list.
- Closing **"Be ready before anyone asks."** Generic.
- Instead: this is the page with the strongest idea (tamper evidence) and it should have one big picture: the chain of entries drawn as linked paper slips, one slip altered, the break visible at a distance.

## 6. Security `/security`

`security-1440-full.png`, `security-390-full.png`

- The most useful page for a buyer and the most generic in form: left "On this page" index, centred narrow column, small grey tables.
- An info callout at the top ("Today identlayer runs only with made-up data...") in a blue box with an icon: the right fact, set as a warning chip.
- "What we do not keep" (`security-1440-full.png` y 1600 to 2100): three bordered cards ("Link tokens.", "Personal details in logs.", "Card details.") each holding two lines of 14 px text. A list dressed as cards.
- "Who can see what" access table with tick icons, inside a mist panel: fine as content, thin as design.
- "How the record is protected" seven stacked cards each with an "In the build" chip. Chips on every card.
- Instead: set it as a document, like a well made terms page: real headings, real tables with real rules, no cards, no chips. The status of each control as a word in a column.

## 7. Pricing `/pricing`

`pricing-1440-full.png`, `pricing-390-full.png`

- Hero **"Pricing is being finalised."** with two buttons. Placeholder dressed as content, at 61 px.
- **"Three plans. One record."** Two-beat slogan. Three equal plan cards each with a "Plan" pill, "Talk to us for pricing", and "Seats included: Not set yet", "Identity checks included: Not set yet". Six "Not set yet" values in a row is an empty pricing page pretending to be a full one.
- Comparison table where every price cell is "Talk to us for pricing" and seats are "Not set yet".
- "How pricing will work" three-step rail; FAQ accordion; closing **"When prices are set, they will be listed here in full."**
- Instead: one short page. What a plan will include (the four checks, the report draft, the record, the officer's decision), one honest line that prices are not set, one button. No cards, no table of blanks.

## 8. About `/about`

`about-1440-full.png`

- Centred hero **"About identlayer."**, then "Why we built it", then "What we believe" with **"01 / 02 / 03"** numbered three-column principles (the home page's three principles again, reworded).
- "What the name means" with the logo construction drawing (see section 1).
- "Where we are" status list. "Rules written. Not open yet" chips.
- Closing **"See it on one deal."** band with the three pastel tabs again.
- "Why we built it" is the one paragraph on the site with a point of view ("Most compliance today is a consultant's templates in a shared folder"). It is set at 16 px in a narrow column and passed over.
- Instead: lead with that paragraph, large. Cut the beliefs grid and the construction drawing.

## 9. Sector pages `/sectors/*`

`sector-pm-1440-full.png`, `sector-csp-1440-full.png`, `sector-aud-1440-full.png`

- Three near-identical pages. A checklist card with a saffron/iris/rose pill and empty radio circles, on a mist stage with glow; "Where this stands."; "Hear when it is ready." band with a single coloured tab; "In the meantime" with a link to the 404 guides page.
- A full page for a sector with no screens invites the visitor to read a page about nothing.
- Instead: one "Coming next" section on the home page, or one shared page with the three sectors listed and a contact link. No coloured pills.

## 10. Contact `/contact`

`contact-1440-full.png`, `contact-390-full.png`

- **"Book a walkthrough."** centred, form in a card, "What happens next" three-step rail on the right. Clean and fine. The licence chips (Mainland, A commercial free zone, DIFC, ADGM, Not sure) are a reasonable control.
- The form card border plus a page with no other content gives a lot of empty space with no intent.

## 11. Legal and 404

`privacy-1440-full.png`, `terms-1440-full.png`, `404-1440-full.png`

- Privacy and terms: an orange "Draft" callout and bracketed placeholders. Correct, readable. The section numbers are fine.
- 404 **"This file is not here."** Good line. The illustration above it is four pastel tabs on a ghosted card skeleton: the brand motif as decoration once more.

---

## The five biggest systemic problems

1. **One widget, used everywhere, too small.** The buyer-file card (tab pill, ring, four ticks, risk meter, three blue links) appears in the home film, the home journey, the real estate hero, the real estate pinned sequence, the real estate decision section, and both how-it-works steps; the inspection pack appears four times; the file spine three times. Every instance is between 300 and 640 px wide with 12 to 16 px text on a pale stage. The site never draws the file as a file. It draws a web card that represents a file, and then shows the card again. A great studio draws the subject once, large, beautifully, and then never repeats a picture.

2. **The page template is always the same.** Heading, grey sub, graphic on mist, caption "What your compliance officer sees. Demo data.", then three of something, then a closing band. The grid is 7 + 5 or centred, never anything else. There is no change of scale, no full-bleed moment, no spread where type alone carries the screen. Pinned scroll sequences are used on four pages, so the one device that should feel special is the site's default.

3. **Decoration that pretends to be meaning.** Pastel tab pills on every card ("Real estate", "Buyer file", "Payments", "Guide", "Plan", "Inspection pack"), eyebrow labels ("1 The deal", "Step 2", "Part 3 of 6"), status chips ("In the build", "Available now", "No minimum", "Rules written. Not open yet"), mist panels with corner glows, empty pastel tabs above closing headlines, a lavender icon tile with a tab on top. Each is defensible in isolation; together they are the texture of a generated site. The index tab is the brand's idea and the site has spent it on ornament until it means nothing.

4. **Copy with no voice, written in a pattern.** Rule-of-three slogans ("Every buyer checked. Every report drafted. Every record kept."; "Checked, Drafted, Kept"), two-beat slogans ("Three plans. One record."; "The checks run. The record builds."; "The software recommends. Your officer decides."), "every" about fifty times, "one click" twice, "built for", "before you ask", "straight answer", "watch the file build itself". Several headlines promise outcomes ("Every report drafted", "Inspection day is one click"). The precise, sourced, specific writing exists (the rule text and sources on `/real-estate`, "What a hash does not do" on `/inspection`, "Why we built it" on `/about`) and it is always the smallest type on the page.

5. **Absence presented as content.** "Pricing is being finalised" as the h1 of a page and a 49 px home section; six "Not set yet" cells; three sector pages about things that do not exist; "Demo data" under every graphic; a nav item and five links to `/guides`, which is a 404; a security page whose top is a warning. Honesty is right; turning each gap into a designed section makes the site feel padded and unfinished. Say each gap once, in one plain line, where it matters, and give the space to what exists.

## What is genuinely worth keeping

- **"Compliance work is files."** The best sentence on the site, on its own, without the grey tail (`home-1440-full.png` y 1360).
- **The ownership tree** at 4.6 s in the film: company, holding company, two people at 60% and 40% (`film-1440-t4.6.png`). It is the one picture a broker recognises at once. Draw it again, much larger.
- **The cause and effect of the cash payment:** AED 60,000 cash against the AED 55,000 line, causing the activity report draft (`real-estate-1440-full.png` y 5800 to 6900, `film-1440-t13.8.png`). The idea is right; the drawing is too small.
- **The decision moment:** "Is Demo Holdings Ltd cleared to buy? ... You decide, and your decision is recorded with your name." and the pill changing only after the button (`film-1440-t10.7.png`). It is the product's first rule shown, not stated.
- **The tamper chain on `/inspection`:** an altered entry with "Changed after it was recorded" and the hash not matching (`inspection-1440-full.png` y 2300 to 2700), and the paragraph "What a hash does not do".
- **The rule, what identlayer does, and the source** for each check on `/real-estate` (`real-estate-1440-seq-*`). This is the content that makes the product credible. Keep every word and every citation; change the form completely.
- **"Why we built it"** on `/about`: "Most compliance today is a consultant's templates in a shared folder."
- **"This file is not here."** on the 404.
- **The one-deal story:** Marina Gate 2, unit 1804, AED 3,450,000, AED 60,000 cash, Demo Holdings Ltd, Sara Demo. One deal across the whole site is the right discipline.
- **The film's technique:** one pure function of time, `?t=` frames, reduced-motion final frame (`DIRECTION.md` section 7). Keep the engine; replace what it draws.
- **Plain, regulation-true restraint:** sentence case, no em dashes, the officer always deciding, reports only in the officer's view, no suspicious transaction report drawn anywhere. These rules were followed throughout and must stay.
