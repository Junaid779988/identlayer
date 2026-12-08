// Shared geometry helpers for the a-tab logo exploration. No dependencies.
const fs = require('fs'), path = require('path');
const G = JSON.parse(fs.readFileSync(path.join(__dirname, 'readex-glyphs.json'), 'utf8'));
const n = v => { const r = Math.round(v * 1000) / 1000; return String(r); };

// Rounded rectangle with per-corner radii [tl, tr, br, bl], clockwise from top-left.
function rr(x0, y0, x1, y1, r) {
  const [tl, tr, br, bl] = typeof r === 'number' ? [r, r, r, r] : r;
  let d = `M${n(x0 + tl)} ${n(y0)}H${n(x1 - tr)}`;
  if (tr) d += `A${n(tr)} ${n(tr)} 0 0 1 ${n(x1)} ${n(y0 + tr)}`;
  d += `V${n(y1 - br)}`;
  if (br) d += `A${n(br)} ${n(br)} 0 0 1 ${n(x1 - br)} ${n(y1)}`;
  d += `H${n(x0 + bl)}`;
  if (bl) d += `A${n(bl)} ${n(bl)} 0 0 1 ${n(x0)} ${n(y1 - bl)}`;
  d += `V${n(y0 + tl)}`;
  if (tl) d += `A${n(tl)} ${n(tl)} 0 0 1 ${n(x0 + tl)} ${n(y0)}`;
  return d + 'Z';
}
// Same, counter-clockwise (for cut-outs under nonzero fill).
function rrHole(x0, y0, x1, y1, r) {
  const [tl, tr, br, bl] = typeof r === 'number' ? [r, r, r, r] : r;
  let d = `M${n(x0 + tl)} ${n(y0)}`;
  if (tl) d += `A${n(tl)} ${n(tl)} 0 0 0 ${n(x0)} ${n(y0 + tl)}`;
  d += `V${n(y1 - bl)}`;
  if (bl) d += `A${n(bl)} ${n(bl)} 0 0 0 ${n(x0 + bl)} ${n(y1)}`;
  d += `H${n(x1 - br)}`;
  if (br) d += `A${n(br)} ${n(br)} 0 0 0 ${n(x1)} ${n(y1 - br)}`;
  d += `V${n(y0 + tr)}`;
  if (tr) d += `A${n(tr)} ${n(tr)} 0 0 0 ${n(x1 - tr)} ${n(y0)}`;
  return d + 'Z';
}
// Affine map of a path made of absolute M/L/H/V/Q/A/Z commands: x' = x*s + tx, y' = y*sy + ty.
function mapPath(d, s, tx, ty, sy) {
  if (sy === undefined) sy = s;
  const flip = (s < 0) !== (sy < 0);
  return d.replace(/([MLHVQAZ])([^MLHVQAZ]*)/g, (_, c, args) => {
    const a = args.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (c === 'Z') return 'Z';
    if (c === 'H') return 'H' + n(a[0] * s + tx);
    if (c === 'V') return 'V' + n(a[0] * sy + ty);
    if (c === 'A') return `A${n(Math.abs(a[0] * s))} ${n(Math.abs(a[1] * sy))} 0 ${a[3]} ${flip ? 1 - a[4] : a[4]} ${n(a[5] * s + tx)} ${n(a[6] * sy + ty)}`;
    const out = [];
    for (let i = 0; i < a.length; i += 2) out.push(n(a[i] * s + tx) + ' ' + n(a[i + 1] * sy + ty));
    return c + out.join(' ');
  });
}
// Wordmark "identlayer" from Readex Pro outlines at a given weight.
// Returns path in font units, y up, baseline 0, origin at the left edge of the i stem; plus width.
// opts.tabDot: replace the round tittle of the i with an index-tab shape.
// opts.track: extra advance per glyph in font units.
function wordmark(weight, opts = {}) {
  const g = G[weight], text = 'identlayer';
  // Pair kerning from the font's own GPOS at default weight: l-a -10, a-y -12, y-e -10.
  const kern = { la: -10, ay: -12, ye: -10 };
  const track = opts.track || 0;
  let x = 0, d = '', first = true, right = 0, left = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], gl = g[ch];
    let gd = gl.d;
    if (ch === 'i' && opts.tabDot) {
      const subs = gd.split('Z').filter(Boolean).map(s => s + 'Z');
      const stemL = gl.stem[0], stemR = gl.stem[1];
      const t = opts.tabDot; // {y0,y1,r,grow}
      const x0 = stemL - (t.grow || 0), x1 = stemR + (t.grow || 0);
      // font units are y-up: draw with y-down helper then flip
      gd = subs[0] + mapPath(rr(x0, -t.y1, x1, -t.y0, [t.r, t.r, t.rb || 0, t.rb || 0]), 1, 0, 0, -1);
    }
    if (first) { left = gl.bb[0]; x = -left; first = false; }
    d += mapPath(gd, 1, x, 0);
    right = x + gl.bb[2];
    x += gl.adv + track + (kern[ch + text[i + 1]] || 0);
  }
  return { d, width: right, asc: 740, xh: g.n.bb[3], cap: 700, desc: -230 };
}
for (const w of Object.keys(G)) { if (!G[w].i || !G[w].i.d) continue;
  // stem extents of the i: first subpath is the rectangle stem
  const m = G[w].i.d.match(/^M([\d.]+) [\d.-]+L[\d.]+ [\d.-]+L([\d.]+)/); G[w].i.stem = [Number(m[1]), Number(m[2])]; }
module.exports = { rr, rrHole, mapPath, wordmark, n, G };
