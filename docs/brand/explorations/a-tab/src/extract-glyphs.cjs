const create=require('/home/user/identlayer/node_modules/.pnpm/next@16.5.1_@types+node@22.20.7_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/next/dist/compiled/@next/font/dist/fontkit').default;
const buf=require('fs').readFileSync(process.argv[2]);
const r=n=>Math.round(n*100)/100;
function contoursToPath(pts){
  let d='', start=0;
  for(let i=0;i<pts.length;i++){ if(!pts[i].endContour) continue;
    let c=pts.slice(start,i+1); start=i+1; if(!c.length) continue;
    // rotate to start on-curve
    let k=c.findIndex(p=>p.onCurve);
    if(k<0){ const m={x:(c[0].x+c[c.length-1].x)/2,y:(c[0].y+c[c.length-1].y)/2,onCurve:true}; c=[m,...c]; k=0;}
    c=[...c.slice(k),...c.slice(0,k)];
    d+=`M${r(c[0].x)} ${r(c[0].y)}`;
    let j=1; const n=c.length;
    while(j<=n){ const p=c[j%n];
      if(p.onCurve){ if(j<n) d+=`L${r(p.x)} ${r(p.y)}`; j++; }
      else { const q=c[(j+1)%n]; let ex,ey; if(q.onCurve){ex=q.x;ey=q.y;j+=2;} else {ex=(p.x+q.x)/2;ey=(p.y+q.y)/2;j+=1;}
        d+=`Q${r(p.x)} ${r(p.y)} ${r(ex)} ${r(ey)}`; }
    }
    d+='Z';
  }
  return d;
}
const mk=(x,y,onCurve,endContour)=>({x,y,onCurve,endContour,copy(){return mk(this.x,this.y,this.onCurve,this.endContour)}});
const out={};
for(const w of [400,450,500,550,600]){
 const f=create(buf); const f1=create(buf); f1.variationCoords=[w]; const proc=f1._variationProcessor; out[w]={};
 for(const ch of 'identlayr'){ const g=f.glyphForCodePoint(ch.charCodeAt(0)); const dec=g._decode();
  if(!dec.points){ out[w][ch]={err:'composite',n:dec.components&&dec.components.length}; continue;}
  const P=dec.points.constructor===Array?dec.points.map(p=>mk(p.x,p.y,p.onCurve,p.endContour)):[];
  const adv=g.advanceWidth; const all=[...P,mk(0,0,true,true),mk(adv,0,true,true),mk(0,0,true,true),mk(0,0,true,true)];
  proc.transformPoints(g.id,all); const pts=all.slice(0,P.length);
  const xs=pts.map(p=>p.x), ys=pts.map(p=>p.y);
  out[w][ch]={d:contoursToPath(pts), adv:r(all[P.length+1].x-all[P.length].x), lsb0:r(all[P.length].x), bb:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)].map(r)};
 }
}
const f0=create(buf); const run=f0.layout('identlayer'); out.kernBase=run.positions.map(p=>p.xAdvance); out.base=[...'identlayer'].map(c=>f0.glyphForCodePoint(c.charCodeAt(0)).advanceWidth);
out.ref400=f0.glyphForCodePoint(101).path.toSVG();
require('fs').writeFileSync(process.argv[3],JSON.stringify(out,null,1));
for(const w of [400,500,600]) console.log(w, Object.entries(out[w]).map(([k,g])=>k+':'+g.adv+' ['+(g.bb||g.err)+']').join('  '));
console.log(out.kernBase.join(','), '|', out.base.join(','));
console.log(out[400].e.d); console.log(out.ref400); console.log(out[600].i.d);
