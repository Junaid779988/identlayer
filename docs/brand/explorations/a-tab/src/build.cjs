// Builds every deliverable in ../ from hand-set coordinates. Run: node src/build.cjs
// Needs only Node and (for sheet.png) Playwright. No font is needed at run time: the
// wordmark outlines were extracted once from Readex Pro (see extract-glyphs.cjs).
const fs = require('fs'), path = require('path');
const { rr, rrHole, mapPath, G, n } = require('./lib.cjs');
const OUT = path.join(__dirname, '..');
const COB = '#2E48D6', INK = '#15203A', MIST = '#F5F7FA', LINE = '#E6E9EF';
const P = process.env.P ? JSON.parse(process.env.P) : {};

/* ---------- final mark: the card-i ---------- */
// 64 x 64 grid. Tab: 12 x 10, top radius 4. Gap 6. Card: 20 x 36, bottom radius 6.
const M = Object.assign({ x0: 22, x1: 42, tabW: 12, tabTop: 6, tabBot: 16, cardTop: 22, bot: 58, tr: 4, r: 6 }, P.M || {});
const cardI = m => rr(m.x0, m.tabTop, m.x0 + m.tabW, m.tabBot, [m.tr, m.tr, 0, 0]) + rr(m.x0, m.cardTop, m.x1, m.bot, [0, 0, m.r, m.r]);
const MARK = cardI(M);
// 16 px drawing: every edge on a whole pixel (4 units). Tab 4 x 3 px, gap 2 px, card 6 x 9 px.
const M16 = { x0: 20, x1: 44, tabW: 16, tabTop: 4, tabBot: 16, cardTop: 24, bot: 60, tr: 6, r: 6 };
const MARK16 = cardI(M16);
// Tile (app icon, favicon): cobalt card, the card-i reversed out of it.
const TILE = rr(2, 2, 62, 62, 15) + rrHole(25, 13, 34, 21, [3, 3, 0, 0]) + rrHole(25, 26, 39, 51, [0, 0, 5, 5]);
// Favicon: full-bleed tile, glyph on whole pixels. Tab 4 x 3 px, gap 2 px, card 6 x 7 px.
const FAV = rr(0, 0, 64, 64, 14) + rrHole(20, 8, 36, 20, [6, 6, 0, 0]) + rrHole(20, 28, 44, 56, [0, 0, 6, 6]);

/* ---------- wordmark ---------- */
const WEIGHT = P.weight || 600, TRACK = P.track === undefined ? -6 : P.track;
const KERN = { la: -10, ay: -12, ye: -10 }; // the font's own pairs
function setWord(text, opts = {}) {
  const g = G[WEIGHT]; let x = 0, d = '', right = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], gl = g[ch]; let gd = gl.d;
    if (i === 0) x = -gl.bb[0];
    if (ch === 'i' && opts.tabDot) { // tittle redrawn as an index tab, flush with the stem's leading edge
      const stem = gd.split('Z')[0] + 'Z', [sl, sr] = gl.stem, t = opts.tabDot;
      gd = stem + mapPath(rr(sl, -t.y1, sl + (sr - sl) * t.w, -t.y0, [t.r, t.r, 0, 0]), 1, 0, 0, -1);
    }
    d += mapPath(gd, 1, x, 0); right = x + gl.bb[2];
    x += gl.adv + TRACK + (KERN[ch + text[i + 1]] || 0);
  }
  return { d, width: right };
}
const XH = 529; // flat x-height of the i stem at weight 600 (round letters overshoot to 540)

/* ---------- lockups ---------- */
// Primary: the mark is the i of the word. Card height = x-height, so 1 grid unit = 529/36 font units.
function lockupPrimary(capPx, markFill, textFill, pad = 0) {
  const s = capPx / 700, u = XH / (M.bot - M.cardTop) * s; // px per grid unit
  const w = setWord('dentlayer');
  const mw = (M.x1 - M.x0) * u, gap = (P.gap || 108) * s;
  const top = (M.bot - M.tabTop) * u, desc = 230 * s;
  const W = mw + gap + w.width * s + 2 * pad, H = top + desc + 2 * pad, base = pad + top;
  return { W, H, svg: `<path fill="${markFill}" d="${mapPath(MARK, u, pad - M.x0 * u, base - M.bot * u)}"/><path fill="${textFill}" d="${mapPath(w.d, s, pad + mw + gap, base, -s)}"/>` };
}
// Secondary: tile plus the full word (for app-like contexts where the tile is already present).
function lockupTile(capPx, markFill, textFill, pad = 0) {
  const s = capPx / 700, w = setWord('identlayer', { tabDot: P.tabDot || { y0: 640, y1: 790, r: 56, w: 1 } });
  const th = 1000 * s, u = th / 60, gap = 330 * s;
  const base = pad + th / 2 + (XH / 2) * s; // x-height centred on the tile
  const W = th + gap + w.width * s + 2 * pad, H = th + 2 * pad;
  return { W, H, svg: `<path fill="${markFill}" d="${mapPath(TILE, u, pad - 2 * u, pad - 2 * u)}"/><path fill="${textFill}" d="${mapPath(w.d, s, pad + th + gap, base, -s)}"/>` };
}
const wrap = (o, title) => `<svg xmlns="http://www.w3.org/2000/svg" width="${n(o.W)}" height="${n(o.H)}" viewBox="0 0 ${n(o.W)} ${n(o.H)}" role="img" aria-label="identlayer">${title ? `<title>${title}</title>` : ''}${o.svg}</svg>`;
const markSvg = (d, fill, size = 64, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="identlayer"${extra}><path fill="${fill}" d="${d}"/></svg>`;

/* ---------- rejected candidates, kept for the sheet ---------- */
function cardWithTab({ x0, x1, yTab, yTop, y1, r, tx0, tx1, tr }) {
  return `M${x0 + r} ${yTop}H${tx0}V${yTab + tr}A${tr} ${tr} 0 0 1 ${tx0 + tr} ${yTab}H${tx1 - tr}A${tr} ${tr} 0 0 1 ${tx1} ${yTab + tr}V${yTop}H${x1 - r}` +
    `A${r} ${r} 0 0 1 ${x1} ${yTop + r}V${y1 - r}A${r} ${r} 0 0 1 ${x1 - r} ${y1}H${x0 + r}A${r} ${r} 0 0 1 ${x0} ${y1 - r}V${yTop + r}A${r} ${r} 0 0 1 ${x0 + r} ${yTop}Z`;
}
const CANDS = [
  { key: 'final', name: 'Final: card-i. The tab is the dot, the card is the stem.', d: MARK, d16: MARK16, final: true },
  { key: 'slot', name: 'Rejected 1: slot-i. Tab is the dot, the stem is cut from the card. Reads as a jerrycan or a thumbs-up.', d: cardWithTab({ x0: 8, x1: 56, yTab: 6, yTop: 18, y1: 58, r: 8, tx0: 18, tx1: 30, tr: 4 }) + rrHole(18, 28, 30, 48, 0) },
  { key: 'badge', name: 'Rejected 2: tab badge. The whole mark is one tab with an i cut out. Reads as an arch or a capital A.', d: rr(10, 6, 54, 58, [14, 14, 0, 0]) + rrHole(27, 16, 37, 25, [3.5, 3.5, 0, 0]) + rrHole(27, 31, 37, 58.1, 0) },
  { key: 'il', name: 'Rejected 3: il. Initials of ident and layer as tab-topped stems. Reads as a bar chart.', d: rr(12, 12, 26, 24, [5, 5, 0, 0]) + rr(12, 32, 26, 58, 0) + rr(36, 6, 52, 58, [5, 5, 0, 0]) },
  { key: 'notch', name: 'Rejected 4: notch-i. The dot is a tab-shaped notch in a square card. Reads as a floppy disk.', d: rr(6, 6, 58, 58, 13) + rrHole(20, 5.9, 32, 17, [0, 0, 4, 4]) + rrHole(20, 26, 32, 46, 0) },
  { key: 'id', name: 'Rejected 5: id. The d is a card with its tab as ascender. Legible, but two-letter id marks are common.', d: rr(4, 8, 14, 18, [4, 4, 0, 0]) + rr(4, 26, 14, 58, 0) + `M32 26H50V10A4 4 0 0 1 54 6H56A4 4 0 0 1 60 10V48A10 10 0 0 1 50 58H32A10 10 0 0 1 22 48V36A10 10 0 0 1 32 26Z` + rrHole(32, 36, 50, 48, 3) },
];
function lockupSide(c, capPx, markFill, textFill) { // generic mark-then-word lockup for rejected candidates
  const s = capPx / 700, w = setWord('identlayer'), mh = 1.32 * 740 * s, k = mh / 64, gap = 0.3 * mh, base = 58 * k;
  return wrap({ W: mh + gap + w.width * s, H: base + 240 * s, svg: `<path fill="${markFill}" d="${mapPath(c.d, k, 0, 0)}"/><path fill="${textFill}" d="${mapPath(w.d, s, mh + gap, base, -s)}"/>` });
}

/* ---------- write deliverables ---------- */
if (!process.env.NOWRITE) {
  fs.writeFileSync(path.join(OUT, 'mark.svg'), markSvg(MARK, COB) + '\n');
  fs.writeFileSync(path.join(OUT, 'mark-mono.svg'), markSvg(MARK, INK) + '\n');
  fs.writeFileSync(path.join(OUT, 'mark-tile.svg'), markSvg(TILE, COB) + '\n');
  fs.writeFileSync(path.join(OUT, 'favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="${COB}" d="${FAV}"/></svg>\n`);
  const pad = 28 / 700 * 0; // no padding baked in; clear space is the user's job (see NOTES.md)
  fs.writeFileSync(path.join(OUT, 'lockup.svg'), wrap(lockupPrimary(120, COB, INK, pad)) + '\n');
  fs.writeFileSync(path.join(OUT, 'lockup-mono.svg'), wrap(lockupPrimary(120, INK, INK, pad)) + '\n');
  fs.writeFileSync(path.join(OUT, 'lockup-tile.svg'), wrap(lockupTile(120, COB, INK, pad)) + '\n');
}

/* ---------- sheet ---------- */
(async () => {
  if (process.env.NOSHEET) return;
  const { chromium } = require('/opt/node-tools/node_modules/playwright');
  const outPng = process.env.SHEET || path.join(OUT, 'sheet.png');
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 400, height: 200 }, deviceScaleFactor: 1 });
  const raster = async (inner, s) => { await p.setContent(`<body style="margin:0;background:#fff"><div id="x" style="width:${s}px;height:${s}px;line-height:0">${inner}</div></body>`); return (await p.locator('#x').screenshot()).toString('base64'); };
  const at = (c, s, fill) => markSvg(s <= 20 && c.d16 ? c.d16 : c.d, fill, s);
  const zoom = (b64, label) => `<div class="cell"><img class="z" width="128" height="128" src="data:image/png;base64,${b64}"><span>${label}</span></div>`;
  let html = `<html><body style="margin:0;padding:40px;background:#fff;font:13px/1.4 system-ui;color:#56607A"><style>
  .row{display:flex;align-items:flex-end;gap:28px;margin:18px 0}.cell{display:flex;flex-direction:column;align-items:flex-start;gap:8px}
  .pad{padding:28px;border-radius:12px}.cand{border-top:1px solid ${LINE};padding:28px 0 44px}h2{font:600 20px system-ui;color:${INK};margin:0 0 8px}
  img.z{image-rendering:pixelated;border:1px solid ${LINE}}.col{display:flex;flex-direction:column;gap:36px}</style>
  <h1 style="font:600 28px system-ui;color:${INK};margin:0 0 6px">identlayer logo exploration A: the tab</h1><p style="margin:0 0 24px">Final candidate first, then the rejected sketches under the same tests. Zooms are pixel-true rasters scaled with nearest-neighbour.</p>`;
  for (const c of CANDS) {
    const z16 = await raster(at(c, 16, COB), 16), z32 = await raster(at(c, 32, COB), 32);
    const lk = (cap, mf, tf) => c.final ? wrap(lockupPrimary(cap, mf, tf)) : lockupSide(c, cap, mf, tf);
    html += `<div class="cand" id="c-${c.key}"><h2>${c.name}</h2><div class="row">` +
      [16, 24, 32, 64, 128].map(s => `<div class="cell">${at(c, s, COB)}<span>${s}${s === 16 && c.d16 ? ' (tuned)' : ''}</span></div>`).join('') +
      zoom(z16, '16 at 8x') + zoom(z32, '32 at 4x') +
      `<div class="cell pad" style="background:${MIST}">${at(c, 96, COB)}<span>on mist</span></div>` +
      `<div class="cell pad" style="background:${COB}">${at(c, 96, '#fff')}<span style="color:#fff">reversed</span></div>` +
      `<div class="cell pad" style="border:1px solid ${LINE}">${at(c, 96, INK)}<span>one colour ink</span></div></div>`;
    if (c.final) {
      const f16 = await raster(markSvg(FAV, COB, 16), 16), f32 = await raster(markSvg(FAV, COB, 32), 32);
      html += `<div class="row"><div class="cell">${markSvg(FAV, COB, 16)}<span>favicon 16</span></div><div class="cell">${markSvg(FAV, COB, 32)}<span>32</span></div>` + zoom(f16, 'favicon 16 at 8x') + zoom(f32, 'favicon 32 at 4x') +
        `<div class="cell" style="background:#202124;padding:12px 14px;border-radius:8px;flex-direction:row;align-items:center;gap:8px">${markSvg(FAV, COB, 16)}<span style="color:#E8EAED">identlayer</span></div>` +
        `<div class="cell" style="background:#DEE1E6;padding:12px 14px;border-radius:8px;flex-direction:row;align-items:center;gap:8px">${markSvg(FAV, COB, 16)}<span style="color:#202124">identlayer</span></div>` +
        [64, 128].map(s => `<div class="cell">${markSvg(TILE, COB, s)}<span>tile ${s}</span></div>`).join('') + `</div>`;
    }
    html += `<div class="row" style="align-items:center;gap:56px"><div class="cell"><div style="outline:1px dashed ${LINE}">${at(c, 512, COB)}</div><span>512</span></div><div class="col">` +
      `<div class="cell">${lk(28, COB, INK)}<span>lockup, 28px cap height</span></div><div class="cell">${lk(120, COB, INK)}<span>lockup, 120px cap height</span></div>` +
      `<div style="display:flex;gap:28px;align-items:center"><div class="cell pad" style="background:${MIST}">${lk(28, COB, INK)}</div><div class="cell pad" style="background:${COB}">${lk(28, '#fff', '#fff')}</div><div class="cell pad" style="border:1px solid ${LINE}">${lk(28, INK, INK)}</div></div>` +
      (c.final ? `<div style="display:flex;gap:40px;align-items:flex-end"><div class="cell">${wrap(lockupTile(28, COB, INK))}<span>tile lockup, 28px</span></div><div class="cell">${wrap(lockupTile(64, COB, INK))}<span>tile lockup, 64px</span></div></div>` : '') +
      `</div></div></div>`;
  }
  await p.setViewportSize({ width: 2100, height: 900 });
  await p.setContent(html + '</body></html>');
  await p.screenshot({ path: outPng, fullPage: true });
  if (process.env.CROPS) for (const k of process.env.CROPS.split(',')) await p.locator('#c-' + k).screenshot({ path: outPng.replace('.png', `-${k}.png`) });
  await b.close(); console.log('wrote', outPng);
})();
