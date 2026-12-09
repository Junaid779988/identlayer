// Writes ../sheet.html from geometry.json, then renders ../sheet.png at 2x with Playwright.
const fs = require('fs'), path = require('path');
const OUT = path.resolve(__dirname, '..');
const g = JSON.parse(fs.readFileSync(path.join(__dirname, 'geometry.json')));
const { MARK, MARK16, box, X, A, wordmark: WD } = g;
const MARK32 = 'M10 4H14V3H18V2H22V9H18V10H14V11H10Z M10 14H14V13H18V12H22V31H10Z';
const INK = '#15203a', COB = '#2e48d6', MIST = '#f5f7fa', LINE = '#e6e9ef', INK2 = '#56607a', INK3 = '#8a93a8';
// wordmark at a given ascender height in px (ascender to baseline = A units)
const vbW = `${box.x} ${box.y} ${box.w} ${box.h}`;
const word = (h, fill = INK, extra = '') => { const s = h / A; return `<svg ${extra} width="${(box.w * s).toFixed(1)}" height="${(box.h * s).toFixed(1)}" viewBox="${vbW}" style="display:block"><path fill="${fill}" d="${WD}"/></svg>`; };
// mark at a given box size (32 grid), switching drawings like the component would
const mark = (px, fill = INK) => { const d = px < 24 ? MARK16 : (px < 40 ? MARK32 : MARK); const vb = px < 24 ? '0 0 16 16' : '0 0 32 32';
  return `<svg width="${px}" height="${px}" viewBox="${vb}" style="display:block"><path fill="${fill}" d="${d}"/></svg>`; };
const tile = (px, bg = INK, fg = '#fff', r = 0.225) => `<svg width="${px}" height="${px}" viewBox="0 0 512 512" style="display:block"><rect width="512" height="512" rx="${512 * r}" fill="${bg}"/><g transform="translate(102.4 107.2) scale(9.6)"><path fill="${fg}" d="${MARK}"/></g></svg>`;

const grid = (() => { let s = ''; for (let i = 0; i <= 32; i++) { const w = i % 4 === 0 ? 0.06 : 0.03; s += `<line x1="${i}" y1="0" x2="${i}" y2="32" stroke="#b9c3d6" stroke-width="${w}"/><line x1="0" y1="${i}" x2="32" y2="${i}" stroke="#b9c3d6" stroke-width="${w}"/>`; } return s; })();
const pts = [[10,4],[22,1],[22,8],[10,11],[10,14],[22,11],[22,31],[10,31]];
const construction = `<svg width="448" height="448" viewBox="-1 -1 34 34" style="display:block;background:#fff">${grid}
 <path fill="${COB}" fill-opacity=".9" d="${MARK}"/>
 <line x1="4" y1="7" x2="28" y2="1" stroke="${INK}" stroke-width=".06" stroke-dasharray=".3 .3"/>
 <line x1="4" y1="14.5" x2="28" y2="8.5" stroke="${INK}" stroke-width=".06" stroke-dasharray=".3 .3"/>
 ${pts.map(([x,y])=>`<circle cx="${x}" cy="${y}" r=".32" fill="#fff" stroke="${INK}" stroke-width=".08"/>`).join('')}
</svg>`;

// wordmark construction
const wc = (() => { const pad = 260; const W = box.w + pad*2; const lines = [[0,'baseline 0'],[-X,'x-height 520'],[-650,'t 650'],[-716,'i 716'],[-A,'ascender 740'],[210,'descender 210']];
  return `<svg width="100%" viewBox="${box.x - pad} ${box.y - 30} ${W} ${box.h + 60}" style="display:block">
  ${lines.map(([y,t])=>`<line x1="${box.x - pad}" x2="${box.x + box.w + pad}" y1="${y}" y2="${y}" stroke="#c8d0de" stroke-width="2"/><text x="${box.x + box.w + pad - 6}" y="${y - 8}" font-size="22" text-anchor="end" fill="${INK3}" font-family="Inter">${t}</text>`).join('')}
  <path fill="${INK}" d="${WD}"/></svg>`; })();

const chip = (t) => `<span class="chip">${t}</span>`;
const section = (title, body, note = '') => `<section><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;

// the idea: a chirograph, drawn plainly
const t = Math.tan(14.036 * Math.PI / 180);
const idea = (() => { const W = 300, H = 400, cy = 205, sep = 22; const lines = (y0) => [0,1,2,3,4,5].map(i => `<rect x="36" y="${y0 + i*20}" width="${[220,200,228,160,212,120][i]}" height="6" rx="3" fill="#c9d0dc"/>`).join('');
  const cutY = (x) => cy - (x - W/2) * t;
  const top = `M0 0H${W}V${cutY(W)}L0 ${cutY(0)}Z`, bot = `M0 ${cutY(0)}L${W} ${cutY(W)}V${H}H0Z`;
  return `<svg width="${W+40}" height="${H+sep+40}" viewBox="-20 -20 ${W+40} ${H+sep+40}">
  <path d="${top}" fill="#fff" stroke="#cfd5e0" stroke-width="1.5"/>${lines(36)}
  <g transform="translate(0 ${sep})"><path d="${bot}" fill="#fff" stroke="#cfd5e0" stroke-width="1.5"/>${lines(276)}</g>
  <path d="M0 ${cutY(0)}L${W} ${cutY(W)}" stroke="${COB}" stroke-width="2.5"/><path d="M0 ${cutY(0)+sep}L${W} ${cutY(W)+sep}" stroke="${COB}" stroke-width="2.5"/>
  </svg>`; })();
const tabbar = (dark) => { const bg = dark ? '#202124' : '#dee1e6', tabBg = dark ? '#35363a' : '#fff', fg = dark ? '#e8eaed' : '#202124', fav = dark ? '#fff' : INK;
  return `<div style="background:${bg};padding:8px 8px 0;border-radius:10px 10px 0 0;width:720px;display:flex;gap:2px;align-items:flex-end">
  <div style="background:${tabBg};border-radius:8px 8px 0 0;height:34px;width:240px;display:flex;align-items:center;gap:8px;padding:0 12px;font:12px Inter;color:${fg}">${mark(16, fav)}<span>identlayer · Buyer files</span><span style="margin-left:auto;opacity:.6">×</span></div>
  <div style="height:34px;width:200px;display:flex;align-items:center;gap:8px;padding:0 12px;font:12px Inter;color:${fg};opacity:.75"><span style="width:16px;height:16px;border-radius:3px;background:${dark?'#5f6368':'#bdc1c6'}"></span><span>Another tab</span></div></div>
  <div style="background:${tabBg};width:720px;height:40px;border-bottom:1px solid ${dark?'#000':LINE};display:flex;align-items:center;padding:0 12px;box-sizing:border-box"><div style="background:${dark?'#202124':'#f1f3f4'};border-radius:16px;height:28px;flex:1;font:13px Inter;color:${fg};display:flex;align-items:center;padding:0 14px;opacity:.85">identlayer.example/app</div></div>`; };

const navLinks = ['Product', 'How it works', 'Coming next', 'Security'];
const nav1440 = `<div class="frame" style="width:1440px"><div style="height:72px;display:flex;align-items:center;padding:0 48px;border-bottom:1px solid ${LINE}">
 ${word(22)}<div style="display:flex;gap:32px;margin-left:56px;font:500 14px Inter;color:${INK2}">${navLinks.map(l=>`<span>${l}</span>`).join('')}</div>
 <div style="margin-left:auto;display:flex;gap:20px;align-items:center;font:500 14px Inter"><span style="color:${INK2}">Sign in</span><span style="background:${INK};color:#fff;border-radius:999px;padding:9px 18px">Talk to us</span></div></div>
 <div style="padding:96px 48px 104px;text-align:center"><div style="font:600 64px/1.05 'Inter Display';letter-spacing:-1.6px;color:${INK}">Know who is buying.<br>Keep the record that proves it.</div>
 <div style="font:400 19px/1.5 Inter;color:${INK2};margin-top:20px">Compliance for UAE real estate brokers. The software recommends; your named officer decides.</div></div></div>`;
const nav390 = `<div class="frame" style="width:390px"><div style="height:56px;display:flex;align-items:center;padding:0 20px;border-bottom:1px solid ${LINE}">${word(19)}
 <svg style="margin-left:auto" width="22" height="22" viewBox="0 0 22 22"><path d="M3 7h16M3 15h16" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/></svg></div>
 <div style="padding:40px 20px 48px"><div style="font:600 34px/1.1 'Inter Display';letter-spacing:-.8px;color:${INK}">Know who is buying. Keep the record that proves it.</div>
 <div style="font:400 16px/1.5 Inter;color:${INK2};margin-top:14px">Compliance for UAE real estate brokers.</div></div></div>`;

const print = `<div class="frame" style="width:794px;padding:56px 64px 40px;box-sizing:border-box;box-shadow:0 1px 3px rgba(21,32,58,.08)">
 <div style="display:flex;align-items:flex-end;justify-content:space-between;padding-bottom:18px;border-bottom:1.5px solid ${INK}">${word(16)}
 <div style="text-align:right;font:500 11px/1.5 Inter;color:${INK2}"><div style="font:600 15px Inter;color:${INK};letter-spacing:-.1px">Buyer file</div>DEMO-2026-0142</div></div>
 <div style="display:grid;grid-template-columns:150px 1fr 150px 1fr;row-gap:8px;margin-top:18px;font:11px/1.5 Inter;color:${INK}">
 <span style="color:${INK3}">Buyer</span><span>Mariam Demo Khalil</span><span style="color:${INK3}">Prepared</span><span>9 December 2026</span>
 <span style="color:${INK3}">Property</span><span>Demo Tower, unit 1204</span><span style="color:${INK3}">Brokerage</span><span>Demo Realty</span>
 <span style="color:${INK3}">Decision</span><span>For the named officer</span><span style="color:${INK3}">Officer</span><span>Omar Demo Saeed</span></div>
 <div style="margin-top:22px;height:6px;width:60%;background:#eef0f4;border-radius:3px"></div><div style="margin-top:10px;height:6px;width:48%;background:#eef0f4;border-radius:3px"></div></div>`;

const apps = ['Mail','Calendar','Photos','Camera','Maps','Notes','Files','Settings','Clock','Weather','Wallet'];
const phone = `<div style="width:390px;height:520px;border-radius:44px;background:#b8c4d4;padding:56px 24px 0;box-sizing:border-box;position:relative;overflow:hidden">
 <div style="position:absolute;top:16px;left:32px;font:600 15px Inter;color:#fff">9:41</div>
 <div style="display:grid;grid-template-columns:repeat(4,60px);justify-content:space-between;row-gap:22px">
 ${apps.slice(0,5).map(a=>`<div style="text-align:center"><div style="width:60px;height:60px;border-radius:13.5px;background:#e9edf3"></div><div style="font:11px Inter;color:#fff;margin-top:5px">${a}</div></div>`).join('')}
 <div style="text-align:center">${tile(60)}<div style="font:11px Inter;color:#fff;margin-top:5px">identlayer</div></div>
 ${apps.slice(5,11).map(a=>`<div style="text-align:center"><div style="width:60px;height:60px;border-radius:13.5px;background:#e9edf3"></div><div style="font:11px Inter;color:#fff;margin-top:5px">${a}</div></div>`).join('')}
 </div><div style="position:absolute;bottom:16px;left:16px;right:16px;height:88px;border-radius:30px;background:rgba(255,255,255,.3);display:flex;align-items:center;justify-content:space-around">
 ${[0,1,2].map(()=>`<div style="width:60px;height:60px;border-radius:13.5px;background:#e9edf3"></div>`).join('')}${tile(60)}</div></div>`;

const others = ['Apple', 'Stripe', 'Linear', 'Notion', 'Revolut'];
const scale = (h) => `<div style="display:flex;align-items:flex-end;gap:56px">${word(h)}${others.map(n=>`<span style="font:500 ${Math.round(h/0.727)}px/0.8 Inter;letter-spacing:-.02em;color:#b5bcc9">${n}</span>`).join('')}</div>`;

const sizes = [16, 20, 24, 32, 48, 64, 128];
const row = (bg, fg, label) => `<div class="row" style="background:${bg}"><span class="rl" style="color:${bg===INK||bg===COB?'#fff':INK2}">${label}</span>${sizes.map(s=>mark(s, fg)).join('')}</div>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><title>identlayer: the cut</title><style>
*{box-sizing:border-box}body{margin:0;background:#fff;color:${INK};font:14px/1.5 Inter;-webkit-font-smoothing:antialiased}
main{width:1600px;padding:96px 80px 120px}h1{font:600 15px Inter;margin:0 0 6px}h2{font:600 13px Inter;margin:0 0 20px;color:${INK}}
section{margin-top:96px}.note{color:${INK2};margin:-12px 0 24px;max-width:860px}.panel{border:1px solid ${LINE};border-radius:20px;padding:56px}
.row{display:flex;align-items:center;gap:48px;padding:28px 40px;border-radius:16px;margin-bottom:8px}.rl{width:150px;font-size:12px}
.frame{background:#fff;border:1px solid ${LINE};border-radius:12px;overflow:hidden}.cap{font-size:12px;color:${INK3};margin-top:10px}
.lead{font:400 22px/1.5 Inter;letter-spacing:-.2px;max-width:880px;color:${INK}}.k{font:12px/1.7 'JetBrains Mono';color:${INK2}}
</style></head><body><main>
<h1>identlayer</h1><div style="color:${INK2};font-size:13px">Identity exploration: the cut. Drawn on a 32 unit grid; wordmark drawn from scratch, not set in a typeface.</div>

<div class="panel" style="margin-top:40px;height:560px;display:flex;align-items:center;justify-content:center">${word(128)}</div>

${section('The idea', `<div style="display:flex;gap:80px;align-items:center">${idea}
<div><p class="lead">In medieval England an agreement was often written out twice on one sheet of parchment and cut apart between the copies, and each party kept a half. The chirograph was proved by laying the halves together: only the true pair met along the cut.</p>
<p class="lead" style="color:${INK2}">The identlayer i is that sheet. One bar, one blade: the dot is the half that goes with the person, the stem is the half the record keeps, and the same angle runs through every letter that rises above the x-height.</p></div></div>`)}

${section('Mark construction', `<div style="display:flex;gap:64px;align-items:flex-start">${construction}
<div class="k" style="padding-top:8px">grid&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;32 x 32 units; at 32 px one unit is one pixel<br>bar&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;12 wide, x 10 to 22, base y 31<br>blade&nbsp;&nbsp;&nbsp;&nbsp;rises 1 in 4 (14.04 degrees), left to right<br>top cut&nbsp;&nbsp;(10,4) to (22,1)<br>dot&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;7 units tall at every point<br>gap&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;3 units, measured upright<br>stem&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;(10,14) to (22,11), down to 31<br>corners&nbsp;&nbsp;none rounded: every edge is either cut or the sheet's own<br>path&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;${MARK}</div></div>`)}

${section('Wordmark construction', `<div class="panel" style="padding:32px 24px">${wc}</div>`,
 'Drawn from rectangles, rings and one cut, in units where the x-height is 520, ascender 740, stem 92, horizontals 80, bowls a squared ellipse. The tops of i, d, t and l are cut by the same blade as the mark. Nothing at the x-height is cut, so the word stays calm.')}

${section('The mark from 16 to 128 px', `${row('#fff', INK, 'Ink on white')}${row(MIST, COB, 'Cobalt on mist')}${row(INK, '#fff', 'White on ink')}${row(COB, '#fff', 'White on cobalt')}`,
 'Under 24 px the 16 px drawing is used; from 24 to 39 px the 32 px drawing; above that the master.')}

${section('Hinted drawings', `<div style="display:flex;gap:48px;align-items:flex-end">
<div><img src="favicon-16.png" width="192" style="image-rendering:pixelated;display:block;border:1px solid ${LINE}"><div class="cap">16 px: bar 6, dot 4, gap 2, blade as one 1 px step</div></div>
<div><img src="favicon-32.png" width="384" style="image-rendering:pixelated;display:block;border:1px solid ${LINE}"><div class="cap">32 px: bar 12, blade as three 4 px treads</div></div>
<div style="display:flex;gap:24px;align-items:flex-end"><img src="favicon-16.png" width="16" style="display:block"><img src="favicon-32.png" width="32" style="display:block"><div class="cap">actual size</div></div></div>`)}

${section('App icon', `<div style="display:flex;gap:56px;align-items:flex-end">
<div><img src="app-icon-512.png" width="256" style="display:block;border-radius:57.6px"><div class="cap">app-icon-512.png, shown at 256 with the platform mask</div></div>
<div><img src="app-icon-180.png" width="180" style="display:block;border-radius:40.5px"><div class="cap">app-icon-180.png at 180</div></div>
<div>${tile(60)}<div class="cap">60</div></div><div>${tile(40)}<div class="cap">40</div></div><div>${tile(29)}<div class="cap">29</div></div>
</div>`, 'Ink square, white mark, full bleed; the platform applies its own corner mask. The mark is 56 percent of the height, lowered half a unit.')}

${section('Lockup', `<div class="panel" style="display:flex;flex-direction:column;gap:36px">
${[48, 32, 24, 20, 16].map(h=>`<div style="display:flex;align-items:center;gap:24px">${word(h)}<span class="cap" style="margin:0">ascender to baseline ${h} px</span></div>`).join('')}</div>
<div style="display:flex;gap:8px;margin-top:8px"><div style="background:${INK};border-radius:20px;padding:48px 56px;flex:1">${word(40,'#fff')}</div><div style="background:${COB};border-radius:20px;padding:48px 56px;flex:1">${word(40,'#fff')}</div><div style="background:${MIST};border-radius:20px;padding:48px 56px;flex:1">${word(40,INK)}</div></div>
<div style="display:flex;gap:24px;align-items:center;margin-top:40px">${(()=>{const s=32/A;return `<img src="lockup-tile.svg" height="${(box.h*s).toFixed(1)}">`})()}<span class="cap" style="margin:0">Compact lockup, for app stores and profile pages only.</span></div>`,
 'The lockup is the wordmark. The mark is its first letter, so a symbol beside the word would read "i identlayer". Clear space: the height of the x-height on every side.')}

${section('In context: browser tab', `<div style="display:flex;gap:40px">${'<div>'+tabbar(false)+'</div>'}${'<div>'+tabbar(true)+'</div>'}</div>`, 'Favicon at 16 px, the 16 px drawing; white in a dark colour scheme.')}

${section('In context: site navigation at 1440', nav1440)}
${section('In context: site navigation at 390', `<div style="display:flex;gap:40px;align-items:flex-start">${nav390}<div style="padding-top:8px">${phone}<div class="cap">Phone home screen, icons at 60 pt. Other icons are blank tiles.</div></div></div>`)}
${section('In context: printed buyer file header', print, 'A4 at 96 dpi, wordmark 16 px ascender (about 4.2 mm). All names are demo data.')}

${section('Scale beside well-known names', `<div class="panel" style="display:flex;flex-direction:column;gap:48px">${scale(28)}${scale(18)}</div>`,
 'The grey names are plain text set in Inter at the same height, standing in for other companies\' logos; they are not their marks.')}

</main></body></html>`;
fs.writeFileSync(path.join(OUT, 'sheet.html'), html);
(async () => { const { chromium } = require('playwright'); const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  await p.goto('file://' + path.join(OUT, 'sheet.html')); await p.waitForTimeout(500);
  await p.screenshot({ path: path.join(OUT, 'sheet.png'), fullPage: true }); await b.close(); })();
