# identlayer.com: design direction, version 2

9 December 2026. This replaces `docs/site/DIRECTION.md` for the build. The pixel reference is `docs/site/v2/reference/index.html`. Open it straight from disk. Three URL parameters freeze it for checking:

- `?t=0..16` freezes the film at that second.
- `?p=0..1` freezes the cash scroll moment at that point.
- `?tamper=1` shows the record after one entry has been changed.

The source is `reference/src.html`. `reference/build.mjs` builds `index.html` from it, and `reference/shoot.cjs` takes the stills in `reference/shots/`. Run both from the repository root. Why this direction was chosen is in `DECISION.md`. What went wrong with the first build is in `AUDIT.md`.

Where this document and the reference disagree on the home page at 1440 or 390, the reference wins. For everything else, this document wins.

The rules in `CLAUDE.md` and the brief hold everywhere and are not repeated here, except where the site needs a sharper form of them.

---

## 1. The idea

**The site is a publication about one sale.**

Who paid for unit 1804 in Marina Gate 2, and how the brokerage proves it knew. Each page is a feature with the same few pieces of furniture:

- an ink rule;
- a display head;
- a lede;
- footnotes that cite the law down to the article;
- one drawn object;
- at most one thing that moves.

The object at the centre of the business is the file. It is drawn as paper in an ink folder, large and legible, never as a web card.

Three beliefs carry the voice:

1. The software recommends and a named person decides.
2. A rule is worth only as much as its source.
3. A record you can quietly change is not a record.

The site never says these beliefs as slogans. It shows them: the officer's name on the decision, the article in the margin, the row that breaks when it is changed.

## 2. Voice and copy rules

**Who is speaking.** A careful senior compliance officer who has seen a brokerage fail an inspection, writing for a broker who owns the business. Dry, exact, slightly wry. Never selling.

**Rules.**

1. One idea per sentence. Most sentences are under 20 words.
2. Specific beats general. Use the deal's numbers (AED 3,450,000; AED 60,000; 25%; 10:42), names (Sara Demo, Demo Holdings Ltd) and places (Marina Gate 2). Use no number that is not in the demo deal or in a row of `docs/regulatory/requirements.json`.
3. Every regulatory statement carries a footnote that names the instrument and the article or section, and traces to a row (section 11). If it cannot be traced, cut it.
4. The software's verbs are: checks, follows, adds up, drafts, recommends, keeps, refuses. It never approves, clears, files, decides or guarantees, in any sentence or any tense. A person's verbs are decides, records, files.
5. Report drafts appear only inside a frame that names the officer: "Sara Demo, compliance officer, sees", or "The file as Sara Demo, the compliance officer, sees it."
6. Say a gap once, in one plain line, where it matters. Never build a section around something that does not exist.
7. Headlines are sentences or questions with a subject in them. No slogans, no fragments strung together, no triplets.
8. Sentence case. No em dashes. English only. "identlayer" is lower case, even at the start of a sentence. Every demo name contains "Demo", and every demo identifier starts with `DEMO-`.
9. Buttons say what happens: "Book a walkthrough", "Sign in", "Change 10:36 to 10:12", "Put it back to 10:36".

**Good and bad lines.**

| Bad | Why | Good |
|---|---|---|
| Every buyer checked. Every report drafted. Every record kept. | Anaphora, rule of three, and it promises an outcome | Who paid for unit 1804? |
| Compliance for UAE real estate brokers, built on the rules the Ministry enforces. | "Built on" is filler; "the Ministry" is vague | identlayer writes the compliance file for a property sale while the sale happens. |
| The software recommends. Your officer decides. | A two-beat slogan | The last word on unit 1804 belongs to Sara Demo. |
| The report is drafted before you ask. | Cute, and implies the outcome | AED 55,000 in cash is a line. |
| Inspection day is one click. | Banned phrase, and a promise | Five years from now, someone will ask to see this file. |
| Each person sees only their part. | Abstract | Demo Agent, who sold the unit, sees: With compliance. |
| Pricing is being finalised. | Placeholder dressed as content | Prices are not set yet. Ask us about them on a walkthrough. |
| Open your first file today. | A closing band that repeats the hero | Bring us a deal you closed last month. |
| Seamless, powerful compliance, built for brokers. | Generic SaaS words | (Cut. Say what happens on a deal.) |
| Change one entry and this no longer matches. (over typed-in hex) | An untrue claim | Fingerprints are SHA-256, worked out in your browser from the words in each row. |

**Banned words.** seamless, effortless, powerful, robust, streamline, empower, unlock, supercharge, peace of mind, one click, in minutes, built for, designed for, all-in-one, modern, next-generation, simply, just, easily, solution, platform (in copy), journey, world-class, cutting-edge, trusted by, ensure, guarantee, compliant (as a promise), approved (about the software), every (more than once on a screen).

## 3. Type

One family carries everything, plus one mono:

- **Readex Pro** (variable), the brand face.
- **IBM Plex Mono**, only for things that are records: times, identifiers, amounts in tables, fingerprints and footnotes.

The display is set light. Weight 250 to 280 at 76 px and above; weight 300 to 340 below 61 px. Display sizes are tracked tight (`--tracking-display-tight`, -0.045em at 119 px and above, -0.04em at 95 px).

The scale is the product's 1.25 scale, extended two steps. Four tokens are new, and were added to `packages/ui/tokens.css` on 9 December 2026:

| Token | Size | Use on the site | At 390 |
|---|---|---|---|
| `--text-display-4xl` (new) | 149 | Home hero only | 76 |
| `--text-display-3xl` (new) | 119 | One "statement" head per page (home: "Compliance work is files."); the cash total | 61 / 72 |
| `--text-display-2xl` | 95 | Section heads | 49 |
| `--text-display-xl` | 76 | Closing head; page heads on inner pages | 49 |
| `--text-figure` | 49 | Large figures inside drawings; sheet titles in the film | 36 |
| `--text-page` | 39 | Drawn statements (the recommendation) | 28 |
| `--text-lede` (new, same value as `--text-section`) | 25 | Lede paragraphs, the status paragraph | 20 |
| `--text-card` | 20 | Body, standfirst | 17 to 18 |
| `--text-label` | 14 | Labels over drawings ("Sara Demo, compliance officer, sees") | 13 |
| `--text-note` (new) | 13 | Footnotes, in mono | 13 |
| `--text-caption` | 12 | Ticks, ledger column heads, in mono | 11 to 12 |

Also new: `--weight-display-light: 260`, `--tracking-display-tight: -0.045em` and `--leading-display-tight: 0.94`.

The product's existing display tokens (61 and below, weight 600) are not used for marketing heads.

**Hierarchy.** Three levels carry a page: display, lede, footnote. Nothing sits between 28 and 49 px except inside drawings. Never set a bold line above two grey lines.

## 4. Grid and spacing

- **Desktop:** 12 columns, 24 px gutters, 48 px margins, content up to 1344 px (1440 max).
- **Under 760 px:** 4 columns, 16 px gutters, 20 px margins.
- **Section opening:**
  - Each section opens on a 1 px ink rule across all 12 columns, then the head, ranged left and hung 0.04em into the margin.
  - The space between sections is 96 px at every width: brief 6.5, "64 between page sections (96 on marketing pages)", which this document's own opening says holds everywhere (surfaces pass, 11 December 2026; it was 176 on desktop and 120 on a phone, question 272). The ink section has 144 px of padding inside.
- **Asymmetry is the default.** Copy never sits centred. Standard placements:
  - head in columns 1 to 8, body in 9 to 12, bottom-aligned with the head;
  - lede in 5 to 11, footnotes in 1 to 3 (sticky);
  - drawings across all 12, or 1 to 6 against 8 to 12.
- **Spacing steps:** 4, 8, 12, 16, 24, 32, 48, 64, 96, 128; 96 between sections. Drawings sit 96 to 104 px below their copy.
- **On a phone:** footnotes follow their paragraph; drawings get their own tall version (the ownership chain has one), never a scaled-down desktop drawing.

## 5. Colour

White and ink carry the site. Colour is used for meaning, never for mood.

| Colour | Use |
|---|---|
| White `#FFFFFF` | The page; paper |
| Ink `#15203A` | Type, rules, the folder board, the one full-bleed ink section per page (the record) |
| Ink 2 `#56607A` | Labels and footnote text; never a whole paragraph of body |
| Line `#E6E9EF` | Rules inside paper |
| Cobalt 600 `#2E48D6` / 700 `#2238B8` | The filled button, footnote numbers, the AED 55,000 line once crossed, the underline under the deciding officer's name. Nothing else |
| On ink (new marketing values, all AA on ink): text 2 `#B4BCCD` (8.5:1), text 3 `#8F99B0` (5.7:1), link `#B9C6FF` (9.7:1), ok `#8FD6A8` (9.5:1), changed `#FF9C9C` (8.1:1), rule `#2C3858` | Inside the ink section only. Ok and changed always come with an icon and a word |

There are no sector colours on the marketing site, and no tints, mist panels, gradients or glows. The logo follows `docs/brand/BRAND.md`: one colour, ink on white, white on ink.

## 6. The graphic language

- **The file is the subject.** It is drawn top-down and flat:
  - ink board, white paper sheets, index tabs down the right edge, each tab labelled in 12 to 13 px Readex;
  - sheets lie on each other, and earlier sheets show as 4 px edges at the foot of the stack.
  - No perspective, no cast shadow, no curl.
- **Diagrams are drawn in 1.5 px ink lines** with filled arrowheads. Large numerals carry the meaning (60%, 40%, AED 60,000). Labels are Readex 27 px; captions are mono 14.
- **Paper inside a drawing** has a 1 px ink border on white. Inside it, rows are ruled with Line. There are no rounded cards, with three exceptions:
  - the folder tab, radius 10;
  - sheet tabs, radius 8 on the outer corners;
  - buttons, which are pills.
- **Status inside a drawing** is an icon plus a word ("Matches", "Changed", "Unproven", "With compliance", "Checked").
- **The product, when shown, is shown flat and large.** Recommendation against decision, divided by a rule. No screenshot collages, no chrome.
- **Every drawing has a role and an accessible name** that says what it shows in one or two sentences.
- **No picture is used twice on the site.** The film, the ownership chain, the cash line, the decision, the record and the two readers each appear once. Inner pages get their own drawings (section 9).

## 7. Motion

Each page has at most three kinds of motion:

1. **One film or one scroll moment** that explains a cause.
2. **One user-driven demonstration**, if a claim can be tested (the tamper button).
3. **The nav rule:** a 1 px ink rule that grows under the nav as the page scrolls, over the first 400 px.

Rules:

- Nothing fades up on scroll. No staggered entrances, no hover lifts, no parallax, no counters that count for show.
- Moves are physical: paper slides and settles (ease in-out cubic, 850 ms); a draft is revealed by a wipe from the top (clip, 14% of the scroll span); a line changes colour when crossed.
- Never crossfade two layers of text. At any frozen frame, every word on screen is legible.
- **Films** are a pure function of time `film(t)` with `?t=` to freeze. They play once on load after fonts are ready, then stop on the last frame, which must make sense as a still. A pause and play control is always visible. Each chapter is a button that jumps to its step. The caption line is `aria-live="polite"`.
- **Scroll moments** are a pure function of progress `p` with `?p=` to freeze. The runway is no more than 210vh, and no viewport inside it is empty.
- **Reduced motion:** the film shows its last frame, the scroll moment shows its end state, the nav rule is drawn.

## 8. The hero and its film

**Layout at 1440:**

- the h1 "Who paid for unit 1804?" at 149 px, weight 260, across the grid on two lines;
- the standfirst in columns 8 to 12, bottom-aligned with line two;
- under it, the button and a text link.

The film's folder tab enters the first screen at about y 590, so the object is visible without scrolling.

**At 390:** the h1 sits at 76 px on three lines ("Who paid / for unit / 1804?"). The standfirst and the button fit inside the first 844 px.

**Standfirst:** **identlayer writes the compliance file for a property sale while the sale happens.** Before a sale in the UAE goes through, the brokerage has to know who is buying, who owns the buyer and where the money came from. Your compliance officer reads the file and decides.

**Buttons:** Book a walkthrough (filled). "Read how one file is made" (text link to the next section).

### Film storyboard

The film runs 16 s, as `film(t)`. A sheet arrives every 2.2 s from 1.2 s and takes 0.85 s to land.

**The folder:**

- Ink board, 660 high at 1440. Its tab reads "Marina Gate 2, unit 1804" with "DEMO-2026-0142" in mono.
- The left half holds the cover sheet: sale type, address at 44 px, price, buyer, seller, agent, officer, and a clock at 40 px mono with a status line.
- The right half holds the stack.

**At 390:**

- The board runs full bleed.
- The cover becomes a strip on the ink: the clock and the status in white.
- The stack fills the rest, and the tabs run down its right edge.

| t (s) | Clock | Sheet that slides in | Caption under the film |
|---|---|---|---|
| 0 | 10:24 | none ("Nothing on file yet.") | 10:24 Demo Agent sends Demo Holdings Ltd its buyer link. |
| 1.2 | 10:31 | Identity: Demo Holdings Ltd; company verified; trade licence DEMO-TL-481207; signing for it, Demo Owner One | The buyer's company is verified, and the person signing for it. |
| 3.4 | 10:33 | Owners: "Two people own the buyer." 60%, 40%, through Demo Offshore Ltd 100% | The shares are followed to two people. Both are identified. |
| 5.6 | 10:36 | Funds: AED 3,450,000; a bar where the AED 60,000 cash sliver grows after landing | The buyer shows where the money came from: a bank transfer, and AED 60,000 in cash. |
| 7.8 | 10:37 | Screening: "No match." four names | Four names are screened against the sanctions lists. No match. |
| 10.0 | 10:42 | Decision: "Proceed." Recorded under the name of Sara Demo; a cobalt line draws under her name | Sara Demo reads the file and records her decision: proceed. |
| 12.2 | 10:44 | Report: "Report draft", for the officer only; type, because, who files it; "The agent, the buyer and the seller never see this sheet." | The cash is over AED 55,000. A report draft opens, for Sara Demo only. |
| 13.6 | 10:44 | The cover gains "Record fingerprint" and the first 32 hex characters of the real chained hash from the record section | (holds) |
| 16 | | Stops. The play control becomes "Play the film again". | |

Under the film, always: "The file as Sara Demo, the compliance officer, sees it. The names are invented." (Shortened in the slop review of 9 December 2026: a closing "The rules are not." was a two-beat slogan, and the footnotes on the page carry the rules.)

**Export.** The same `film(t)` renders `hero.mp4` and `hero.webm`: ffmpeg over Playwright frames at 30 fps, 1440 x 760, with a poster at t = 16. Use them for email, slides and social posts. The site always uses the live film.

## 9. Site map

The routes are those of `docs/site/DIRECTION.md` section 9, with two changes:

1. **Each sector has its own page again, at a top-level path** (copy pass, 10 December 2026): `/precious-metals-and-stones`, `/corporate-service-providers`, `/auditors-and-accountants`. The first v2 build folded them into `/coming-next` because a page about a pack with no screens is a page about nothing (audit, section 9). Each now has a demo workspace, so each page says what is built today, from its sector pack, and what is not offered. Each old `/sectors/*` route redirects (308) to its page. `/coming-next` stays as the one list with the one form, and each of its rows links to the sector's page. See section 10.12.
2. **`/guides` is linked only once at least one guide is published.** Until then it is not in the nav or the footer.

| Route | Page |
|---|---|
| `/` | Home |
| `/real-estate` | Real estate brokers and agents |
| `/how-it-works` | How it works |
| `/inspection` | What an inspector sees |
| `/security` | Security and data handling |
| `/pricing` | Pricing |
| `/precious-metals-and-stones` | Dealers in precious metals and stones |
| `/corporate-service-providers` | Corporate service providers |
| `/auditors-and-accountants` | Auditors and accountants |
| `/coming-next` | The three, listed, with the one "Tell me when it opens" form |
| `/guides`, `/guides/[slug]` | Guides |
| `/about` | About |
| `/contact` | Book a walkthrough |
| `/sign-in`, `/sign-up` | Existing `(auth)` pages, unchanged |
| `/privacy`, `/terms` | Legal drafts |
| `not-found` | 404 |
| `/status` | Footer only |

**Nav:**

- Logo, then Sectors, How it works, Inspection, Pricing; then Sign in, and "Book a walkthrough" as an outline pill.
- Sectors is a disclosure button (`aria-expanded`), not a hover menu. It opens a ruled panel listing the four sector pages, each with one honest line on its state ("Open to brokerages" for real estate, "Demo workspace, not offered yet" for the other three), and a last line, "Hear when one opens", to `/coming-next`. Escape, a click outside or moving focus out closes it; Escape returns focus to the button.
- Under 760 px: logo and Menu. Menu opens a full-height white sheet with the four sector pages and the other links at 25 px, ruled, then Sign in (outline) and Book a walkthrough (filled) as full-width buttons. Escape closes it.

**Footer:**

- Logo, then four columns: Sectors (Real estate, Metals and stones, Corporate services, Auditors), Product (How it works, What an inspector sees, Security), Company (About, Guides when live, Pricing, Contact) and Legal (Privacy, Terms).
- One line: "identlayer recommends and a named compliance officer decides. Nothing on this site is legal advice."

"Start free" is not used anywhere until the owner confirms that starting is free.

## 10. Pages, with final copy

The superscript numbers are the footnotes printed on the page. Bracketed row ids are for the build team and are not printed. On each page, name the Ministry in full on its first mention ("the Ministry of Economy and Tourism") and as "the Ministry" after that.

### 10.1 Home `/`

The reference is final. In order:

1. **Hero.** As section 8.
2. **Film.** As section 8.
3. **h2 (119): Compliance work is files.**

   Footnotes in columns 1 to 3:
   1. Before the relationship starts, or before a one-off transaction. Cabinet Resolution No. 134 of 2025, Article 6(1). [ER-038]
   2. Anyone who owns 25% or more, alone or jointly. Article 10(1)(a). [ER-055]
   3. "In every property transaction." Ministry of Economy and Tourism, supplemental guidance for real estate agents and brokers, 2026, section 2.2. [RE-030]
   4. At least five years, counted from the most recent of several events. Article 25(2). [ER-099, ER-100]

   Lede:

   > Unit 1804 sells for AED 3,450,000. AED 3,390,000 arrives by bank transfer and AED 60,000 in cash. The buyer is a company, Demo Holdings Ltd, owned by another company, which is owned by two people.
   >
   > None of that is unusual. What the law asks is that the brokerage can prove it knew. The buyer identified before the deal goes ahead.¹ The people behind the company named.² The money looked at on this sale, whatever its size.³ The whole file kept for at least five years.⁴
   >
   > Today that proof usually lives in a consultant's templates and a shared folder. identlayer keeps it as a record: one file per deal, written as the work is done, where an entry can be added and never quietly changed.
4. **h2: Behind Demo Holdings Ltd are two people.**

   Body: "identlayer follows the shares up, one company at a time, until it reaches a person. Anyone holding 25% or more is identified and screened in the same way as the buyer.²"

   Drawing: the ownership chain across 12 columns, with a tall version at 390.
5. **h2: AED 55,000 in cash is a line.**

   Body:

   > On a freehold sale, cash of AED 55,000 or more, in one payment or several, is reported to the Financial Intelligence Unit through goAML.⁵ So is any payment in a virtual asset, at any amount.⁶
   >
   > identlayer adds up the cash as each payment is recorded. When the total crosses the line, it drafts the report from the file and puts it in front of the compliance officer. She files it herself.

   Footnotes:
   5. Ministry Circular No. 5 of 2022, item 1. [CR-004, CR-005, CR-010]
   6. The same circular, item 2. No minimum amount. [CR-008]

   **The scroll moment** (`?p=`):
   - **Left, columns 1 to 7:**
     - the total, counting at 119 px;
     - a caption that changes: "Cash received on this sale so far." / "Below the line. Nothing to report on cash yet." / "Over the line, across two payments. A real estate activity report is due, so identlayer drafts it.";
     - a ruled bar from 0 to 80,000, with two segments labelled "First cash payment AED 25,000" and "Second AED 35,000";
     - the AED 55,000 line ("One payment or several"), which turns cobalt when crossed.
   - **Right, columns 9 to 12:**
     - "Sara Demo, compliance officer, sees": a paper that reads "AED 25,000. No report due." and so on; after crossing, the draft wipes in ("Draft, 10:44. Real estate activity report. Property, Cash AED 60,000 in two payments, Buyer, Who files it: Sara Demo, on goAML");
     - "Demo Agent, who sold the unit, sees": one row, "Marina Gate 2, unit 1804, Demo Holdings Ltd, With compliance". It never changes;
     - "It does not change. identlayer never shows an agent, a buyer, a seller or a developer that a report exists."
6. **h2: The last word on unit 1804 belongs to Sara Demo.**

   Body:

   > identlayer sets out what it found and what it recommends. The compliance officer, whom the supervisor approved before she was appointed,⁷ records the decision and her reason under her own name. Nothing in the software can record it for her.
   >
   > A decision is never overwritten. If she changes her mind, the new decision is added after the old one.

   Footnote 7: Cabinet Resolution No. 134 of 2025, Article 49(18). [ER-093]

   Drawing, under a rule:
   - **Left, "identlayer recommends":** "Nothing stands in the way of proceeding." (39 px), with a mono note: "A recommendation only. Each check behind it names the rule it comes from, down to the article."
   - **Right, "Sara Demo decides":**
     - Proceed (filled square), "The deal goes ahead." / Decline / Put on hold;
     - "Her reason", on a ruled line;
     - "Recorded at 10:42 under the name of Sara Demo", with a cobalt underline under the name.
7. **Ink section. h2: Five years from now, someone will ask to see this file.**

   Footnote 4 repeated, on the sentence about five years (moved there in the last pass, 9 December 2026).

   Body:

   > The file is kept for at least five years.⁴ Its entries are added and never edited. Each one carries the fingerprint of the one before it, so a line changed later stops matching. A buyer file is checked against its fingerprints before a developer sees it, and refused if anything differs. Try it. Change the time on one entry and see where the record breaks.

   Above the ledger: "The record for unit 1804, in the compliance console. Fingerprints are SHA-256, worked out in your browser from the words in each row."

   The button "Change 10:36 to 10:12" (it then reads "Put it back to 10:36") is the demonstration.

   The ledger:
   - Seven rows from `DEMO.spine`, with the columns Time, Who, What, Previous, This entry, Check.
   - The Check column reads Matches, Changed or Unproven.
   - Under it, the file's fingerprint in 39 px mono, with the label "The fingerprint of the whole file. Change any row above and it no longer matches." When changed, the fingerprint turns to the "changed" colour and the label reads: "Worked out again from the rows as they stand. It no longer matches the fingerprint the file was written with."

   Last, as a ruled paragraph: **What a fingerprint cannot do.** "It cannot show that what was written was true. It can show only that a row was changed after it was written. The first part is still your compliance officer's work."
8. **h2: Two people will ask to see it.**

   Body: "An inspector, who may read all of it, and must be able to at once.⁸ And the developer selling the unit, who gets one sheet, and only with the buyer's consent."

   Footnote 8: Records available to the authorities immediately on request. Federal Decree-Law No. 10 of 2025, Article 19(1)(f). [FL-058]

   Drawing:
   - **"The inspector reads the whole file":** a sheet with six tabs and five ruled rows.
   - **"The developer gets the buyer file":** Demo Holdings Ltd; Identity, Owners, Source of funds and Screening, each marked Checked; "Decided by Sara Demo, 10:42". The product's footer: "This file shows which checks were done and who decided. It does not show what any check found."
9. **Status paragraph** (lede size, columns 5 to 11, under a rule, no head):

   > identlayer is open to real estate brokerages in the UAE. Dealers in precious metals and stones, corporate service providers, and auditors and accountants come next: their rules are written into identlayer, and demo workspaces exist for each of them, but they are not offered yet. In each of them, the decision on a buyer and the filing of a report stay with your compliance officer.
10. **h2 (76): Bring us a deal you closed last month.**

    Body: "On a call, we rebuild it in identlayer with invented names, from the buyer link to the officer's decision. You will see what your file for it would hold, and what it would be missing."

    Button: Book a walkthrough.
11. **Footer.**

### 10.2 Real estate `/real-estate`

A rule digest: one chapter per check. Each chapter puts the rule in mono with its footnote on the left (columns 1 to 5) and what identlayer does in the lede column on the right (columns 7 to 12). Each has one drawing of its own. The cash scroll moment does not repeat here; this page's moving part is the virtual asset line (below).

- **h1 (95): What a brokerage has to know about a buyer.**

  Standfirst: "Four checks on every sale, one report when a payment calls for it, and a record kept for at least five years. Each rule below is quoted from its source."
- **h2: Who the rules come from.**

  > The Ministry of Economy and Tourism supervises real estate brokers and agents in the mainland and in commercial free zones.¹ Firms in the DIFC answer to the DFSA, and firms in ADGM to the FSRA. identlayer records where your firm is licensed; the real estate rules in it are the Ministry's.

  Footnote 1: MoET DNFBP Guidelines, March 2026, section 2.2. [DG-001, RE-009]
- **Chapter 1. h2: Who is buying.**

  > Customers, the people who own or control them, and anyone acting for them, identified before the deal goes ahead.² identlayer sends the buyer one link. They prove who they are on their own phone, and the result joins the file with a time and a name.

  Drawing: the buyer's identity sheet at full size.

  Footnote 2: [RE-015, DG-192]
- **Chapter 2. h2: Who is behind a company.**

  > Traced through every layer to the people who hold 25% or more of the shares or voting rights, or who control it in another way. If nobody does, the senior managing official.³

  Drawing: a deeper ownership chain than the home page's: three layers, with a nominee.

  Footnote 3: [DG-177, DG-178, DG-202]
- **Chapter 3. h2: Where the money came from.**

  > In every property transaction, not only the risky ones.⁴ For higher-risk buyers, where the wealth came from as well.

  Drawing: the funds sheet, with the bank and cash split.

  Footnote 4: [RE-030]
- **Chapter 4. h2: Whether a name is on a list.**

  > Customers, owners and related parties screened against the UAE terrorist lists and the UN Security Council consolidated list before the deal,⁵ and again when a list changes.⁶

  Drawing: four names against two lists, as a ruled table.

  Footnotes: 5 [RE-026, RE-052]; 6 [TF-015]. State no deadline in days.
- **Chapter 5. h2: When a payment means a report.**

  > On a freehold sale, cash of AED 55,000 or more in one payment or several; any part paid in a virtual asset; or funds converted from or to one.⁷ identlayer drafts the real estate activity report for your officer, who files it on goAML.

  Moving part: three lines, each drawn as a horizontal rule, and the deal's payment shape moving across them, driven by scroll.

  Footnote 7: [RE-112, RE-113, RE-114, CR-010]. No deadline is stated, because the source gives none.
- **Chapter 6. h2: How long the file is kept.**

  > At least five years, from the most recent of: the end of the relationship, the completed transaction, an inspection, or a final judgment.⁸ identlayer works out the date and moves it when one of them is recorded.

  Footnote 8: [DG-343, ER-100]
- **Closing h2: Bring us a deal you closed last month.** As on the home page. This is the only closing that repeats, and only on the two product pages.

### 10.3 How it works `/how-it-works`

The product at real size, as flat screens on white, each named by the person who sees it. No film.

- **h1 (95): Four people touch one file.**

  Standfirst: "The agent starts it, the buyer fills it in, identlayer checks it, and the compliance officer decides. Here is what each of them sees."
- **h2: Demo Agent starts a deal and sends one link.** Screen: the new deal page, flat, 1:1.

  Caption: "What the agent sees. After this, the agent sees one of three words: With compliance, Cleared or Declined." [brief, section 8]
- **h2: The buyer does their part on a phone.** Screen: the buyer link at 390, drawn on white with no device frame.

  Caption: "Each step says why it is needed before it asks."
- **h2: identlayer checks, and writes it down.** Drawing: the file spine, with times.

  Caption: "Every result joins the file with a time, a name and a fingerprint."
- **h2: Sara Demo decides.** Screen: the decision page at 1:1, without the mist and pills of the product chrome. If the product's own tints are shown, they appear only inside a framed screenshot.
- **h2: After the decision.** A plain paragraph:

  > With the buyer's consent, the buyer file goes to the developer, and every time they open it, it is written to the access log. Names are screened again when a list changes.
- **Closing h2: See it on your own deal.** Button: Book a walkthrough.

### 10.4 What an inspector sees `/inspection`

- **h1 (95): Five years from now, an inspector opens this file.**

  Standfirst: "What they will read, in what order, and how they can tell nothing was changed."
- **Drawing:** the record as paper slips, chained. One slip has been altered, and the break is visible from across the room. This is the page's scroll moment: the slips move apart where the chain breaks.
- **h2: What a fingerprint cannot do.** The paragraph from the home page, at lede size.
- **h2: What is in the file.** A ruled list:
  - the deal and its parties;
  - each check and what it found;
  - each screening run;
  - each decision, with who, when and why;
  - reports and the references your officer recorded;
  - who opened the file.
- **h2: The rest of the programme.** One paragraph:

  > An inspector will also ask for the business-wide risk assessment,¹ written policies, staff training records² and the compliance officer's approval.³ identlayer keeps all four. On inspection day your officer exports them with each deal file in the period as one pack: a ZIP with a PDF index and a manifest that fingerprints each part. The pack also names what identlayer does not hold, such as an independent audit.

  Footnotes: 1 [DG-152], 2 [DG-108], 3 [DG-083].

  The programme records (M8) and the inspection pack export (M7) are built (copy pass, 10 December 2026). The earlier line "An export of the whole programme for inspection day is coming next" is retired.
- **Closing:** Book a walkthrough, with the line "Bring us a deal you closed last month."

### 10.5 Security `/security`

Set as a document. The left rail lists the section heads.

- Section heads are 39 px, with numbered clauses.
- Tables are real tables with ink rules. The status of each control is a word in a column with its icon: "In place", "Built, not connected", "Decided, not built" or "Not decided".
- "Built, not connected" is for code that is written and tested against a stand-in for an outside service whose account and keys do not exist yet: the second factor (Supabase Auth), signed storage links (Supabase Storage), and card billing (Stripe). One line under the tables says so plainly. Emergency access and legal holds are "In place".
- No cards and no chips.

Copy comes from `docs/DATA.md` only, as in `docs/site/DIRECTION.md` section 10.6, with these heads:

1. What we keep and why.
2. What we do not keep.
3. Who can see what.
4. How the record is protected.
5. What is not decided yet.
6. Questions.

The first line of the page, in lede type, not in a callout: "Today identlayer runs only with invented data. Where real data will be hosted, and who processes identity checks, is not decided. We will name both here before we hold any."

### 10.6 Pricing `/pricing`

One screen.

- **h1 (95): What a plan will include.**

  Lede:

  > The real estate workspace for your brokerage: the four checks on every buyer and seller, the report draft when a payment calls for it, the officer's decision under their name, and the record kept for at least five years.

  How identity checks are charged is not decided. Do not state it until the owner does.

- Then one plain line: "Prices are not set yet. Ask us about them on a walkthrough."
- Button: Book a walkthrough.
- No table, no cards, no "Not set yet" cells.

### 10.7 Coming next `/coming-next`

- **h1 (95): Three more kinds of business come next.**

  Lede:

  > Their rules are written into identlayer, and demo workspaces exist for dealers, corporate service providers, and auditors and accountants. They are not offered yet, and we do not publish a date.

- Three anchored h2s (`#precious-metals-and-stones`, `#corporate-service-providers`, `#auditors-and-accountants`). Each has one sentence on who the pack is for, and nothing about rules, thresholds or deadlines, then one link, "What is built today", to the sector's own page (section 10.12).
- A one-field form: "Tell me when it is ready", with the consent line "We will email you once, when this is ready. Nothing else."

### 10.8 Guides `/guides` and `/guides/[slug]`

The index is a contents page: a ruled list of title, source and date. No cards.

Each guide is a feature:

- a display head;
- the answer first, at lede size;
- the rule quoted in mono with footnotes to its rows;
- one drawing;
- "How identlayer handles this" in two sentences.

The six guides, and the rows each may use, are as in `docs/site/DIRECTION.md` section 10.10, including every "not stated" point.

### 10.9 About `/about`

- **h1 (95): Most compliance today is a consultant's templates in a shared folder.**

  Lede:

  > Templates do not run checks, and they do not prove what happened. identlayer replaces them with a record: one file per deal, written as the work is done, decided by a named person, kept for as long as the law asks.

- **h2: The name and the mark.** "The i of identlayer is one bar cut by one blade. The dot is the part that goes with the person; the stem is the part the record keeps." Drawing: the mark at 16, 64 and 256 px, side by side. No construction grid and no dimension lines.
- **h2: Where we are.** The status paragraph from the home page.
- No team, investors, customers, counts or addresses until the owner supplies them.
- Remove `MarkConstruction.tsx` from the page.

### 10.10 Contact `/contact`

- **h1 (95): Bring us a deal you closed last month.**

  Lede: "On a call, we rebuild it in identlayer with invented names. You will see what your file would hold, and what it would be missing."

- The form, in the lede column:
  - fields and licence choices as in `docs/site/DIRECTION.md` section 10.12;
  - button "Request a walkthrough";
  - success message: "Request sent. A person will reply to you by email."
- Right column, a plain paragraph: "A person reads your note and replies by email to agree a time." No response time is promised.

### 10.11 Legal, 404

- **Privacy and terms:** as `docs/site/DIRECTION.md` section 10.14. The "Draft" statement is the first paragraph in lede type, not a tinted card.
- **404:** "This file is not here." (95). Line: "The page may have moved, or the link may be mistyped." One link: "Go to the home page". No illustration.

### 10.12 Sector pages `/precious-metals-and-stones`, `/corporate-service-providers`, `/auditors-and-accountants`

Added in the copy pass (10 December 2026, brief 7.6). One component, `SectorPage`, in the language of `/real-estate`: the editorial hero with a contents list, then chapters, each a cited rule on the left and a drawing at real size on the right.

1. **Hero.** h1 at 95, standfirst, contents list. Each h1 names what that business has to know ("What a dealer has to know about a sale." and its peers), never a promise.
2. **What you can use today** (`#today`). The first section, before any sales argument. A ruled ledger, one row per part of the workspace, each with a status word and its icon: "In place", "Demo organisations only", "Built, not connected", "Not confirmed" or "Not offered yet". The counts (red flags, risk factors, report types) are read from the sector pack, never typed. The last row always reads "Not offered yet": no firm can sign up for these sectors yet. Identity checks always read "Built, not connected".
3. **Who it is for** (`#who`): who supervises them, cited to the DNFBP guidelines, section 2.2. The scope chapters cite the Executive Regulations, Article 3.
4. **Chapters**, from the sector pack only. Dealers: the cash threshold and the dealer report, the parties, who sees the report, the supplier file and gold sourcing. Corporate service providers: the five services in scope, nominees, trusts, and who sees what. Auditors: the five kinds of work in scope, professional secrecy and its carve out, and who sees what.
5. **Closing.** "See the demo workspace on a call." with Book a walkthrough, and the line "Tell me when it opens" to the sector's anchor on `/coming-next`.

Every footnote names its document and is traced to rows in `docs/regulatory/requirements.json` by `src/components/marketing/sectors/cite.ts`; `sectors.test.ts` checks the rows exist, each note names its rows' documents, the amounts match the pack, the ledger matches `src/config/availability.ts`, and the banned words of section 12 are absent. Demo names contain "Demo" and references start with `DEMO-`.

## 11. Regulatory statements on the home page and their rows

| Statement | Rows |
|---|---|
| Identity before the relationship or a one-off transaction | ER-038 |
| Owners of 25% or more, alone or jointly | ER-055 |
| Source of funds in every property transaction | RE-030 |
| At least five years, from the most recent of several events | ER-099, ER-100 |
| Cash of AED 55,000 or more, one payment or several, freehold, reported through goAML to the FIU | CR-004, CR-005, CR-010 |
| Any payment in a virtual asset, no minimum | CR-008 |
| The compliance officer approved by the supervisor before appointment | ER-093 |
| Records available to the authorities immediately on request | FL-058 |

**Product facts used:**

- Agents see only "With compliance", "Cleared" or "Declined" (brief, section 8).
- Decisions are added, never changed (CLAUDE.md rule 2).
- A tampered file is refused on download (brief M5; CHANGELOG, M5).
- Developers receive a buyer file only with the buyer's consent, and every read is logged (brief, section 8; CHANGELOG, M5).
- The developer's file footer is from `apps/compliance/src/messages/en/files.json`.

**Not used, on purpose:** the tipping-off offence (FL-064, ER-075). It concerns suspicious transaction reports, not the real estate activity report.

## 12. Banned patterns

A reviewer rejects any of these on sight. Defend a specific instance in writing, or remove it.

**Copy**

1. Anaphora and rule-of-three headlines, slogan triplets, "Checked, Drafted, Kept" legends.
2. Two-beat slogans ("Three plans. One record.") and "X, not Y" / "It's not just X, it's Y".
3. The two-tone statement paragraph: first sentence ink, the rest grey.
4. "Big statement" sections that say nothing specific.
5. The banned words in section 2. "Every" used more than once on a screen.
6. Placeholder honesty dressed as content: "Pricing is being finalised" as a head, "Not set yet" cells, "Demo data" under each graphic. Say it once, in one line.
7. Promises: "one click", "in minutes", "before you ask", "never miss", "stay compliant", "pass your inspection".
8. Any sentence in which the software approves, clears, files, decides or guarantees.
9. A closing band that repeats the hero, or "Open your first file today."

**Layout**

10. Eyebrow labels and chips above headings ("The deal", "Step 2", "Part 3 of 6", numbered circles).
11. Grids of three or four equal cards with an icon, a bold line and grey text. Feature lists dressed as cards. Three-column "principles".
12. Centred heading, sub and three things, repeated as every section's shape.
13. Pills and tag chips on cards; coloured category pills; sector colours used as decoration; status shown as colour alone.

**Graphics**

14. Dashboard collages: small product cards on a pale stage, fake hashes or chips as texture, tiny UI as decoration.
15. Any hash that is not computed from what is shown next to it.
16. Mist panels on white, soft radial glows, gradient blobs, glassmorphism, drop shadows for depth, grey haze under objects.
17. The same picture twice on the site; the logo motif (tabs) as ornament on empty bands.
18. Construction grids with dimension lines around the logo.
19. Perspective or 3D used so that the text on the object cannot be read.

**Motion**

20. Fade-up on scroll, staggered entrances, hover lifts, parallax, scroll-jacking beyond one moment.
21. Crossfades in which two layers of text show at once.
22. Animated counters with no cause.
23. More than one pinned scroll sequence on a page.

**Mobile**

24. A camera that pans across a desktop drawing.
25. A main button below the first screen.
26. Type under 12 px.
27. A Menu button that does nothing.

## 13. Build notes

- **Copy** lives in `apps/compliance/src/messages/en/marketing.json`. Demo data comes from `graphics/demo.ts`. Add `cashPayments: [25_000, 35_000]` there.
- **The record's fingerprints** are computed at build time or in the browser, with the reference's scheme: SHA-256 over the previous hash, a newline, and then the time, who and what, joined by newlines. They must never be typed by hand.
- **Status** is read from `builtSectorPacks()` at build time, as before.
- **Before shipping any page:**
  - shoot it at 1440 and 390;
  - freeze every film at 0.2 s steps and check that no frame shows overlapping text;
  - run the banned-word check over the messages file;
  - trace every footnote to its row.
