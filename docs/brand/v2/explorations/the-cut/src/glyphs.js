// identlayer wordmark, drawn from primitives. Units: x-height 520. y down, baseline 0.
const paper = require('paper'); paper.setup(new paper.Size(4000, 2000));
const P = paper;
module.exports = function build(o = {}) {
const X = o.X ?? 520, A = o.A ?? 740, T = o.T ?? 650, D = o.D ?? 210;
const S = o.S ?? 84;           // vertical stem
const Hh = o.Hh ?? 74;         // horizontal thickness on bowls
const ov = o.ov ?? 10;         // overshoot
const K = o.K ?? 0.60;         // bowl squareness (0.5523 = ellipse)
const th = (o.angle ?? 16) * Math.PI / 180; // cut angle
const cutTerminals = o.cutTerminals ?? false;
const gap = o.gap ?? 34;
function rect(x0, y0, x1, y1) { return new P.Path.Rectangle(new P.Point(x0, Math.min(y0,y1)), new P.Point(x1, Math.max(y0,y1))); }
function sell(x0, y0, x1, y1, k = K) { // superellipse-ish via bezier handle factor
  const cx = (x0+x1)/2, cy = (y0+y1)/2, rx = (x1-x0)/2, ry = (y1-y0)/2;
  const p = new P.Path(); p.closed = true;
  const seg = (x,y,hix,hiy,hox,hoy)=>new P.Segment(new P.Point(x,y), new P.Point(hix,hiy), new P.Point(hox,hoy));
  p.add(seg(cx, y0, -rx*k, 0, rx*k, 0));
  p.add(seg(x1, cy, 0, -ry*k, 0, ry*k));
  p.add(seg(cx, y1, rx*k, 0, -rx*k, 0));
  p.add(seg(x0, cy, 0, ry*k, 0, -ry*k));
  return p;
}
function ring(x0,y0,x1,y1,sx,sy,k=K,ki){ return sell(x0,y0,x1,y1,k).subtract(sell(x0+sx,y0+sy,x1-sx,y1-sy,ki??k)); }
function halfAbove(px, py, ang = th) { // region above a line through (px,py) rising to the right
  const L = 5000, dx = Math.cos(ang), dy = -Math.sin(ang);
  const a = new P.Point(px - dx*L, py - dy*L), b = new P.Point(px + dx*L, py + dy*L);
  const p = new P.Path([a, b, b.add(new P.Point(0, -L*3)), a.add(new P.Point(0,-L*3))]); p.closed = true; return p;
}
function cutTop(shape, px, py) { return shape.subtract(halfAbove(px, py)); }
const U = (...s) => s.reduce((a, b) => a.unite(b));
const G = {};
const Wb = o.Wb ?? 500; // bowl outer width
// bowl used by d, a
const bowl = () => ring(0, -X-ov, Wb, ov, S, Hh, K);
// ink traps: thin the bowl where it meets the stem (top and bottom)
function traps(shape, xs, outer, side) { // xs: stem inner edge x; side: -1 stem on right (notch to the left)
  if (!o.trap) return shape;
  const line = new P.Path.Line(new P.Point(xs, -3000), new P.Point(xs, 3000));
  const ints = outer.getIntersections(line).map(c => c.point);
  const n = o.trap, w = n * (o.trapW ?? 0.7);
  for (const pt of ints) { const dir = pt.y < -X/2 ? 1 : -1; // top: go down into stroke
    const tri = new P.Path([new P.Point(xs, pt.y - dir*4), new P.Point(xs, pt.y + dir*n), new P.Point(xs + side*w, pt.y - dir*4)]); tri.closed = true;
    shape = shape.subtract(tri); }
  return shape; }
// d
{ let st = rect(Wb-S, -A, Wb, 0);
  if (cutTerminals) st = cutTop(rect(Wb-S, -A-60, Wb, 0), Wb-S/2, -A);
  G.d = { path: traps(U(bowl(), st), Wb-S, sell(0,-X-ov,Wb,ov), -1), adv: Wb }; }
// a (single storey)
{ G.a = { path: traps(U(bowl(), rect(Wb-S, -X, Wb, 0)), Wb-S, sell(0,-X-ov,Wb,ov), -1), adv: Wb }; }
// e
{ const r = ring(0, -X-ov, Wb, ov, S*0.98, Hh, K);
  const barH = o.barH ?? 68, barY = -X*0.5 - (o.barLift ?? 8);
  let e = U(r, rect(S*0.5, barY - barH/2, Wb - S*0.5, barY + barH/2));
  const cy = barY + barH/2, L = 3000;
  if (o.eMode === 'blade') { // aperture cut along the brand angle, rising to the right
    const gx = Wb, gy = cy + (o.eGap ?? 70); const t = Math.tan(th);
    const wedge = new P.Path([new P.Point(Wb*0.5, cy), new P.Point(Wb+50, cy), new P.Point(Wb+50, gy - 50*t), new P.Point(Wb*0.5, gy + (gx - Wb*0.5)*t)]); wedge.closed = true;
    e = e.subtract(wedge);
  } else if (o.eMode === 'flat') {
    const wedge = rect(Wb*0.5, cy, Wb+50, cy + (o.eGap ?? 70)); e = e.subtract(wedge);
  } else { const cx = Wb/2, a = (o.eAp ?? 30)*Math.PI/180;
    const wedge = new P.Path([new P.Point(cx, cy), new P.Point(cx+L, cy), new P.Point(cx+L, cy+L*Math.tan(a))]); wedge.closed = true;
    e = e.subtract(wedge); }
  G.e = { path: e, adv: Wb }; }
// n
const Wn = o.Wn ?? 450;
const arch = (w) => { const top = -X-ov; const h = (o.archH ?? 560);
  let r = ring(0, top, w, top + h, S, Hh, K, o.Kin);
  return r.intersect(rect(-10, top-10, w+10, top + h/2)); };
{ const ar = arch(Wn);
  let n = U(rect(0, -X, S, 0), ar, rect(Wn-S, -X-ov+ (o.archH??560)/2 - 2, Wn, 0));
  // notch at join: thin the arch where it meets the stem
  const notch = (o.notch===0)? new P.Path() : new P.Path([new P.Point(S, -X+ (o.notch ?? 90)), new P.Point(S+ (o.notchW ?? 60), -X+Hh), new P.Point(S, -X+Hh)]);
  if(o.notch!==0){notch.closed = true; n = n.subtract(notch);}
  G.n = { path: n, adv: Wn }; }
// r
{ const ar = arch(Wn).intersect(rect(-10, -X-100, o.rArm ?? 300, -X + (o.rDrop ?? 150)));
  let r = U(rect(0, -X, S, 0), ar);
  G.r = { path: r, adv: o.rArm ?? 300 }; }
// l
{ let l = rect(0, -A, S, 0); if (cutTerminals) l = cutTop(rect(0, -A-60, S, 0), S/2, -A);
  G.l = { path: l, adv: S }; }
// t
{ const lb = o.tL ?? 110, rb = o.tR ?? 150; const sx = lb;
  let st = rect(sx, -T, sx+S, 0); if (cutTerminals) st = cutTop(rect(sx, -T-60, sx+S, 0), sx+S/2, -T);
  const bar = rect(0, -X, sx+S+rb, -X + (o.tBar ?? 70));
  G.t = { path: U(st, bar), adv: sx+S+rb }; }
// y
{ const Wy = o.Wy ?? 470, sw = S*(o.ySw ?? 1.0); const mx = Wy/2;
  const ang = Math.atan2(mx - sw/2, X); const hw = sw/Math.cos(ang)/2;
  const tL = hw, tR = Wy - hw; // top centres
  const slope = (mx - tL)/X; // dx per dy
  const arm = (x0, y0, x1, y1) => { const p = new P.Path([new P.Point(x0-hw,y0), new P.Point(x0+hw,y0), new P.Point(x1+hw,y1), new P.Point(x1-hw,y1)]); p.closed = true; return p; };
  const left = arm(tL, -X, mx, 0);
  const right = arm(tR, -X, mx - slope*D, D);
  G.y = { path: U(left, right), adv: Wy }; }
// i: one bar, cut twice by the same blade
{ const top = -(o.iTop ?? 700); const cy = -X - (o.iLift ?? 0);
  let bar = rect(0, top - 80, S, 0);
  bar = cutTop(bar, S/2, top);
  const stem = bar.subtract(halfAbove(S/2, cy + gap/2));
  const dot = bar.intersect(halfAbove(S/2, cy - gap/2));
  G.i = { path: stem.unite(dot), adv: S }; }
return { G, X, A, D, S };
};
