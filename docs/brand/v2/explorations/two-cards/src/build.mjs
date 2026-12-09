// Builds every file in docs/brand/v2/explorations/two-cards from lib.mjs.
//   node docs/brand/v2/explorations/two-cards/src/build.mjs
// Then render the PNGs with render.mjs (Playwright).
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import * as L from './lib.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = (p, s) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s) }
const { ink, cobalt, white, mist } = L.COLOURS
const font = L.loadFont('Medium')
const r2 = (n) => +n.toFixed(2)

// ---------------------------------------------------------------- geometry
const MARK = L.markPath(L.MARK)
const MARK32 = L.markPath(L.MARK32)
const MARK16 = L.markPath(L.MARK16)

const { xHeight: X, mark: MH, space } = L.LOCKUP
const s = X / font.xHeight
const word = L.wordPath(font, { scale: s })
const asc = 1490 * s, desc = 418 * s
const markTop = -(X + MH) / 2 // centred on the x-height band (-X..0)
const k = MH / 64
const lockMark = L.transformPath(MARK, (x, y) => [x * k, markTop + y * k])
const wx = MH + space
const lockWord = L.transformPath(word.d, (x, y) => [wx + x, y])
const top = Math.min(-asc, markTop), bottom = Math.max(desc, markTop + MH)
const LW = r2(wx + word.width), LT = r2(top), LH = r2(bottom - top)
const lockVB = `0 ${LT} ${LW} ${LH}`
// wordmark alone
const WVB = `0 ${r2(-asc)} ${r2(word.width)} ${r2(asc + desc)}`

// ---------------------------------------------------------------- svg files
const svg = (vb, body, w, h, title = 'identlayer') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"${w ? ` width="${w}" height="${h}"` : ''} role="img" aria-label="${title}"><title>${title}</title>${body}</svg>\n`
out('mark.svg', svg('0 0 64 64', `<path fill="${ink}" d="${MARK}"/>`))
out('mark-cobalt.svg', svg('0 0 64 64', `<path fill="${cobalt}" d="${MARK}"/>`))
out('mark-white.svg', svg('0 0 64 64', `<path fill="${white}" d="${MARK}"/>`))
out('mark-32.svg', svg('0 0 32 32', `<path fill="${ink}" d="${MARK32}"/>`, 32, 32))
out('mark-16.svg', svg('0 0 16 16', `<path fill="${ink}" d="${MARK16}"/>`, 16, 16))
out('favicon.svg', svg('0 0 16 16', `<style>path{fill:${ink}}@media (prefers-color-scheme:dark){path{fill:${white}}}</style><path d="${MARK16}"/>`, 16, 16))
out('wordmark.svg', svg(WVB, `<path fill="${ink}" d="${word.d}"/>`))
out('lockup.svg', svg(lockVB, `<path fill="${ink}" d="${lockMark}${lockWord}"/>`))
out('lockup-white.svg', svg(lockVB, `<path fill="${white}" d="${lockMark}${lockWord}"/>`))
const appIcon = (bg, fg, n) => { const m = n * 0.5, o = (n - m) / 2, kk = m / 64
  return svg(`0 0 ${n} ${n}`, `<rect width="${n}" height="${n}" fill="${bg}"/><path fill="${fg}" d="${L.transformPath(MARK, (x, y) => [o + x * kk, o + y * kk])}"/>`, n, n) }
out('app-icon.svg', appIcon(cobalt, white, 512))
out('app-icon-ink.svg', appIcon(ink, white, 512))
out('src/geometry.json', JSON.stringify({ MARK: L.MARK, MARK32: L.MARK32, MARK16: L.MARK16, LOCKUP: L.LOCKUP, TRACK: L.TRACK, KERN: L.KERN,
  paths: { mark64: MARK, mark32: MARK32, mark16: MARK16, lockup: lockMark + lockWord, lockupViewBox: lockVB } }, null, 1))

// ---------------------------------------------------------------- sheet
const inl = (vb, d, h, fill = ink, extra = '') => `<svg viewBox="${vb}" style="height:${h}px;display:block${extra}"><path fill="${fill}" d="${d}"/></svg>`
const lock = (h, fill = ink) => inl(lockVB, lockMark + lockWord, h, fill) // h = box height in px
const lockByX = (xh, fill = ink) => lock(r2(LH * xh / X), fill) // size by x-height in px
const mark = (px, fill = ink) => px < 24 ? inl('0 0 16 16', MARK16, px, fill) : px < 48 ? inl('0 0 32 32', MARK32, px, fill) : inl('0 0 64 64', MARK, px, fill)

// untouched Inter Display Medium for comparison
const raw = (() => { let x = 0, d = ''; const lsb = font.glyphs.i.contours[0].bounds[0]
  for (const ch of 'identlayer') { const g = font.glyphs[ch]; d += L.transformPath(g.contours.map((c) => c.d).join(''), (a, b) => [(x + a - lsb) * s, -b * s]); x += g.advance + L.TRACK }
  return d })()

// construction drawing of the mark, 64 grid at 6 px per unit
const U = 6
let grid = ''
for (let i = 0; i <= 64; i += 4) grid += `<line x1="${i}" y1="0" x2="${i}" y2="64" stroke="${i % 16 ? '#E9ECF3' : '#CBD2E1'}" stroke-width="${0.6 / U * 1.2}"/><line x1="0" y1="${i}" x2="64" y2="${i}" stroke="${i % 16 ? '#E9ECF3' : '#CBD2E1'}" stroke-width="${0.6 / U * 1.2}"/>`
const constr = `<svg viewBox="-1 -1 66 66" style="width:${66 * U}px;display:block">${grid}<path fill="${cobalt}" fill-opacity="0.9" d="${MARK}"/>
<line x1="0" x2="64" y1="32" y2="32" stroke="#fff" stroke-width="0.25" stroke-dasharray="0.8 0.8"/></svg>`
const [cardA, cardB] = L.markPaths(L.MARK)

// pixel-true enlargements are drawn on canvas in the page
const pix = (vb, d, n, zoom, bg = white, fg = ink, label = '') => `<figure class="pix"><canvas data-d="${d}" data-n="${n}" data-vb="${vb}" data-bg="${bg}" data-fg="${fg}" width="${n}" height="${n}" style="width:${n * zoom}px;height:${n * zoom}px"></canvas><figcaption>${label}</figcaption></figure>`

const navLinks = ['Product', 'How it works', 'Sectors', 'Company']

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>identlayer, two cards</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{width:1600px;background:#fff;color:${ink};font-family:'Inter',system-ui,sans-serif;-webkit-font-smoothing:antialiased;font-feature-settings:'cv11','ss01'}
.wrap{padding:96px 80px 120px}
h1{font:600 15px/1.2 Inter;letter-spacing:-0.005em}
.lede{font:400 15px/1.55 Inter;color:#5A6478;max-width:620px;margin-top:8px}
h2{font:600 13px/1 Inter;letter-spacing:0;margin:0 0 20px;color:${ink}}
.k{font:400 12px/1.5 Inter;color:#6B7487}
.sec{margin-top:112px}
.row{display:flex;gap:56px;align-items:flex-end;flex-wrap:wrap}
.panel{border-radius:20px;background:${mist};padding:56px}
.hero{height:520px;display:flex;align-items:center;justify-content:center;border:1px solid #ECEFF5;border-radius:28px;margin-top:40px}
.cap{font:400 12px/1.4 Inter;color:#6B7487;margin-top:12px}
.num{font:400 12px/1.7 'JetBrains Mono',monospace;color:#4A5468}
.pix{display:flex;flex-direction:column;gap:10px}
.pix canvas{image-rendering:pixelated;border:1px solid #E6E9F0;display:block}
figcaption{font:400 12px/1.4 Inter;color:#6B7487}
.tile{border-radius:20px;height:220px;display:flex;align-items:center;justify-content:center;flex:1}
.ctx{border:1px solid #E6E9F0;border-radius:16px;overflow:hidden;background:#fff}
.nav a{font:500 14px/1 Inter;color:#3B4458;text-decoration:none}
.btn{font:500 14px/1 Inter;color:#fff;background:${ink};padding:10px 16px;border-radius:999px}
.mono{font-family:'JetBrains Mono',monospace}
</style></head><body><div class="wrap">

<header style="display:flex;justify-content:space-between;align-items:flex-start">
 <div><h1>identlayer: identity direction "two cards"</h1>
 <p class="lede">Two identical index cards, one turned end for end, laid edge to edge. One stands for the person and one for the record; the two edges between them read as an equals sign, which is the question identlayer asks of every buyer.</p></div>
 <p class="k" style="text-align:right">Exploration, December 2026<br>Not a final mark. Not trademark-cleared.</p>
</header>

<div class="hero">${lockByX(84)}</div>

<section class="sec"><h2>The idea, in three drawings</h2>
<div class="row" style="gap:96px;align-items:center">
 <figure><svg viewBox="-2 -2 68 68" style="width:200px;display:block"><path fill="${ink}" d="${cardA}"/></svg><figcaption style="margin-top:16px">1. An index card: a bar with a half-cut tab</figcaption></figure>
 <figure><svg viewBox="-2 -2 68 68" style="width:200px;display:block"><path fill="${ink}" fill-opacity="0.22" d="${cardA}"/><path fill="${ink}" d="${cardB}"/></svg><figcaption style="margin-top:16px">2. The same card, turned end for end</figcaption></figure>
 <figure><svg viewBox="-2 -2 68 68" style="width:200px;display:block"><path fill="${ink}" d="${MARK}"/></svg><figcaption style="margin-top:16px">3. Laid edge to edge: one shape, and an equals sign</figcaption></figure>
</div></section>

<section class="sec"><h2>Construction: 64 unit grid, 4 unit module</h2>
<div class="row" style="align-items:flex-start;gap:72px">
 ${constr}
 <div class="num">Mark 64 x 64. Two identical cards, the second rotated 180 degrees about (32, 32).<br><br>
 Card bar: 64 x 10, from y 20 to 30<br>
 Tab: 24 x 20, a half-cut tab (24 of 64 is three eighths, a standard tab cut)<br>
 Gap between the cards: 4 (one module)<br>
 Tab outer corner: radius 8 (one third of the tab)<br>
 Every other outer corner: radius 2<br>
 Inner corners: square<br><br>
 The dashed line is the centre of the mark. It runs through the middle of the gap,<br>so in the lockup the gap sits on the middle of the x-height.<br><br>
 Small drawings: 32 px is the main drawing halved (every edge on a whole pixel);<br>
 16 px is redrawn: bars 2, gap 2, tabs 6 x 5, tab corner 1.</div>
</div></section>

<section class="sec"><h2>Wordmark: Inter Display Medium, redrawn in four places</h2>
<div style="display:flex;flex-direction:column;gap:28px">
 <div><svg viewBox="0 ${LT} ${LW} ${LH}" style="height:150px;display:block;opacity:.28"><path fill="${ink}" d="${raw}"/></svg><p class="cap">Inter Display Medium as set, tracking -16 per 2048</p></div>
 <div>${inl(WVB, word.d, 150 * (asc + desc) / LH)}<p class="cap">identlayer wordmark</p></div>
</div>
<div class="num" style="margin-top:28px;columns:2;column-gap:72px;max-width:1300px">
 1. Square dot on the i, as wide as the stem, its top on the ascender line level with d and l. The mark is built from rectangles; a round dot was the only circle in the logo.<br><br>
 2. The t loses its hooked foot and becomes a stem and a bar. Same reason, and it makes "ntl" three clean verticals in a row.<br><br>
 3. The y's tail runs straight on to the descender and is cut level, instead of hooking left. No hooks anywhere in the word: every stroke ends in a straight cut, like the mark.<br><br>
 4. Spacing redrawn by eye: t to l opened by 36 (the t has no foot to fill the space), a to y closed by 34, y to e closed by 26, n to t opened by 4.<br><br>
 Why Inter Display: its large x-height and flat terminals stay crisp at 14 px in a nav bar, and the Medium stem (7.2 units at x-height 36) matches the mark's bar (7.5) in the lockup. The drawing is outlines; no font is needed to show the logo. Inter is under the SIL Open Font License.
</div></section>

<section class="sec"><h2>Lockup</h2>
<div class="panel" style="background:#fff;border:1px solid #ECEFF5;position:relative">
 <div style="position:relative;display:inline-block;margin-right:260px">${lock(190)}
 ${(() => { const h = 190, sc = h / LH; const y = (v) => (v - LT) * sc
   return [[0, 'baseline'], [-X, 'x-height'], [-X / 2, 'middle of x-height = gap of the mark'], [-asc, 'ascender']].map(([v, t]) => `<div style="position:absolute;left:-24px;right:-24px;top:${y(v)}px;border-top:1px dashed ${cobalt};opacity:.55"></div><div class="k" style="position:absolute;left:calc(100% + 32px);top:${y(v) - 9}px;white-space:nowrap;color:${cobalt}">${t}</div>`).join('') })()}
 </div>
 <p class="num" style="margin-top:40px">Mark 48 tall at x-height 36 (4/3), centred on the x-height. Mark to stem of the i: 20. Clear space: the height of the mark's tab (20 units at this scale) on every side.</p>
</div></section>

<section class="sec"><h2>The mark from 16 to 256 px (16 px drawing under 24, 32 px drawing from 24 to 47, main drawing from 48)</h2>
<div class="row" style="gap:48px;align-items:flex-end">${[16, 20, 24, 32, 48, 64, 128, 256].map((p) => `<figure>${mark(p)}<figcaption style="margin-top:10px">${p}</figcaption></figure>`).join('')}</div>
<div class="row" style="gap:40px;margin-top:56px;align-items:flex-start">
 ${pix('0 0 16 16', MARK16, 16, 10, white, ink, '16 px drawing, pixel true')}
 ${pix('0 0 16 16', MARK16, 16, 10, '#202124', white, '16 px, dark tab bar')}
 ${pix('0 0 64 64', MARK, 16, 10, white, ink, 'main drawing at 16 px (not used)')}
 ${pix('0 0 32 32', MARK32, 32, 5, white, ink, '32 px drawing, pixel true')}
</div></section>

<section class="sec"><h2>One colour and reversed</h2>
<div class="row" style="gap:20px;flex-wrap:nowrap">
 <div class="tile" style="background:#fff;border:1px solid #ECEFF5">${lockByX(26, ink)}</div>
 <div class="tile" style="background:${ink}">${lockByX(26, white)}</div>
 <div class="tile" style="background:${cobalt}">${lockByX(26, white)}</div>
 <div class="tile" style="background:${mist}">${lockByX(26, ink)}</div>
</div>
<div class="row" style="gap:20px;flex-wrap:nowrap;margin-top:20px">
 <div class="tile" style="background:#fff;border:1px solid #ECEFF5;height:180px">${mark(96, ink)}</div>
 <div class="tile" style="background:${ink};height:180px">${mark(96, white)}</div>
 <div class="tile" style="background:${cobalt};height:180px">${mark(96, white)}</div>
 <div class="tile" style="background:#fff;border:1px solid #ECEFF5;height:180px">${mark(96, cobalt)}</div>
</div>
<p class="cap">The logo is ink by default. Cobalt is for the app icon and for the mark alone on white. The mark is never two colours.</p></section>

<section class="sec"><h2>App icon, 180 and 512 (shown at 180 pt and at 256 pt with the iOS mask)</h2>
<div class="row" style="gap:56px;align-items:flex-end">
 <figure><img src="app-icon-180.png" style="width:180px;height:180px;display:block"><figcaption style="margin-top:10px">app-icon-180.png, full bleed</figcaption></figure>
 <figure><img src="app-icon-180.png" style="width:180px;height:180px;display:block;border-radius:40px"><figcaption style="margin-top:10px">180, masked</figcaption></figure>
 <figure><img src="app-icon-512.png" style="width:256px;height:256px;display:block;border-radius:57px"><figcaption style="margin-top:10px">512, masked</figcaption></figure>
 <figure><img src="app-icon-ink-512.png" style="width:256px;height:256px;display:block;border-radius:57px"><figcaption style="margin-top:10px">alternative in ink</figcaption></figure>
</div></section>

<section class="sec"><h2>In context</h2>
<p class="k" style="margin-bottom:16px">Browser tabs, 16 px favicon, light and dark</p>
<div class="row" style="gap:24px">
 ${[['#DEE1E6', '#fff', ink, '#3C4043', white], ['#202124', '#35363A', white, '#E8EAED', '#202124']].map(([bar, tab, fg, txt]) => `<div style="background:${bar};padding:8px 8px 0;border-radius:12px 12px 0 0;width:560px;height:44px;display:flex;align-items:flex-end;gap:4px">
  <div style="background:${tab};border-radius:10px 10px 0 0;height:36px;width:240px;display:flex;align-items:center;gap:8px;padding:0 12px">${mark(16, fg)}<span style="font:400 12px Inter;color:${txt}">identlayer</span></div>
  <div style="height:36px;width:200px;display:flex;align-items:center;gap:8px;padding:0 12px"><span style="width:16px;height:16px;border-radius:50%;background:${txt};opacity:.35"></span><span style="font:400 12px Inter;color:${txt};opacity:.7">Inbox</span></div></div>`).join('')}
</div>

<p class="k" style="margin:56px 0 16px">Site navigation at 1440</p>
<div class="ctx" style="width:1440px">
 <div class="nav" style="height:72px;display:flex;align-items:center;justify-content:space-between;padding:0 48px;border-bottom:1px solid #EEF0F4">
  ${lockByX(13)}
  <div style="display:flex;gap:36px">${navLinks.map((l) => `<a>${l}</a>`).join('')}</div>
  <div style="display:flex;gap:24px;align-items:center"><a>Sign in</a><span class="btn">Talk to us</span></div>
 </div>
 <div style="height:300px;padding:88px 48px 0"><div style="font:600 56px/1.05 Inter;letter-spacing:-0.03em;max-width:820px">Know who is buying. Keep the record that shows it.</div><div style="font:400 18px/1.5 Inter;color:#5A6478;margin-top:20px;max-width:620px">For UAE real estate brokers. identlayer gathers the checks and recommends; your compliance officer decides.</div></div>
</div>

<div class="row" style="gap:56px;margin-top:56px;align-items:flex-start">
 <div><p class="k" style="margin-bottom:16px">Site navigation at 390</p>
 <div class="ctx" style="width:390px">
  <div class="nav" style="height:60px;display:flex;align-items:center;justify-content:space-between;padding:0 20px;border-bottom:1px solid #EEF0F4">${lockByX(12)}<a>Menu</a></div>
  <div style="padding:40px 20px 48px"><div style="font:600 34px/1.08 Inter;letter-spacing:-0.025em">Know who is buying. Keep the record that shows it.</div></div>
 </div></div>

 <div><p class="k" style="margin-bottom:16px">Printed buyer file, top of page one (A4 at 96 dpi)</p>
 <div class="ctx" style="width:794px;border-radius:4px;padding:48px 56px 40px">
  <div style="display:flex;justify-content:space-between;align-items:flex-start">
   ${lockByX(9)}
   <div class="mono" style="font-size:10px;line-height:1.6;color:#4A5468;text-align:right">File DEMO-2026-0412<br>Printed 9 Dec 2026, 14:02 GST<br>Page 1 of 6</div>
  </div>
  <div style="border-top:1px solid ${ink};margin-top:28px;padding-top:16px;display:grid;grid-template-columns:repeat(3,1fr);gap:16px">
   ${[['Buyer', 'Demo Buyer Aisha'], ['Brokerage', 'Demo Realty LLC'], ['Unit', 'Demo Tower, unit 1204'], ['Prepared for', 'Demo Officer Omar'], ['Status', 'Awaiting officer decision'], ['Record', 'Append-only, 23 events']].map(([a, b]) => `<div><div style="font:500 9px Inter;color:#6B7487;letter-spacing:.02em">${a}</div><div style="font:500 12px/1.4 Inter;margin-top:3px">${b}</div></div>`).join('')}
  </div>
 </div></div>
</div>
<div class="row" style="gap:56px;margin-top:56px;align-items:flex-start">
 <div><p class="k" style="margin-bottom:16px">Phone home screen, 390 pt wide, 60 pt icons (other apps shown as blank tiles)</p>
 <div style="width:390px;height:560px;border-radius:48px;background:linear-gradient(#B9C3D3,#C9D1DE);padding:72px 27px;display:grid;grid-template-columns:repeat(4,60px);grid-auto-rows:90px;gap:0 28px">
  ${Array.from({ length: 16 }, (_, i) => i === 5 ? `<div style="text-align:center"><img src="app-icon-180.png" style="width:60px;height:60px;border-radius:14px;display:block"><div style="font:500 11px Inter;color:#fff;margin-top:5px;text-shadow:0 1px 2px rgba(0,0,0,.2)">identlayer</div></div>` : `<div><div style="width:60px;height:60px;border-radius:14px;background:rgba(255,255,255,.5)"></div></div>`).join('')}
 </div></div>
</div></section>

<section class="sec"><h2>Beside five well-known marks, at the same height (names only, for scale)</h2>
<div class="row" style="gap:64px;align-items:center">
 ${mark(40)}
 ${['Apple', 'Stripe', 'Linear', 'Notion', 'Vercel'].map((n) => `<div style="height:40px;display:flex;align-items:center;font:500 55px/1 Inter;letter-spacing:-0.02em;color:#B8BFCC">${n}</div>`).join('')}
</div>
<p class="cap">Grey names stand in for the other companies' marks; their marks are not drawn here. All at a 40 px cap height. The identlayer mark at 40 px uses the 32 px drawing.</p></section>

</div>
<script>
for (const c of document.querySelectorAll('canvas[data-d]')) {
  const n = +c.dataset.n, vb = c.dataset.vb.split(' ').map(Number), x = c.getContext('2d')
  x.fillStyle = c.dataset.bg; x.fillRect(0, 0, n, n)
  x.scale(n / vb[2], n / vb[3]); x.fillStyle = c.dataset.fg; x.fill(new Path2D(c.dataset.d))
}
</script></body></html>`
out('sheet.html', html)
console.log('lockup viewBox', lockVB)
