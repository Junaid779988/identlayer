// Renders docs/brand/explorations/compare.png: the three directions under identical tests.
import { chromium } from '/home/user/identlayer/node_modules/.pnpm/playwright@1.63.0/node_modules/playwright/index.mjs';
import fs from 'fs';
const E='/home/user/identlayer/docs/brand/explorations/';
const dirs=[['a-tab','A. tab (card-i)'],['b-layer','B. layer (i behind a file)'],['c-wordmark','C. wordmark (tab-dot i)']];
const uri=(p,recolor)=>{let s=fs.readFileSync(p,'utf8'); if(recolor){s=s.replace(/<style>.*?<\/style>/s,'').replace(/fill="#(2E48D6|15203A)"/gi,'fill="#fff"').replace(/fill="#FFFFFF"/g,'fill="#2E48D6"').replace(/<path d=/g,'<path fill="#fff" d=');} return 'data:image/svg+xml;base64,'+Buffer.from(s).toString('base64');};
const browser=await chromium.launch(); const page=await browser.newPage({viewport:{width:1500,height:800},deviceScaleFactor:1});
// pixel-true 16px rasters
const px={};
for(const [d] of dirs) for(const f of ['mark','favicon']) for(const rev of [0,1]){
  await page.setContent(`<body style="margin:0;background:${rev?'#2E48D6':'#fff'}"><img src="${uri(E+d+'/'+f+'.svg',rev&&f==='mark'||rev&&d==='b-layer')}" style="width:16px;height:16px;display:block">`);
  px[d+f+rev]='data:image/png;base64,'+(await page.screenshot({clip:{x:0,y:0,width:16,height:16}})).toString('base64');
}
let h=`<style>body{margin:32px;font:12px system-ui;color:#56607A}h2{font:600 16px system-ui;color:#15203A;margin:28px 0 8px}.r{display:flex;gap:24px;align-items:center;padding:20px}.w{background:#fff;border:1px solid #E6E9EF}.c{background:#2E48D6;color:#dde5ff}.z{width:128px;height:128px;image-rendering:pixelated}small{display:block}</style><h1 style="font:600 20px system-ui;color:#15203A">identlayer: three directions, same tests</h1>`;
for(const [d,n] of dirs){ h+=`<h2>${n}</h2>`;
 for(const rev of [0,1]){ const m=uri(E+d+'/mark.svg',rev), l=uri(E+d+'/lockup.svg',rev);
  h+=`<div class="r ${rev?'c':'w'}"><div><img class="z" src="${px[d+'mark'+rev]}"><small>mark 16px x8</small></div><div><img class="z" src="${px[d+'favicon'+rev]}"><small>favicon 16px x8</small></div><div><img src="${m}" width=16 height=16><small>16</small></div><div><img src="${m}" width=32 height=32><small>32</small></div><div><img src="${m}" width=128 height=128><small>128</small></div><div><img src="${l}" style="height:36px"><small>lockup small</small><img src="${l}" style="height:110px;margin-top:16px"><small>lockup large</small></div></div>`; } }
await page.setContent(h); await page.screenshot({path:E+'compare.png',fullPage:true}); await browser.close();
