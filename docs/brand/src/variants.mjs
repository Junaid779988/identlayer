import { chromium } from '/home/user/identlayer/node_modules/.pnpm/playwright@1.63.0/node_modules/playwright/index.mjs';
import { markPath, wordPath } from './geometry.mjs';
const V = JSON.parse(process.argv[2]); const out = process.argv[3];
const svg = (d, fill = '#2E48D6', vb = '0 0 64 64') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"><path fill="${fill}" d="${d}"/></svg>`;
const uri = (s) => 'data:image/svg+xml;base64,' + Buffer.from(s).toString('base64');
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1700, height: 800 } });
let h = '<style>body{margin:24px;font:12px system-ui}.r{display:flex;gap:20px;align-items:center;margin:14px 0}.z{image-rendering:pixelated;width:128px}</style>';
for (const [name, p, wp] of V) {
  const d = markPath(p); 
  await page.setContent(`<body style="margin:0"><img src="${uri(svg(d))}" width=16 height=16 style="display:block">`);
  const px = 'data:image/png;base64,' + (await page.screenshot({ clip: { x: 0, y: 0, width: 16, height: 16 } })).toString('base64');
  const w = wordPath({ x: 48 + (wp?.gap ?? 20), ...(wp || {}) });
  const lock = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${w.width + 80} 92"><path fill="#2E48D6" d="${markPath(p, -8, 0)}"/><path fill="#15203A" d="${w.d}"/></svg>`;
  h += `<div class="r"><b style="width:90px">${name}</b><img src="${uri(svg(d))}" width=200><img src="${uri(svg(d))}" width=48><img src="${uri(svg(d))}" width=32><img class="z" src="${px}"><img src="${uri(lock)}" height=150><img src="${uri(lock)}" height=34></div>`;
}
await page.setContent(h); await page.screenshot({ path: out, fullPage: true }); await b.close();
