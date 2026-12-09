// The identlayer wordmark, drawn from rectangles, squared ellipses and one blade.
// Units: x-height 520, y down, baseline 0. Needs the npm package "paper" (kept outside the repo).
const P = require('paper');
P.setup(new P.Size(4000, 2000));

module.exports = function draw(o) {
  const { X, A, T, D, S, Hh, ov, K, Wb, Wn, Wy, gap } = o;
  const th = (o.angle * Math.PI) / 180;
  const CR = o.cr; // crotch: a bowl's outer curve stops CR stems short of the far face of the stem it joins
  const rect = (x0, y0, x1, y1) => new P.Path.Rectangle(new P.Point(x0, Math.min(y0, y1)), new P.Point(x1, Math.max(y0, y1)));
  function sell(x0, y0, x1, y1, k = K) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
    const seg = (x, y, a, b, c, d) => new P.Segment(new P.Point(x, y), new P.Point(a, b), new P.Point(c, d));
    const p = new P.Path(); p.closed = true;
    p.add(seg(cx, y0, -rx * k, 0, rx * k, 0)); p.add(seg(x1, cy, 0, -ry * k, 0, ry * k));
    p.add(seg(cx, y1, rx * k, 0, -rx * k, 0)); p.add(seg(x0, cy, 0, ry * k, 0, -ry * k));
    return p;
  }
  function above(px, py) { // the half-plane above the blade through (px, py)
    const L = 5000, dx = Math.cos(th), dy = -Math.sin(th);
    const a = new P.Point(px - dx * L, py - dy * L), b = new P.Point(px + dx * L, py + dy * L);
    const p = new P.Path([a, b, b.add(new P.Point(0, -3 * L)), a.add(new P.Point(0, -3 * L))]); p.closed = true; return p;
  }
  const cut = (shape, px, py) => shape.subtract(above(px, py));
  const U = (...s) => s.reduce((a, b) => a.unite(b));
  const G = {};
  const bowl = () => sell(0, -X - ov, Wb - CR * S, ov).subtract(sell(S, -X - ov + Hh, Wb - S, ov - Hh));
  G.d = { path: U(bowl(), cut(rect(Wb - S, -A - 60, Wb, 0), Wb - S / 2, -A)), adv: Wb };
  G.a = { path: U(bowl(), rect(Wb - S, -X, Wb, 0)), adv: Wb };
  { // e: aperture cut on a radius at eAp degrees below the bar
    const ring = sell(0, -X - ov, Wb, ov).subtract(sell(S * 0.98, -X - ov + Hh, Wb - S * 0.98, ov - Hh));
    const barY = -X * 0.5 - o.barLift, cy = barY + o.barH / 2, cx = Wb / 2, a = (o.eAp * Math.PI) / 180, L = 3000;
    const wedge = new P.Path([new P.Point(cx, cy), new P.Point(cx + L, cy), new P.Point(cx + L, cy + L * Math.tan(a))]); wedge.closed = true;
    G.e = { path: U(ring, rect(S * 0.5, barY - o.barH / 2, Wb - S * 0.5, cy)).subtract(wedge), adv: Wb };
  }
  const h = 560, top = -X - ov;
  const arch = (w) => sell(CR * S, top, w, top + h).subtract(sell(S, top + Hh, w - S, top + h - Hh)).intersect(rect(-10, top - 10, w + 10, top + h / 2));
  G.n = { path: U(rect(0, -X, S, 0), arch(Wn), rect(Wn - S, top + h / 2 - 2, Wn, 0)), adv: Wn };
  G.r = { path: U(rect(0, -X, S, 0), arch(Wn).intersect(rect(-10, -X - 100, o.rArm, -X + o.rDrop))), adv: o.rArm };
  G.l = { path: cut(rect(0, -A - 60, S, 0), S / 2, -A), adv: S };
  { const sx = o.tL; G.t = { path: U(cut(rect(sx, -T - 60, sx + S, 0), sx + S / 2, -T), rect(0, -X, sx + S + o.tR, -X + o.tBar)), adv: sx + S + o.tR }; }
  { // y: two straight arms, the right one runs on to the descender and is cut level
    const mx = Wy / 2, hw = S / Math.cos(Math.atan2(mx - S / 2, X)) / 2, tL = hw, tR = Wy - hw, slope = (mx - tL) / X;
    const arm = (x0, y0, x1, y1) => { const p = new P.Path([new P.Point(x0 - hw, y0), new P.Point(x0 + hw, y0), new P.Point(x1 + hw, y1), new P.Point(x1 - hw, y1)]); p.closed = true; return p; };
    G.y = { path: U(arm(tL, -X, mx, 0), arm(tR, -X, mx - slope * D, D)), adv: Wy };
  }
  { // i: one bar, cut twice more by the same blade. The dot goes with the person, the stem stays with the record.
    const bar = cut(rect(0, -o.iTop - 80, S, 0), S / 2, -o.iTop), cy = -X;
    G.i = { path: bar.subtract(above(S / 2, cy + gap / 2)).unite(bar.intersect(above(S / 2, cy - gap / 2))), adv: S };
  }
  return G;
};

// Sets the word. Returns the i and the rest separately, in word units, plus the advance width.
module.exports.set = function set(o, text = 'identlayer') {
  const G = module.exports(o);
  let x = 0; const parts = [];
  for (let k = 0; k < text.length; k++) {
    const c = text[k];
    x += o.sb[c][0] + (o.kern[text.slice(k - 1, k + 1)] ?? 0);
    const p = G[c].path.clone(); p.translate(new P.Point(x, 0)); parts.push(p);
    x += G[c].adv + o.sb[c][1];
  }
  const rest = parts.slice(1).reduce((a, b) => a.unite(b));
  return { i: parts[0], rest, width: x, P };
};
