// Extracts Readex Pro outlines for the letters of "identlayer" into glyphs.json (font units, y up).
const P='/home/user/identlayer/node_modules/.pnpm/';
import * as fontkit from '/home/user/identlayer/node_modules/.pnpm/fontkit@3.0.0/node_modules/fontkit/dist/node/index.js';
import fs from 'fs';
const base=fontkit.openSync(P+'@fontsource-variable+readex-pro@5.3.1/node_modules/@fontsource-variable/readex-pro/files/readex-pro-latin-wght-normal.woff2');
console.log(base.variationAxes, base.unitsPerEm, base.capHeight, base.xHeight, base.ascent, base.descent);
const out={};
for(const w of [400,500,600]){
  const f=base.getVariation({wght:w});
  const run=f.layout('identlayer');
  const g={upm:f.unitsPerEm,cap:f.capHeight,xh:f.xHeight,run:[]};
  let x=0;
  run.glyphs.forEach((gl,i)=>{
    g.run.push({ch:'identlayer'[i],x,adv:run.positions[i].xAdvance,d:gl.path.toSVG(),bbox:gl.bbox,cmds:gl.path.commands});
    x+=run.positions[i].xAdvance;
  });
  const di=f.layout('ı').glyphs[0]; g.dotless=di&&di.id?{d:di.path.toSVG(),bbox:di.bbox}:null;
  g.width=x; out[w]=g;
  console.log(w,x,g.run.map(r=>r.ch+':'+Math.round(r.adv)).join(' '), 'i bbox',JSON.stringify(g.run[0].bbox), 'l',JSON.stringify(g.run[5].bbox));
  if(w==500) console.log(g.run[0].d);
}
fs.writeFileSync(import.meta.dirname+'/glyphs.json',JSON.stringify(out));
