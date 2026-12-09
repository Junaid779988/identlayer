# identlayer.com: the site system

For whoever builds the next marketing page. Read `DIRECTION.md` and `DECISION.md` first; this file says how the pieces built for the home page fit together and how to reuse them. Where this file and DIRECTION.md differ, the owner decisions at the top of `docs/BUILD_BRIEF.md` win, then this file.

## Where things live

| What | Where |
| --- | --- |
| Routes | `apps/compliance/src/app/(marketing)/` |
| Layout (skip link, nav, footer, MotionRoot) | `src/app/(marketing)/layout.tsx` |
| Components | `src/components/marketing/` |
| Styles | `src/components/marketing/marketing.css` (imported once by the layout) |
| Copy | `src/messages/en/marketing.json` |
| Assets | `apps/compliance/public/site/` |
| Design values | `packages/ui/tokens.css`, exposed as utilities in `packages/ui/theme.css` |

Component folders:

- `site/`: shell and building blocks. `SiteNav`, `SiteFooter`, `parts.tsx` (`Section`, `Heading`, `Lead`, `CtaPair`, `ArrowLink`, `Arrow`, `Caption`), `Facts`, `Closing`, `links.ts` (every href the site uses), `sectors.ts` (sector key and colour).
- `motion/`: `ease.ts`, `Reveal`, `ScrollSequence`, `MotionRoot`.
- `graphics/`: product pictures built from markup, each a pure function of progress. Import from `graphics/index.ts`.
- `film/`: the hero film (`timeline.ts`, `HeroFilm`, `FilmPlayer`).
- `home/`: the home page sections, one file each.

## Rules that do not change

- Pages are static server components. Only motion is client side: `SiteNav`, `MotionRoot`, `ScrollSequence`, `FilmPlayer`. Do not add another client component for a page; extend these.
- No animation library. Motion is CSS custom properties written from the timelines in `graphics/timelines.ts` and `film/timeline.ts`.
- Every `var()` used for motion falls back to the finished state, so no script, reduced motion and a failed hydration all show the finished picture.
- Logical properties only. Theme utilities first; if a value repeats, add a token to `tokens.css` and `theme.css` (small additive edit, re-read the file first).
- Copy: sentence case, no em dashes, no prices, the primary action reads "Get started" and goes to `ROUTES.start`. Every regulatory statement must trace to a row in `docs/regulatory/requirements.json`. The software recommends, a named officer decides. A report draft only appears inside a view labelled as the officer's. Demo names contain "Demo" (see `graphics/demo.ts`).

## Building a section

```tsx
import { Section, Heading, Lead, ArrowLink } from '@/components/marketing/site/parts'
import { Reveal } from '@/components/marketing/motion/Reveal'

<Section tone="mist" labelledBy="inspection-h">
  <Reveal><Heading id="inspection-h">{t.title}</Heading></Reveal>
  <Reveal step={1}><Lead>{t.lead}</Lead></Reveal>
  <Reveal step={2}><InspectionPack play label={g.pack} /></Reveal>
</Section>
```

- `tone`: `canvas` for words, `mist` for product. Change tone only where the content changes kind.
- Section rhythm comes from `--section-top` (160 px desktop, smaller on tablets and phones in the CSS). Do not add margins between sections.
- Text widths: headings and leads carry their own measure. Do not set widths on them per page.
- Copy: add a key to `marketing.json` under the page's name and read it with `getTranslations` from `next-intl/server`, as `page.tsx` does. Never write copy inline in a component.

## Motion vocabulary

One easing family, defined twice so CSS and JS agree:

| Name | CSS | JS (`motion/ease.ts`) | Use |
| --- | --- | --- | --- |
| out | `--ease-out` | `OUT` = cubic-bezier(0.22, 1, 0.36, 1) | entrances, everything that arrives |
| in-out | `--ease-in-out` | `INOUT` = cubic-bezier(0.65, 0, 0.35, 1) | camera moves, things that travel |
| linear | | `LIN` | progress bars, typing |

Durations are tokens: `--motion-hover`, `--motion-enter`, `--motion-reveal`, `--motion-hero`, `--motion-stagger`. Distances: `--rise-enter`, `--rise-reveal`.

`r(t, start, duration, ease)` returns 0 to 1 for a segment of a timeline. Timelines are built from it and nothing else.

### Reveal

`<Reveal as="li" step={0..3}>` fades and rises an element once, when a quarter of it is in view. `step` staggers siblings by `--motion-stagger`. It only animates when `@media (scripting: enabled) and (prefers-reduced-motion: no-preference)`; otherwise the element is simply there. Use it for words and cards, at most once per element, never on the hero.

### Behaviour classes

Inside a graphic, an element's motion is one class plus `bind('name')`, which points `--o` at a timeline variable:

| Class | 0 | 1 |
| --- | --- | --- |
| `mk-fade` | transparent | visible |
| `mk-rise` | transparent, 18 px down | in place |
| `mk-slide` | transparent, offset on the inline axis | in place |
| `mk-pop` | transparent, scale 0.92 | in place |
| `mk-draw` | SVG stroke undrawn | drawn |
| `mk-grow-x`, `mk-grow-y` | scaled to 0 on that axis | full |
| `mk-gone` | visible | hidden (for things that leave) |

### Graphics

Every graphic in `graphics/` takes `GraphicProps`:

- `progress` (0 to 1, default 1): the frame the server renders.
- `play` (true or seconds): plays from 0 to 1 once when scrolled into view (MotionRoot).
- `drive={[from, to]}`: inside a `ScrollSequence`, runs over that part of the scroll.
- `inherit`: reads variables from an enclosing element (used by the film and the journey).
- `label`: one or two sentences for screen readers. The picture inside is `aria-hidden`.

To add a graphic: write `fooAt(t, v)` in `timelines.ts` that fills `v` with `--name: 0..1` values using `r()`, register it in `GRAPHICS` with its duration, then write the markup with `<Graphic name="foo">` and behaviour classes. Check it at progress 0, 0.5 and 1 before using it anywhere.

### ScrollSequence

```tsx
<ScrollSequence name="journey" steps={4} labelledBy="how-h">
  <div data-seq-stage>...cards...</div>
  <ol><li data-seq-chapter>...</li>...</ol>
</ScrollSequence>
```

Progress `p` runs 0 to `steps`; chapter k is centred at p = k + 1, measured from the middle of its words (on phones, from just under the sticky stage). It writes the timeline variables, `--seq`, and `--act` on each chapter. Under reduced motion `p` snaps to whole chapters. Render the server style from `varsAt(name, x)` so the first paint matches.

## The hero film

- `film/timeline.ts`: `filmAt(t)` for t in 0 to 20 seconds returns variables per slot (`root`, `deal`, `pay`, `report`, `file`, `spine`). Slots keep names from colliding. `CHAPTERS` drives the legend; `FOCUS` keyframes drive depth (`--fL`, `--fC`, `--fS`), the light (`--lx`) and the camera (`--zoom`, `--cam` on phones).
- `POSTER_T = 18.6` is the frame the server renders, the no-script frame, the reduced-motion frame and the poster image.
- `FilmPlayer` plays it with requestAnimationFrame, only while on screen and the tab is visible, writes only changed values, and fits the 1060 x 512 drawing to the stage with `--fs`. Under 1024 px it becomes a camera on one column.
- Change the story in `timeline.ts` only. The markup in `HeroFilm.tsx` should not need to change.

QA parameters on any page that renders the film:

- `?t=8.5` freezes the film at 8.5 s.
- `?film=1` shows the stage alone, full window (used for the video export).
- `window.seekFilm(t)` in the console or Playwright seeks and freezes.

## Video export

With the dev server running:

```sh
cd apps/compliance
node scripts/site/render-hero-film.mjs http://localhost:3301 /path/to/scratch/frames
```

Captures 1200 frames at 1920 x 1080 (60 fps, 20 s), writes `public/site/hero-poster.png` at `POSTER_T`, and encodes `public/site/hero.mp4` (H.264, yuv420p, faststart) and `public/site/hero.webm` (VP9). Extract a few frames from both files with ffmpeg and look at them before committing.

## Screenshots

```sh
cd apps/compliance
NEXT_DIST_DIR=.next-site npx next dev -p 3301   # separate dist dir, do not share another agent's
node scripts/site/shoot.mjs http://localhost:3301 ../../docs/screens/site / 1440,1024,820,390 1
REDUCED=1 node scripts/site/shoot.mjs ...        # same, with reduced motion
```

For each width it writes the first screen, the full page (after scrolling through so every reveal has run), the film at six moments and one journey shot per chapter. Look at every image. The checks that have caught real bugs so far: text clipped at 1024, horizontal overflow at 390, chapter words hidden under the sticky stage on phones, and stale panes in the film from a doubled animation loop.

## Breakpoints

| Width | What changes |
| --- | --- |
| 1100 and up | full nav |
| under 1100 | menu button and sheet (DIRECTION says 1024; the links do not fit at 1024 to 1099) |
| under 1024 | film becomes a camera on one column; journey stacks; pack grid is one column |
| under 640 | phone type sizes |

## Sector pages (added with /real-estate and /sectors/[slug])

- Styles for the two sector routes are in `src/components/marketing/sector/sector.css`, imported by those routes only, so they do not collide with edits to `marketing.css`. Class prefix `re-` (real estate) and `se-` (sector pages).
- What the site says about a sector comes from `sectorStage(id)` in `site/sectors.ts`: `open` (built, and sign-up offers it), `written` (built, sign-up does not offer it yet: shown as "Coming next") or `not_built`. Keep `OPEN_FOR_SIGN_UP` equal to what onboarding lets a firm choose (`BROKERAGE_SECTOR` in `src/server/usecases/onboarding.ts`). The home sector cards use the same function.
- Every regulatory sentence on the sector pages is listed with its rows in `sector/trace.ts`; `sector/trace.test.ts` fails if a row or a message key disappears. Trigger wording, retention events, check names and source documents are read from the pack itself.
- New timelines: `checks` (scroll-scrubbed buyer file, four chapters), `decide` (the officer's moment only), `rear` (cash passes AED 55,000, the draft is made), `triggers`, `licence`. `BuyerFile` takes `timeline` and `label`.
- `ScrollSequence` and `scripts/site/shoot.mjs` now ignore chapter children with no box (a picture hidden at that width). `shoot.mjs` reads `WAIT` (ms) before the full-page shot.
