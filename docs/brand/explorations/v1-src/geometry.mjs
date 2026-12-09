// identlayer logo geometry. Every number here is hand-set; build.mjs only assembles files from it.
import * as fontkit from '/home/user/identlayer/node_modules/.pnpm/fontkit@3.0.0/node_modules/fontkit/dist/node/index.js';
const FONT = '/home/user/identlayer/node_modules/.pnpm/@fontsource-variable+readex-pro@5.3.1/node_modules/@fontsource-variable/readex-pro/files/readex-pro-latin-wght-normal.woff2';
export const n = (v) => String(Math.round(v * 100) / 100);

/** Mark on a 64 grid (4 unit module). ox, oy shift it; k scales it (used by the 16 px drawing). */
export function markPath(p = {}, ox = 0, oy = 0) {
  const o = { x0: 8, x1: 56, y0: 16, y1: 64, R: 12, sx0: 16, sx1: 28, sy1: 48, a: 6, b: 2, c: 2, e: 2,
    tx0: 16, tx1: 28, ty0: 0, ty1: 12, rt: 4, rb: 4, ...p };
  const X = (v) => n(v + ox), Y = (v) => n(v + oy);
  const A = (r, sw, x, y) => (r > 0 ? `A${n(r)} ${n(r)} 0 0 ${sw} ${X(x)} ${Y(y)}` : `L${X(x)} ${Y(y)}`);
  const { x0, x1, y0, y1, R, sx0, sx1, sy1, a, b, c, e, tx0, tx1, ty0, ty1, rt, rb } = o;
  let d = `M${X(tx0)} ${Y(ty0 + rt)}` + A(rt, 1, tx0 + rt, ty0) + `H${X(tx1 - rt)}` + A(rt, 1, tx1, ty0 + rt)
    + `V${Y(ty1 - rb)}` + A(rb, 1, tx1 - rb, ty1) + `H${X(tx0 + rb)}` + A(rb, 1, tx0, ty1 - rb) + 'Z';
  d += `M${X(x0)} ${Y(y0 + a)}` + A(a, 1, x0 + a, y0) + (x0 + a < sx0 - b ? `H${X(sx0 - b)}` : '') + A(b, 1, sx0, y0 + b)
    + `V${Y(sy1 - e)}` + A(e, 0, sx0 + e, sy1) + `H${X(sx1 - e)}` + A(e, 0, sx1, sy1 - e) + `V${Y(y0 + c)}` + A(c, 1, sx1 + c, y0)
    + `H${X(x1 - R)}` + A(R, 1, x1, y0 + R) + `V${Y(y1 - R)}` + A(R, 1, x1 - R, y1) + `H${X(x0 + R)}` + A(R, 1, x0, y1 - R) + 'Z';
  return d;
}

/** Wordmark outlines from Readex Pro, as one path. Returns {d, width, stem} in output units; baseline at y=by. */
export function wordPath({ wght = 520, scale = 48 / 700, track = 0, x = 0, by = 64, dot = null, pairs = {} } = {}) {
  const f = fontkit.openSync(FONT).getVariation({ wght });
  const text = 'identlayer';
  const run = f.layout(text);
  let pen = 0, d = '', iStem = null;
  run.glyphs.forEach((g, i) => {
    const T = (px, py) => `${n(x + (pen + px) * scale)} ${n(by - py * scale)}`;
    let contours = [], cur = [];
    for (const c of g.path.commands) { cur.push(c); if (c.command === 'closePath') { contours.push(cur); cur = []; } }
    if (i === 0 && dot) { // drop the font's round dot (the contour that sits above the x-height)
      contours = contours.filter((ct) => Math.min(...ct.filter((c) => c.args.length).map((c) => c.args[c.args.length - 1])) < f.xHeight);
      const xs = contours[0].filter((c) => c.args.length).map((c) => c.args[0]);
      iStem = [Math.min(...xs), Math.max(...xs)];
    }
    for (const ct of contours) for (const c of ct) {
      const a = c.args;
      if (c.command === 'moveTo') d += 'M' + T(a[0], a[1]);
      else if (c.command === 'lineTo') d += 'L' + T(a[0], a[1]);
      else if (c.command === 'quadraticCurveTo') d += 'Q' + T(a[0], a[1]) + ' ' + T(a[2], a[3]);
      else if (c.command === 'bezierCurveTo') d += 'C' + T(a[0], a[1]) + ' ' + T(a[2], a[3]) + ' ' + T(a[4], a[5]);
      else d += 'Z';
    }
    if (i === 0 && dot) {
      const sw = iStem[1] - iStem[0], cx = (iStem[0] + iStem[1]) / 2, w = sw * dot.w, h = sw * dot.h;
      const l = cx - w / 2, r = cx + w / 2, t = dot.top, b = t - h, rt = sw * dot.rt, rb = sw * dot.rb;
      const P = (px, py) => T(px, py), s = scale;
      d += `M${P(l, t - rt)}A${n(rt * s)} ${n(rt * s)} 0 0 1 ${P(l + rt, t)}L${P(r - rt, t)}A${n(rt * s)} ${n(rt * s)} 0 0 1 ${P(r, t - rt)}`
        + `L${P(r, b + rb)}A${n(rb * s)} ${n(rb * s)} 0 0 1 ${P(r - rb, b)}L${P(l + rb, b)}A${n(rb * s)} ${n(rb * s)} 0 0 1 ${P(l, b + rb)}Z`;
    }
    pen += run.positions[i].xAdvance + track + (pairs[text[i] + text[i + 1]] || 0);
  });
  const lsb = run.glyphs[0].bbox.minX, last = run.glyphs[text.length - 1];
  return { d, width: (pen - track) * scale, lsb: lsb * scale, rsb: (last.advanceWidth - last.bbox.maxX) * scale,
    xh: f.xHeight * scale, stem: iStem && (iStem[1] - iStem[0]) * scale, iStemX: iStem && iStem.map((v) => x + v * scale) };
}
