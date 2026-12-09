# Concept: the object

## The idea

The home page is about one thing you can hold: an ink folder for one buyer, Demo Holdings Ltd, with a lagoon index tab. The hero film fills it sheet by sheet, an officer signs, and it closes and gets its number. The page then shows close-ups of the same folder, one idea per screen, ending with the two people who will ask to see it.

## Files

- `index.html`: the whole page. CSS and JS are inline, and the logo is inlined from `apps/compliance/public/brand/logo-lockup.svg`. Fonts are in `fonts/`, copied from `@fontsource-variable/readex-pro` and `@fontsource/ibm-plex-mono`. Serve the folder over http, for example `python3 -m http.server 3411`.
- `?t=<seconds>` freezes the film on that frame (0 to 18.5). `?s=<0..1>` freezes the seal sequence at that point of its scroll.
- `shots/`: `first-*`, `full-*`, `film-*-t*` (seven frames at each width), `seal-*-s*` (four points of the scroll moment), `sec-*` (each section at viewport size).

## Type

- Readex Pro, the brand face, set larger and tighter than the product: hero 66 px / 1.02 at weight 500, tracking -0.032em; section heads 52; closing 76; body 19 / 1.55 at weight 340. On 390: 42, 36, 46 and 17.
- IBM Plex Mono only for things that are identifiers on paper: amounts, passport and licence numbers, hashes, the file number.
- The sheets inside the folder use the same faces at print sizes, so the product's paper and the page's type are one family.
- No eyebrows, no pills, no all-caps. Citations are a 13 px line under the copy that starts with "The rule."

## Grid

12 columns, 24 px gutters, 48 px page padding, 1440 max. Nothing is centred. Each close-up puts copy in four or five columns and lets the object take the other side and run off the page edge: cover right, owners left, money right, decision right and wide, record right on ink, then a 7 + 5 pair. Sections are 168 px apart; the folder is the only thing that interrupts the white.

## Colour

- White page. Ink `#15203A` for type and for the folder board, so the brand colour is the object rather than a fill.
- Lagoon 100 / 700 only on the real estate index tab, where it means the sector, as in the product.
- Cobalt only on the primary button and links.
- One ink section: the record, so the white sheet reads like a page on a lightbox.
- Green and red appear once, in the record check, always with an icon and a word.
- Shading is physical light on one object: a soft gradient on the board and paper, one cast shadow under each object. No glows, blobs or tinted panels.

## Motion

1. **The hero film** (18.5 s, a pure function of `t`, CSS 3D). The folder lies open. Five sheets drop in, each with its own side tab further down the edge: the buyer and signatory, owners (the tree draws itself), money (the AED 60,000 cash total is circled), screening (four "No match" tick in), decision (identlayer's recommendation is printed; the signature is written). The cover swings shut, the camera settles, and a label prints the file number. A caption under the film says what each sheet is, and the six labels under it are a scrubber you can click. Pause and replay control. Under reduced motion the last frame is shown.
2. **The seal** (the one scroll moment, pinned on ink). The record's five entries show "Matches". Scrolling on, someone changes 10:36 to 10:12; the check runs down the page; entries 1 and 2 match, entry 3 says "Changed" and its recomputed hash replaces the stored one, the rest say "Unproven". The third step says what a hash cannot prove. The hashes are real SHA-256 chained over the entries as shown, worked out in the browser, as is the file number on the cover and the buyer file (IL- and the first twelve hex digits of the root, as in `packages/core/src/platform/buyer-file.ts`).

Nothing else moves. No fade-ups, no hover lifts.

## Copy and sources

Every regulatory statement traces to `docs/regulatory/requirements.json`:

- 25% or more owner: ER-055 (Cabinet Resolution 134 of 2025, Article 10(1)(a)).
- Source of funds on every property transaction: RE-030 (real estate guidance, 2.2).
- Cash of AED 55,000 or more, one payment or several, makes a real estate activity report: RE-112, CR-004 (Circular 5 of 2022, item 1).
- Kept at least five years from the latest of the named dates: ER-100, DG-343 (Article 25).
- Screening again when a list changes: TF-015 (shown on the screening sheet as "Screened again whenever a list changes").
- Agents, buyers and developers never learn a report exists: rule 3 of the brief, FL-064. The report draft is mentioned in copy only and never drawn.

The buyer file's wording ("This file shows which checks were done and who decided. It does not show what any check found.") is the product's own, from `apps/compliance/src/messages/en/files.json`. The inspection pack export is not built (M7), so the page says that once, in one plain line, as coming next. The other three sectors get one sentence: "their rules are written, their screens are not." No prices; the Pricing link is in the nav and footer only.

Every person and company is a Demo name. "identlayer" is lower case throughout, including at the start of sentences.

## How it extends to the other pages

The system is: one object per page, shot close, with copy beside it and the source under the copy.

- **Real estate**: the folder's five sheets become five chapters, each a close-up of its sheet with the rule, what identlayer does, and the source row. The REAR chapter shows the payments sheet and an officer-only drawer that is visibly separate from the folder.
- **How it works**: the hero film, longer and slower, with three people's hands in it: the agent starts the folder, the buyer's phone fills two sheets, the officer signs.
- **What an inspector sees**: the record page from the seal section at full size, every entry readable, then "What a hash does not do" set as a page of its own. The inspection pack, once built, is drawn as a box of folders with a manifest on top.
- **Security**: the folder with its sheets and who can open which: the agent sees the cover only, the developer the one-sheet buyer file, the officer everything. Access drawn as what each person physically holds.
- **Pricing**: one sheet, a plain letter: what is included, and that prices will be set with the first brokerages. No designed empty cells.
- **Guides**: each guide is one sheet with its tab, the rule quoted in mono and the source under it. The index is the edge of a stack of tabs.
- **About**: "Why we built it" and the consultant's template folder beside identlayer's folder. No team photos until there is a team to show.
- **Contact**: the closing band as a page: a short form on a single sheet.

## Weaknesses

- **The hero sheets are small.** At 1440 the sheet text is 8 to 11 px after perspective; it reads as a document, not as words. The close-ups exist to fix that, but someone who only sees the first screen learns the shape of the product, not its content.
- **CSS 3D has limits.** The board has no true thickness at the hinge, the cover's shadow is a guess, the sheets do not curl, and the camera move at the close is simple. A rendered or Three.js version with real light would look more like a product photograph. It would also be heavier.
- **It shows a company buyer only.** An individual buyer, a seller, and the agent's side are not on the home page.
- **The signature is a drawn scribble.** It reads as a signature, not as "Layla Demo". It is meant to be illegible, but some will want a clearer one.
- **Close-ups repeat a pattern.** Four sections are "copy beside a tilted sheet". The ink record section and the pair at the end break it, but a fifth sheet would be one too many.
- **The film starts on load** and does not wait for the viewer; on a slow device the first sheets may land before the person is looking.
- **The mobile menu is a placeholder** (a "Menu" button that does nothing), and the 390 hero puts the film between the headline and the lede, so the main button is below the first screen.
- **No real handwriting font.** The tamper edit is shown typed in mono, which is more accurate for a digital change but less dramatic.
- **Not tested** with a screen reader or on Safari; preserve-3d and the mask fade are the likely problems there.
