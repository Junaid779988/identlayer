# identlayer.com: the site system, version 2

For whoever builds the next marketing page. Read `docs/site/v2/DIRECTION.md` first (it governs), then look at `docs/site/v2/reference/index.html` (the look) and `docs/site/v2/AUDIT.md` (what went wrong with the first build). This file says how the pieces built for the home page fit together and how to reuse them. The home page, `apps/compliance/src/app/(marketing)/page.tsx`, is the worked example: when in doubt, read how it does it.

## Where things live

| What | Where |
| --- | --- |
| Routes | `apps/compliance/src/app/(marketing)/` |
| Layout: skip link, nav, footer | `src/app/(marketing)/layout.tsx` |
| Site furniture, nav, footer, closing, links | `src/components/marketing/site/` |
| Motion primitives | `src/components/marketing/motion/` |
| The hero film | `src/components/marketing/film/` |
| Drawings and demo data | `src/components/marketing/graphics/` |
| Home sections and the home citation map | `src/components/marketing/home/` |
| Styles, all of them | `src/components/marketing/site/site.css` (imported once by the layout) |
| Copy | `src/messages/en/marketing.json`: `meta`, `site`, `home`; the other top-level keys belong to pages not yet rebuilt |
| Exported film, poster | `apps/compliance/public/site/` |
| Scripts | `apps/compliance/scripts/site/shoot.mjs`, `export-hero.mjs` |
| Design values | `packages/ui/tokens.css`; the site's own values are the block marked "Marketing site v2" |
| Pricing, about, contact, legal, 404 | `src/components/marketing/company/` (styles, the mark drawing, the legal page, citation map) and `contact/` (the walkthrough form) |

## The rules that shape every page

- **A page is a feature about the sale of unit 1804.** Ink rule, display head, lede, footnotes that cite the article, one drawn object, at most one thing that moves.
- **Three levels of type carry a page:** display (76 to 149), lede (25), footnote (13, mono). Nothing between 28 and 49 px outside a drawing. Never a bold line over two grey lines.
- **Asymmetric, on the 12-column grid.** Copy is never centred.
- **White and ink.** Cobalt only for the filled button, footnote numbers, the crossed cash line and the line under the deciding officer's name. No tints, mist, gradients, glows or shadows. One ink section per page.
- **The software recommends; a named officer decides.** It checks, follows, adds up, drafts, recommends, keeps, refuses. It never approves, clears, files, decides or guarantees, in any sentence.
- **Every regulatory statement has a footnote and a row** in `docs/regulatory/requirements.json`. No row, no sentence.
- **Demo names contain "Demo".** Prices are not set. Only the real estate workspace is usable; the other three kinds of business "come next".
- **Banned words and patterns:** DIRECTION.md sections 2 and 12. `home/cite.test.ts` checks the banned words over `meta`, `site` and `home`; extend its list to your page's keys.

## Grid and tokens

`.ed-wrap` is the page width (1440 max, 48 px margins; 20 px under 760). `.ed-grid` is 12 columns with 24 px gutters (4 columns, 16 px, under 760). Under 760 every grid child takes the full width automatically.

Tokens added for the site, in `packages/ui/tokens.css`:

| Token | Value | Use |
| --- | --- | --- |
| `--text-display-4xl` / `3xl` / `2xl` / `xl` | 149 / 119 / 95 / 76 | Display heads (`Head size`) |
| `--text-lede`, `--text-note` | 25, 13 | Lede, footnotes |
| `--weight-display-light`, `--weight-display-section` | 260, 270 | Display weights |
| `--weight-lede`, `--weight-site-body`, `--weight-site-strong` | 320, 340, 450 | Text weights |
| `--tracking-display-tight`, `--tracking-display-section`, `--leading-display-tight`, `--leading-lede` | | Display and lede setting |
| `--site-max`, `--site-margin`, `--site-gutter` | 1440, 48, 24 (phone: 20, 16) | The grid |
| `--site-section-gap` | 96 at every width (was 176, phone 120, until the surfaces pass of 11 December 2026: brief 6.5 "64 between page sections (96 on marketing pages)"; question 272) | Space above each section |
| `--site-ink-pad` | 144 (phone 96) | Padding inside the ink section |
| `--site-nav-h` | 80 (phone 64) | Nav height; sticky stages sit under it |
| `--site-drawing-gap` | 104 (phone 56) | A drawing under its copy |
| `--motion-paper` | 850ms | A sheet sliding into the folder |
| `--radius-sheet-tab` | 8 | Sheet tabs in drawings |
| `--on-ink-body`, `--on-ink-2`, `--on-ink-3`, `--on-ink-link`, `--on-ink-ok`, `--on-ink-changed`, `--on-ink-rule` | | Inside the ink section only; all AA on ink (`scripts/check-contrast.mjs`) |
| `--sheet-edge` | `#d5d9e2` | Where paper meets paper in a drawing |

The on-ink colours are also Tailwind utilities (`text-on-ink-2`, `bg-on-ink-rule`) and appear on `/design`. Logical properties only: `inset-inline-start`, `margin-block-start`, `border-inline-start`, never left or right. Put a new value in tokens.css before using it twice.

## Furniture: `site/type.tsx`

All server components.

```tsx
<Section id="files" className="ed-files" labelledBy="files-head">   {/* 96 px above, ink rule, 12-column grid */}
  <Head id="files-head" size="3xl">{t('title')}</Head>             {/* 4xl hero only; 3xl one statement per page; 2xl section heads (default); xl page heads and closing */}
  <Notes scope="files" notes={[{ n: '1', text: say(t, 'notes.n1', 'files') }]} />
  <Lede><p>{say(t, 'p1', 'files')}</p></Lede>                       {/* 25 px */}
</Section>
```

- `Section rule={false}` drops the ink rule (the ink section has none).
- `Body` is 20 px body copy, for the column beside a head. `Label` is the 14 px line over a drawing ("Sara Demo, compliance officer, sees").
- `Button href variant="fill" | "line"`: the cobalt pill is the page's main action, the ink outline is secondary. `TextLink` is a text link with a rule under it.
- **Placement is CSS, per section.** Give the section a class and place its children in `site.css`, as the home sections do (`.ed-owners .ed-head { grid-column: 1 / 8 }`). The standard placements: head 1 to 8 with body 9 to 12 bottom-aligned; lede 5 to 11 with notes 1 to 3; drawings across all 12.
- `Closing` (`site/Closing.tsx`) is "Bring us a deal you closed last month." Use it on the home page and the two product pages only. It takes an optional `title` and `body`.

### Messages: `site/rich.tsx`

`say(t, key, scope)` renders a message with every demo name, amount and citation filled in, and these tags:

| Tag | Renders |
| --- | --- |
| `<n>4</n>` | A cobalt footnote marker linking to `#{scope}-note-4` |
| `<b>..</b>` | The one bold sentence of a standfirst |
| `<u>..</u>` | The cobalt rule under the deciding officer's name |
| `<m></m>`, `<d></d>` | A line break on phones only, on wider screens only |

`plain(t, key)` gives plain text with the same placeholders, for `aria-label`s.

Placeholders available everywhere: `{buyer}`, `{holding}`, `{ownerOne}`, `{ownerTwo}`, `{officer}`, `{agent}`, `{seller}`, `{brokerage}`, `{property}`, `{building}`, `{unit}`, `{file}`, `{licence}`, `{price}`, `{bank}`, `{cash}`, `{cashOne}`, `{cashTwo}` (from `graphics/demo.ts`) and `{cr134}`, `{circular}`, `{fiu}`, `{line}` (from `home/cite.ts`). Three-word names ("Demo Holdings Ltd", "Cabinet Resolution No") cannot be typed into the message file: its sentence-case test reads them as Title Case. Amounts are formatted in code. `{line}` is the AED 55,000 cash threshold read from the real estate pack, so the site cannot disagree with the engine.

Footnote numbers restart per page, and a note printed twice on one page uses a different `scope` each time.

### Citations

Every regulatory sentence on a page is listed in that page's citation map, message key to rows, like `home/cite.ts`, with a test like `home/cite.test.ts` that fails when a key or a row disappears. Copy the pair for your page.

## Motion: `motion/`

Three kinds per page at most: one film or one scroll moment, one user-driven demonstration, and the nav rule (built into the nav). Nothing fades up on scroll, nothing staggers, nothing lifts on hover.

- `ease.ts`: `clamp01`, `easeOut`, `easeInOut`, `ramp(x, start, span)`. Pure.
- `useScrollMoment(runwayRef, paint)`: the page's one scroll moment. Make the runway `<div className="ed-pin">` (210vh) with `<div className="ed-stage">` inside (sticky under the nav). `paint(p)` receives 0 to 1 once per frame; write custom properties or `textContent` straight to the DOM and keep React state for the few changes that alter words. `?p=0.4` freezes it; reduced motion paints `p = 1`. Put the drawing as a pure function of `p` in its own file with a test, like `graphics/cash.ts`.
- `frozenParam('t')`, `prefersReducedMotion()`: for a film's `?t=` freeze and its reduced-motion still.
- Server-render the end state, so the page reads complete before and without script. The cash moment's server render is the crossed line with the draft shown.

The film (`film/`) is a pure `frame(t)` in `film.ts`, the server markup in `Film.tsx`, and the player in `FilmPlayer.tsx`, which listens for `edfilm:seek` so the export script can step it. Inner pages have no film.

## Drawings: `graphics/`

- `demo.ts`: the one sale, and `DEMO_WORDS` for messages. Never type a demo name or amount into a component; take it from here.
- `record.ts`: the record's SHA-256 chain, `chain()`, `compare()`, `groups()`. It runs in Node and the browser. Never type a hash: every fingerprint on the site is worked out from the words next to it.
- `Ownership.tsx`: the home page's ownership chain, a wide SVG and a separate tall SVG for phones.
- `CashMoment.tsx` with `cash.ts`: the cash line.
- `Ledger.tsx`: the record with the tamper button.

How a drawing is made, from the reference: paper is white with a 1 px ink border; rows inside are ruled with `--line`; lines are 1.5 px ink with filled arrowheads; large light numerals carry the meaning; labels are Readex, captions mono. No rounded cards except the folder tab (10), sheet tabs (8) and pill buttons. Status is an icon and a word. Give the drawing `role="img"` and an `aria-label` that says what it shows, and `aria-hidden` on its parts. On a phone draw a tall version; never scale the desktop drawing down. **No picture appears twice on the site**: the film, the ownership chain, the cash line, the decision, the record and the two readers belong to the home page. Inner pages draw their own (DIRECTION.md, section 10).

Vertical tab labels: put `writing-mode` on an inner `span.ed-vertical`, never on the tab itself, or the tab's logical sides turn with it.

## The v1 folder

Gone. Every page is on the v2 system and `src/components/marketing/v1/` has been deleted with its styles, fake hashes and message keys (`pricingPage`, `sectors`, the old `about`, `contact`, `legal` and `notFound` shapes). Do not bring any of it back.

## Checking a page

1. `pnpm --filter @identlayer/compliance typecheck`, and the tests: `npx vitest run src/i18n src/components/marketing` from `apps/compliance`.
2. A dev server of your own: `NEXT_DIST_DIR=.next-<you><port> npx next dev -p <port>` from `apps/compliance`. Never `next build` while another workflow is running (the `.next` folder is shared). Stop the server and delete your dist folder when done.
3. `node scripts/site/shoot.mjs http://localhost:<port> <outDir> pages /your-route` shoots first screen and full page at 1440, 1024, 820 and 390. Other modes: `film`, `cash`, `record`, `menu` (home only). Look at every shot.
4. Freeze any moving part at 0.2 s or 0.05 `p` steps and check that no frame shows text over text.
5. Trace every footnote to its row. Run the banned-word check over your keys.

## Exporting the film

`node scripts/site/export-hero.mjs http://localhost:<port> <framesDir>` renders `film(t)` at 1920 x 1080, 30 fps, 16 s plus a 2 s hold, and writes `public/site/hero.mp4` (H.264, yuv420p, faststart), `hero.webm` (VP9) and `hero-poster.png` (the last frame). The site plays the live film; the files are for email, slides and social posts, and the poster is the home page's Open Graph image. It also writes `hero.json` (film pass): a hash of the film's words (`marketing.home.film` without `alt` and the play control's labels), a hash of the film's sources that are not words (`FILM_SOURCES`: `Film.tsx`, `film.ts`, `graphics/demo.ts`, `graphics/record.ts`, `home/cite.ts`), the commit it was exported from, and each file's size and hash; `src/components/marketing/film/hero-export.test.ts` fails when the words or those sources no longer match the export. The mp4 is the home page's `og:video` (`seo.tsx`), so re-export whenever the film's words change, and look at a frame at each caption before keeping the files.

## Metadata, sitemap and sharing

- **Every marketing page is listed once** in `src/components/marketing/site/pages.ts` (path, route folder, message namespace, display head, whether it is indexed). A page calls `export const generateMetadata = () => pageMetadata('key')` and renders `<PageLd page="key" />` once; a guide uses `guideMetadata(slug)` and `<GuideLd slug={slug} />` (`site/seo.tsx`). Never type metadata or JSON-LD by hand on a page.
- **Structured data** (`site/ld.ts`): Organization and WebSite on the home page, SoftwareApplication on the home and real estate pages with no `offers` (prices are not set), Article for each guide with `dateModified` set to the day it was checked and no publish date, and a BreadcrumbList on every inner page.
- **`src/app/sitemap.ts`** lists the indexed pages and the guides; drafts (privacy, terms) are noindex and left out. **`src/app/robots.ts`** keeps crawlers out of the product surfaces, the auth pages, `/l/`, `/f/`, `/api/`, `/dev/` and `/design`. **`src/app/manifest.ts`** uses `public/brand/icon-192.png` and `icon-512.png`, drawn by `scripts/site/icons.mjs` from `docs/brand/src/identity.json`.
- **Open Graph cards** are drawn by `src/app/og/[...path]/route.tsx` with next/og at build time: the page as a sheet in a file, its name on the index tab (the footer's name for it), its display head, its address in mono. The home page shares the film poster instead. The card's colours are copies of tokens in `og/tokens.ts`, checked against `tokens.css`; the fonts are static cuts in `og/fonts/` (Readex Pro at 270, IBM Plex Mono 400, both OFL).
- **`site/seo.test.ts`** fails when a page under `(marketing)` is missing from `pages.ts`, is not wired to the helper, is missing from the sitemap, or prints an em dash or a Title Case heading. A new page: add it to `pages.ts`, wire it, run the test.
