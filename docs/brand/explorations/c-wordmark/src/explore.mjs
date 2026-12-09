import fs from 'fs';
import { createRequire } from 'module';
import { variants } from './variants.mjs';
import { INK, COBALT } from './lib.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('/home/user/identlayer/node_modules/.pnpm/playwright@1.63.0/node_modules/playwright');
const out = process.argv[2];
let html = `<body style="margin:0;padding:32px;font:13px sans-serif;background:#fff;width:1500px">`;
for (const v of variants) {
  const w = v.word({ ink: INK, accent: COBALT });
  const wr = v.word({ ink: '#fff', accent: '#fff' });
  const s = (inner, h, vbw) => `<svg viewBox="0 0 ${vbw} 1050" height="${h}" style="display:block">${inner}</svg>`;
  const m = (c, px) => `<svg viewBox="0 0 64 64" width="${px}" height="${px}">${v.mark(c)}</svg>`;
  html += `<div style="margin-bottom:36px"><div style="color:#56607A;margin-bottom:8px">${v.title}</div>
  <div style="display:flex;gap:40px;align-items:center">${s(w.inner, 150, w.w)}
  ${m({ tile: COBALT, glyph: '#fff' }, 128)}${m({ glyph: INK, dot: COBALT }, 128)}${m({ tile: COBALT, glyph: '#fff' }, 32)}${m({ tile: COBALT, glyph: '#fff' }, 16)}
  <div style="background:${COBALT};padding:12px 20px">${s(wr.inner, 60, w.w)}</div>${s(w.inner, 36, w.w)}</div></div>`;
}
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1564, height: 800 } });
await p.setContent(html); await p.screenshot({ path: out, fullPage: true }); await b.close();
