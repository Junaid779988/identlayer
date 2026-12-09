import fs from 'fs';
import { chromium } from '/home/user/identlayer/node_modules/.pnpm/playwright@1.63.0/node_modules/playwright/index.mjs';
const EX = '/home/user/identlayer/docs/brand/v2/explorations/';
const OUT = '/home/user/identlayer/docs/brand/v2/';
const rd = (f) => fs.readFileSync(EX + f, 'utf8');
const uri = (s) => 'data:image/svg+xml;base64,' + Buffer.from(s).toString('base64');
const recolor = (s, c) => s.replace(/fill="#(15203a|15203A)"/g, `fill="${c}"`).replace(/path\{fill:#15203a\}/, `path{fill:${c}}`);
const C = [
  { key: 'A. the cut', dir: 'the-cut', m: 'mark.svg', m16: 'mark-16.svg', m32: 'mark-32.svg', word: 'wordmark.svg', icon: 'app-icon.svg', navMark: false },
  { key: 'B. two cards', dir: 'two-cards', m: 'mark.svg', m16: 'mark-16.svg', m32: 'mark-32.svg', word: 'lockup.svg', icon: 'app-icon.svg', navMark: false },
  { key: 'C. wordmark first', dir: 'wordmark-first', m: 'mark.svg', m16: 'mark-16.svg', m32: 'mark-32.svg', word: 'wordmark.svg', icon: 'app-icon-512.svg', navMark: false },
];
const browser = await chromium.launch();
const p1 = await browser.newPage({ viewport: { width: 64, height: 64 }, deviceScaleFactor: 1 });
async function px(svg, size, bg) {
  await p1.setContent(`<body style="margin:0;background:${bg}"><img src="${uri(svg)}" width="${size}" height="${size}" style="display:block">`);
  await p1.waitForTimeout(30);
  return 'data:image/png;base64,' + (await p1.screenshot({ clip: { x: 0, y: 0, width: size, height: size } })).toString('base64');
}
for (const c of C) {
  for (const k of ['m', 'm16', 'm32', 'word', 'icon']) c[k + 'S'] = rd(c.dir + '/' + c[k]);
  c.z16 = await px(c.m16S, 16, '#fff');
  c.z16d = await px(recolor(c.m16S, '#ffffff'), 16, '#202124');
  c.z32 = await px(c.m32S, 32, '#fff');
}
const tabs = (c, dark) => {
  const bg = dark ? '#202124' : '#dee1e6', act = dark ? '#35363a' : '#fff', fg = dark ? '#e8eaed' : '#3c4043';
  const fav = (dark ? recolor(c.m16S, '#ffffff') : c.m16S);
  const g = (t) => `<div class="tab" style="color:${fg}"><span class="gf" style="background:${dark ? '#5f6368' : '#9aa0a6'}"></span>${t}</div>`;
  return `<div class="bar" style="background:${bg}">${g('Inbox (3)')}<div class="tab act" style="background:${act};color:${fg}"><img src="${uri(fav)}" width="16" height="16">identlayer</div>${g('Calendar')}${g('Docs: Q4 plan')}</div>`;
};
const col = (c) => `<div class="col"><h3>${c.key}</h3>
<div class="sizes">${[[16, 'm16S'], [32, 'm32S'], [64, 'mS'], [256, 'mS']].map(([s, k]) => `<div><img src="${uri(c[k])}" width="${s}" height="${s}"><span>${s}</span></div>`).join('')}</div>
<div class="zoom"><img src="${c.z16}"><img src="${c.z16d}"><img src="${c.z32}" style="width:128px;height:128px"><span>16 px at 1x on white and on a dark tab bar; 32 px at 1x</span></div>
<div class="nav"><img src="${uri(c.wordS)}" style="height:22px"><span>Product</span><span>How it works</span><b>Talk to us</b></div>
<div class="nav sm"><img src="${uri(c.wordS)}" style="height:20px"><span style="margin-left:auto">Menu</span></div>
${tabs(c, false)}${tabs(c, true)}
<div class="print"><div class="ph"><img src="${uri(c.wordS)}" style="height:16px"><div class="r"><b>Buyer file</b><br>DEMO-2026-0142</div></div><div class="rule"></div><div class="facts"><span>Buyer</span><span>Mariam Demo Khalil</span><span>Officer</span><span>Omar Demo Saeed</span></div></div>
<div class="icons"><img src="${uri(c.iconS)}" width="120" height="120" style="border-radius:27px"><img src="${uri(c.iconS)}" width="60" height="60" style="border-radius:13.5px"><img src="${uri(c.iconS)}" width="29" height="29" style="border-radius:6.5px"></div>
</div>`;
const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:56px;font:13px/1.5 Inter,system-ui,sans-serif;color:#56607a;width:1488px;background:#fff}
h1{font:600 22px Inter,system-ui;color:#15203a;margin:0 0 4px}h3{font:600 15px Inter,system-ui;color:#15203a;margin:0 0 20px}
.cols{display:flex;gap:24px;margin-top:32px}.col{flex:1;min-width:0;border:1px solid #e6e9ef;border-radius:16px;padding:24px;display:flex;flex-direction:column;gap:20px}
.sizes{display:flex;align-items:flex-end;gap:20px;height:290px}.sizes div{display:flex;flex-direction:column;align-items:center;gap:6px}
.zoom{display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap}.zoom img{width:128px;height:128px;image-rendering:pixelated;border:1px solid #e6e9ef}.zoom span{font-size:11px}
.nav{display:flex;align-items:center;gap:16px;border:1px solid #e6e9ef;border-radius:10px;padding:16px 20px;color:#3c4560;font-size:13px}.nav span,.nav b{white-space:nowrap}.nav b{margin-left:auto;background:#15203a;color:#fff;border-radius:99px;padding:6px 12px;font-weight:500}.nav.sm{width:340px}
.bar{display:flex;gap:2px;padding:6px 6px 0;border-radius:8px 8px 0 0;overflow:hidden}.tab{display:flex;align-items:center;gap:8px;padding:8px 10px;font:12px system-ui;white-space:nowrap;width:96px;overflow:hidden}.tab.act{border-radius:8px 8px 0 0;width:120px}.gf{width:16px;height:16px;border-radius:50%;flex:none}
.print{border:1px solid #e6e9ef;box-shadow:0 1px 3px rgba(0,0,0,.06);padding:28px 32px;background:#fff;color:#15203a}.ph{display:flex;justify-content:space-between;align-items:flex-end}.r{text-align:right;font-size:11px}.rule{border-top:1px solid #15203a;margin:12px 0}.facts{display:grid;grid-template-columns:auto 1fr auto 1fr;gap:4px 16px;font-size:11px}.facts span:nth-child(odd){color:#8a93a8}
table{border-collapse:collapse;font-size:14px;color:#15203a}td,th{padding:8px 28px 8px 0;border-bottom:1px solid #e6e9ef;text-align:left}th{font-weight:600}.icons{display:flex;gap:20px;align-items:flex-end;background:#c9d1de;padding:20px;border-radius:12px}
</style><h1>identlayer logo v2: three directions on the same tests</h1><p>Each column uses the designer's own files: the 16 px drawing at 16, the 32 px drawing at 32, the master at 64 and 256. Rendered by Playwright at 2x; the pixel blocks are true 1x renders enlarged.</p>
<div class="cols">${C.map(col).join('')}</div>
<h3 style="margin-top:48px">Scores out of 5</h3><table>${[['', 'A. the cut', 'B. two cards', 'C. wordmark first'],['Distinctive and ownable',4,2,2],['Legible at 16 px',4,3,5],['Fit with the business',4,2,3],['Calm confidence',4,3,4],['Craft of the drawing',4,4,4],['Wordmark quality',4,2,3],['Originality',3,2,1],['Total of 35',27,18,22]].map((r,i)=>'<tr>'+r.map(c=>i?`<td>${c}</td>`:`<th>${c}</th>`).join('')+'</tr>').join('')}</table>`;
fs.writeFileSync(OUT + 'compare.html', html);
const pg = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
await pg.goto('file://' + OUT + 'compare.html');
await pg.screenshot({ path: OUT + 'compare.png', fullPage: true });
await browser.close();
