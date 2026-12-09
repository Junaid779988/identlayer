// Builds the deliverables for the chosen variant (A: the dot of the i is an index tab) and the review sheet.
// Usage: node build.mjs   (writes ../mark.svg, ../mark-mono.svg, ../favicon.svg, ../wordmark.svg, ../lockup.svg, ../sheet.png)
import fs from 'fs';
import { createRequire } from 'module';
import { G, contours, path, tab, rect, rrect, layout, svg, n, INK, COBALT, MIST } from './lib.mjs';
import { variants } from './variants.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('/home/user/identlayer/node_modules/.pnpm/playwright@1.63.0/node_modules/playwright');
const OUT = import.meta.dirname + '/..';

// ---------- wordmark (font units, 1000 per em; baseline at y = 740 so the ascender line is y = 0) ----------
export const P = {
  weight: 500,
  stem: 122,        // stem width of i and l in Readex Pro 500: the module for everything
  tabW: 244,        // 2 x stem
  tabH: 122,        // 1 x stem
  tabR: 50,
  tabTop: 740,      // ascender line of d and l
  track: 0,
  adjust: {},
};
const BASE = 740;
export function wordmark(c, ox = 0, oy = 0) {
  const L = layout(P.weight, { track: P.track, adjust: P.adjust });
  const i = L[0], x0 = -86 + ox; // stem's left edge at x = ox
  const d = path(contours(i.cmds)[0], i.x + x0, BASE + oy) + L.slice(1).map((r) => path(r.cmds, r.x + x0, BASE + oy)).join('');
  const last = L[L.length - 1];
  const width = last.x + last.bbox.maxX - 86;
  return { width, top: 0, bottom: BASE + 210, inner: `<path fill="${c.ink}" d="${d}"/><path fill="${c.accent}" d="${tab(ox, oy + BASE - P.tabTop, P.tabW, P.tabH, P.tabR)}"/>` };
}

// ---------- mark (64 x 64 grid) ----------
export const M = { tileR: 14, stemX: 22, stemW: 10, stemTop: 28, stemBot: 52, tabW: 20, tabH: 10, tabTop: 12, tabR: 5 };
export const F = { tileR: 14, stemX: 20, stemW: 12, stemTop: 28, stemBot: 52, tabW: 24, tabH: 12, tabTop: 12, tabR: 5 }; // every edge on a 4-unit line = whole pixels at 16px
const glyphD = (m, ox = 0, oy = 0, s = 1) => rect(ox + m.stemX * s, oy + m.stemTop * s, m.stemW * s, (m.stemBot - m.stemTop) * s) + tab(ox + m.stemX * s, oy + m.tabTop * s, m.tabW * s, m.tabH * s, m.tabR * s);
// tile + glyph in two colours
export const markTile = (m, tile, glyph, ox = 0, oy = 0, s = 1) => `<path fill="${tile}" d="${rrect(ox, oy, 64 * s, 64 * s, m.tileR * s)}"/><path fill="${glyph}" d="${glyphD(m, ox, oy, s)}"/>`;
// one colour: glyph knocked out of the tile
export const markKnock = (m, col) => `<path fill="${col}" fill-rule="evenodd" d="${rrect(0, 0, 64, 64, m.tileR)}${glyphD(m)}"/>`;
// bare glyph, no tile
export const markBare = (m, stem, tabc) => `<path fill="${stem}" d="${rect(m.stemX, m.stemTop, m.stemW, m.stemBot - m.stemTop)}"/><path fill="${tabc}" d="${tab(m.stemX, m.tabTop, m.tabW, m.tabH, m.tabR)}"/>`;

// ---------- lockup: tile + wordmark ----------
export const LK = { tile: 740, tileY: 0, gap: 250 };
export function lockup(c) {
  const s = LK.tile / 64;
  const w = wordmark(c, LK.tile + LK.gap, -LK.tileY);
  const inner = markTile(M, c.tile, c.glyph, 0, 0, s) + w.inner;
  const width = LK.tile + LK.gap + w.width, height = Math.max(LK.tile, -LK.tileY + w.bottom);
  return { width, height, inner, unitsPerCap: 700 };
}

// ---------- files ----------
const title = (t) => `<title>${t}</title>`;
const wm = wordmark({ ink: INK, accent: COBALT });
const lk = lockup({ ink: INK, accent: COBALT, tile: COBALT, glyph: '#FFFFFF' });
const files = {
  'mark.svg': svg('0 0 64 64', title('identlayer') + markTile(M, COBALT, '#FFFFFF')),
  'mark-mono.svg': svg('0 0 64 64', title('identlayer') + markKnock(M, INK)),
  'favicon.svg': svg('0 0 64 64', title('identlayer') + markTile(F, COBALT, '#FFFFFF')),
  'wordmark.svg': svg(`0 0 ${n(wm.width)} ${wm.bottom}`, title('identlayer') + wm.inner),
  'lockup.svg': svg(`0 0 ${n(lk.width)} ${lk.height}`, title('identlayer') + lk.inner),
};
for (const [f, s] of Object.entries(files)) fs.writeFileSync(`${OUT}/${f}`, s);

// ---------- sheet ----------
const S = (vb, inner, w, h, extra = '') => `<svg viewBox="${vb}" width="${w}" height="${h}" style="display:block;flex:none;${extra}">${inner}</svg>`;
const sizes = [16, 24, 32, 64, 128];
const row = (bg, fn, label, list = sizes) => `<div class="row" style="background:${bg}"><span class="lab" style="${bg === COBALT ? 'color:#fff' : ''}">${label}</span>${list.map((px) => `<div class="cell">${fn(px)}</div>`).join('')}</div>`;
const wordAt = (c, cap, fn = wordmark) => { const w = fn(c); const k = cap / 700; return S(`0 0 ${n(w.width)} ${w.bottom}`, w.inner, w.width * k, w.bottom * k); };
const lockAt = (c, cap) => { const l = lockup(c); const k = cap / 700; return S(`0 0 ${n(l.width)} ${l.height}`, l.inner, l.width * k, l.height * k); };
const colour = { ink: INK, accent: COBALT, tile: COBALT, glyph: '#fff' };
const mono = { ink: INK, accent: INK, tile: INK, glyph: '#fff' };
const rev = { ink: '#fff', accent: '#fff', tile: '#fff', glyph: COBALT };

function finalSection(zoom) {
  const mk = (m) => (px) => S('0 0 64 64', markTile(m, COBALT, '#fff'), px, px);
  return `<h1>C. wordmark direction: chosen candidate A, "the dot of the i is an index tab"</h1>
  <div style="display:flex;gap:40px;align-items:flex-start">
   <div style="flex:none">${S('0 0 64 64', markTile(M, COBALT, '#fff'), 512, 512)}<div class="cap">mark.svg at 512</div></div>
   <div style="flex:1">
    ${row('#fff', (px) => (px <= 24 ? `<span id="fav${px}">${mk(F)(px)}</span>` : mk(M)(px)), 'white (16, 24 use favicon.svg)')}
    ${row('#fff', (px) => `<span id="m${px}">${mk(M)(px)}</span>`, 'white, mark.svg untuned', [16, 24, 32])}
    ${row(MIST, mk(M), 'mist')}
    ${row(COBALT, (px) => S('0 0 64 64', markKnock(px <= 24 ? F : M, '#fff'), px, px), 'reversed')}
    ${row('#fff', (px) => S('0 0 64 64', markKnock(px <= 24 ? F : M, INK), px, px), 'single-colour ink (mark-mono.svg)')}
    ${row('#fff', (px) => S('0 0 64 64', markBare(px <= 24 ? F : M, INK, COBALT), px, px), 'bare glyph, no tile')}
    <div class="row"><span class="lab">pixel-true zoom</span>${zoom}</div>
   </div>
  </div>
  <div class="row" style="gap:64px"><span class="lab">lockup, cap height 28</span>${lockAt(colour, 28)}${lockAt(mono, 28)}<div style="background:${COBALT};padding:16px 24px">${lockAt(rev, 28)}</div><div style="background:${MIST};padding:16px 24px">${lockAt(colour, 28)}</div></div>
  <div class="row" style="gap:64px"><span class="lab">wordmark alone, cap height 28</span>${wordAt(colour, 28)}${wordAt(mono, 28)}<div style="background:${COBALT};padding:16px 24px">${wordAt(rev, 28)}</div><div style="background:${MIST};padding:16px 24px">${wordAt(colour, 28)}</div></div>
  <div class="row"><span class="lab">lockup, cap height 120</span>${lockAt(colour, 120)}</div>
  <div class="row"><span class="lab">wordmark alone, cap height 120</span>${wordAt(colour, 120)}</div>
  <div class="row" style="background:${COBALT}"><span class="lab" style="color:#fff">reversed, cap height 120</span>${lockAt(rev, 120)}</div>
  <div class="row"><span class="lab">single-colour ink, cap height 120</span>${lockAt(mono, 120)}</div>`;
}
function otherSection() {
  let h = `<h1>Round 1 candidates (kept for the record; A was developed)</h1>`;
  for (const v of variants) {
    const w = (c) => { const x = v.word(c); return { width: x.w, bottom: 1050, inner: x.inner }; };
    const m = (c) => (px) => S('0 0 64 64', v.mark(c), px, px);
    const ws = (c, cap) => { const x = w(c); const k = cap / 700; return S(`0 0 ${x.width} 1050`, x.inner, x.width * k, 1050 * k); };
    h += `<h2>${v.title}</h2>
    <div style="display:flex;gap:28px;align-items:center;flex-wrap:wrap">
     ${[16, 24, 32, 64, 128].map(m({ tile: COBALT, glyph: '#fff' })).join('')}
     <div style="background:${MIST};padding:12px;display:flex;gap:16px;align-items:center">${[16, 32, 64].map(m({ tile: COBALT, glyph: '#fff' })).join('')}</div>
     <div style="background:${COBALT};padding:12px;display:flex;gap:16px;align-items:center">${[16, 32, 64].map(m({ tile: '#fff', glyph: COBALT })).join('')}</div>
     ${[16, 32, 64].map(m({ tile: INK, glyph: '#fff' })).join('')}
     ${ws({ ink: INK, accent: COBALT }, 28)}
     <div style="background:${COBALT};padding:10px 16px">${ws({ ink: '#fff', accent: '#fff' }, 28)}</div>
    </div>
    <div style="margin-top:8px">${ws({ ink: INK, accent: COBALT }, 120)}</div>`;
  }
  return h;
}
const page = (zoom) => `<html><body><style>
 body{margin:0;padding:48px;width:1900px;background:#fff;font:13px/1.3 system-ui,sans-serif;color:#56607A}
 h1{font-size:18px;color:#15203A;margin:0 0 28px;font-weight:600} h2{font-size:14px;color:#15203A;margin:36px 0 12px;font-weight:600}
 .row{display:flex;align-items:center;gap:32px;padding:18px 20px;margin-bottom:6px;position:relative}
 .lab{width:200px;flex:none;font-size:12px} .cell{display:flex;align-items:center} .cap{font-size:12px;margin-top:8px}
 .px{image-rendering:pixelated;border:1px solid #E6E9EF}
</style>${finalSection(zoom)}<div style="height:48px"></div>${otherSection()}</body></html>`;

const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 1996, height: 1000 }, deviceScaleFactor: 1 });
await pg.setContent(page(''));
const shots = {};
for (const id of ['fav16', 'fav24', 'm16', 'm24', 'm32']) shots[id] = (await pg.locator('#' + id).screenshot()).toString('base64');
const z = (id, px, k, label) => `<div><img class="px" src="data:image/png;base64,${shots[id]}" width="${px * k}" height="${px * k}"><div class="cap">${label}</div></div>`;
const zoom = z('fav16', 16, 8, 'favicon.svg 16px at 8x') + z('m16', 16, 8, 'mark.svg 16px at 8x (untuned)') + z('fav24', 24, 6, 'favicon.svg 24px at 6x') + z('m32', 32, 4, 'mark.svg 32px at 4x');
await pg.setContent(page(zoom));
await pg.screenshot({ path: `${OUT}/sheet.png`, fullPage: true });
const top = await pg.evaluate(() => document.querySelectorAll('h1')[1].getBoundingClientRect().top);
if (process.argv[2]) { // optional review crops
  await pg.screenshot({ path: process.argv[2] + '-a.png', fullPage: true, clip: { x: 0, y: 0, width: 1996, height: 1000 } });
  await pg.screenshot({ path: process.argv[2] + '-b.png', fullPage: true, clip: { x: 0, y: 1000, width: 1996, height: top - 1000 } });
  await pg.screenshot({ path: process.argv[2] + '-c.png', fullPage: true, clip: { x: 0, y: top, width: 1996, height: 2600 } });
}
await b.close();
console.log('ok', Object.keys(files).join(' '), 'sheet height', top);
