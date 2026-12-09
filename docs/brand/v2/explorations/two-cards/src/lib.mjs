// identlayer, direction "two cards". Every number that defines the logo lives in this file.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const here = dirname(fileURLToPath(import.meta.url))

export const COLOURS = { ink: '#15203A', cobalt: '#2E48D6', white: '#FFFFFF', mist: '#F4F6FA' }

const f = (n) => +n.toFixed(2)

// ---------------------------------------------------------------- the mark
// One card: a bar the full width of the mark with a half-cut tab on one end.
// Two cards, the second turned end for end (180 degrees about the centre).
export function cardPath(o) {
  const { S, bar: b, gap: g, tab: w, R, r } = o
  const t = (S - 2 * b - g) / 2 // tab height
  const yb = t, ye = t + b
  const A = (rad, x, y) => (rad > 0 ? `A${rad} ${rad} 0 0 1 ${f(x)} ${f(y)}` : `L${f(x)} ${f(y)}`)
  return `M0 ${R}${A(R, R, 0)}H${w - r}${A(r, w, r)}V${yb}H${S - r}${A(r, S, yb + r)}V${ye - r}${A(r, S - r, ye)}H${r}${A(r, 0, ye - r)}Z`
}
export function markPaths(o) {
  const S = o.S
  const p = cardPath(o)
  return [p, transformPath(p, (x, y) => [S - x, S - y])]
}
export function markPath(o) { return markPaths(o).join('') }

// Main drawing, 64 unit grid, 4 unit module. Used at 48 px and above.
export const MARK = { S: 64, bar: 10, gap: 4, tab: 24, R: 8, r: 2 }
// 32 px drawing: the main drawing halved lands every edge on a whole pixel. Radii tightened.
export const MARK32 = { S: 32, bar: 5, gap: 2, tab: 12, R: 4, r: 0 }
// 16 px drawing: bars 2, gap 2, tabs 6 x 5. The gap is opened to 2 px so the equals sign survives
// antialiasing; the tab corner is 1 px so a single grey pixel suggests the curve.
export const MARK16 = { S: 16, bar: 2, gap: 2, tab: 6, R: 1, r: 0 }

// Lockup, in units where the x-height is 36.
// The mark is 48 tall (4/3 of the x-height) and centred on the x-height, so the gap between the
// two cards sits on the x-height's middle, where an equals sign sits in a line of type.
// The bars are then 7.5 units thick; the letter stems are 7.2. Gap from mark to i stem: 20.
export const LOCKUP = { xHeight: 36, mark: 48, space: 20 }

// ---------------------------------------------------------------- path utils
export function transformPath(d, fn) {
  const tok = d.match(/[MLHVCQZAmlhvcqza]|-?\d*\.?\d+(?:e-?\d+)?/g)
  let i = 0, cx = 0, cy = 0, sx = 0, sy = 0, out = '', cmd = ''
  const num = () => parseFloat(tok[i++])
  const pt = (x, y) => { const [X, Y] = fn(x, y); return `${f(X)} ${f(Y)}` }
  while (i < tok.length) {
    if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++]
    switch (cmd) {
      case 'M': cx = num(); cy = num(); sx = cx; sy = cy; out += 'M' + pt(cx, cy); cmd = 'L'; break
      case 'L': cx = num(); cy = num(); out += 'L' + pt(cx, cy); break
      case 'H': cx = num(); out += 'L' + pt(cx, cy); break
      case 'V': cy = num(); out += 'L' + pt(cx, cy); break
      case 'C': { const a = [num(), num(), num(), num(), num(), num()]; out += 'C' + pt(a[0], a[1]) + ' ' + pt(a[2], a[3]) + ' ' + pt(a[4], a[5]); cx = a[4]; cy = a[5]; break }
      case 'Q': { const a = [num(), num(), num(), num()]; out += 'Q' + pt(a[0], a[1]) + ' ' + pt(a[2], a[3]); cx = a[2]; cy = a[3]; break }
      case 'A': { // only used with uniform scale and/or 180-degree rotation or y flip
        const rx = num(), ry = num(), rot = num(), la = num(); let sw = num(); const x = num(), y = num()
        const [x0, y0] = fn(0, 0), [x1, y1] = fn(1, 0), [x2, y2] = fn(0, 1)
        const k = Math.hypot(x1 - x0, y1 - y0)
        const det = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
        if (det < 0) sw = 1 - sw
        out += `A${f(rx * k)} ${f(ry * k)} ${rot} ${la} ${sw} ` + pt(x, y); cx = x; cy = y; break }
      case 'Z': out += 'Z'; cx = sx; cy = sy; cmd = ''; break
      default: throw new Error('path command ' + cmd)
    }
  }
  return out
}

// ---------------------------------------------------------------- the wordmark
// Inter Display (SIL Open Font License 1.1), outlines extracted by extract_glyphs.py.
export function loadFont(weight = 'Medium') {
  return JSON.parse(readFileSync(join(here, `glyphs-${weight}.json`), 'utf8'))
}
const rect = (x0, y0, x1, y1) => `M${x0} ${y0}H${x1}V${y1}H${x0}Z`
function roundRect(x0, y0, x1, y1, rtl, r) { // font units, y up; rtl = top-left radius
  return `M${x0} ${y0 + r}V${y1 - rtl}A${rtl} ${rtl} 0 0 0 ${x0 + rtl} ${y1}H${x1 - r}A${r} ${r} 0 0 0 ${x1} ${y1 - r}V${y0 + r}A${r} ${r} 0 0 0 ${x1 - r} ${y0}H${x0 + r}A${r} ${r} 0 0 0 ${x0} ${y0 + r}Z`
}

// Changes to the typeface, each with its reason (see NOTES.md).
export function glyphs(font, opts = {}) {
  const G = font.glyphs
  const asc = 1490
  const out = {}
  for (const ch of 'identlayr') out[ch] = { adv: G[ch].advance, d: G[ch].contours.map((c) => c.d).join('') }
  // i: square dot, as wide as the stem, top on the ascender line level with d and l.
  {
    const [x0, , x1] = G.i.contours[0].bounds
    const s = x1 - x0
    const lift = opts.dotLift ?? 0
    out.i.d = G.i.contours[0].d + roundRect(x0, asc - s - lift, x1, asc - lift, Math.round(s * 0.08), Math.round(s * 0.08))
  }
  // t: straight stem, no hooked foot; flat top.
  {
    const d = G.t.contours[0].d
    const nums = d.match(/-?\d+/g).map(Number)
    // Inter t: M{cr} {xh}H{sr}V{top}H{sl}V{xh}H{cl}V{cb}H{sl}V...
    const [cr, xh, sr, top, sl, , cl, cb] = nums
    const stemR = sr, stemL = sl
    out.t.d = rect(stemL, 0, stemR, top) + rect(cl, cb, cr, xh)
    // the two rectangles overlap; draw as one outline instead
    out.t.d = `M${cl} ${cb}H${stemL}V0H${stemR}V${cb}H${cr}V${xh}H${stemR}V${top}H${stemL}V${xh}H${cl}Z`
    out.t.box = { stemL, stemR, cl, cr, top }
  }
  // y: straight tail. The right stroke runs on to the descender and is cut level; no hook.
  {
    const d = G.y.contours[0].d
    const n = d.match(/-?\d+(\.\d+)?/g).map(Number)
    // outer edge: (1053,1056)->(573,-185) in Medium; read from the outline so SemiBold works too
    const iL = d.indexOf('L'); const after = d.slice(iL + 1).match(/-?\d+(\.\d+)?/g).map(Number)
    const [ox1, oy1] = after // top right of the right stroke
    const cIdx = d.indexOf('C'); const c = d.slice(cIdx + 1).match(/-?\d+(\.\d+)?/g).map(Number)
    const [ox0, oy0] = [c[4], c[5]] // where the hook starts on the outer edge
    const desc = n[1] // y of the hook bottom
    const xo = ox0 - (ox1 - ox0) / (oy1 - oy0) * (oy0 - desc)
    // inner edge: from the junction point (last L before the hook) down the same slope
    const m = d.match(/L(-?\d+) (-?\d+)L(-?\d+) (-?\d+)C/)
    const [jx, jy, kx, ky] = [+m[1], +m[2], +m[3], +m[4]]
    const xi = jx - (jx - kx) / (jy - ky) * (jy - desc)
    const head = d.slice(iL, d.lastIndexOf('L' + m[3] + ' ' + m[4]))
    out.y.d = `M${f(xi)} ${desc}H${f(xo)}${head}Z`
  }
  return out
}

// Spacing in font units, applied after the font's advance widths.
export const TRACK = -16
export const KERN = { id: 0, de: 0, en: 0, nt: 4, tl: 36, la: 0, ay: -34, ye: -26, er: 0 }

export function wordmark(font, opts = {}) {
  const g = glyphs(font, opts)
  const word = 'identlayer'
  let x = 0
  const parts = []
  for (let k = 0; k < word.length; k++) {
    const ch = word[k]
    let lsbShift = 0
    if (ch === 't') lsbShift = 0
    parts.push({ ch, x: x + lsbShift, d: g[ch].d })
    let adv = g[ch].adv
    if (ch === 't') adv = g.t.box.cr + 48 // no foot: the advance follows the crossbar
    x += adv + TRACK + (KERN[word.slice(k, k + 2)] ?? 0)
  }
  const width = x - TRACK
  return { parts, width }
}

// Wordmark as one SVG path. unit: font units per output unit. Baseline at y = baseline.
export function wordPath(font, { x0 = 0, baseline = 0, scale = 1, ...opts } = {}) {
  const { parts, width } = wordmark(font, opts)
  // trim left side bearing of the first glyph so the stem of the i starts at x0
  const lsb = font.glyphs.i.contours[0].bounds[0]
  const d = parts.map((p) => transformPath(p.d, (x, y) => [x0 + (p.x + x - lsb) * scale, baseline - y * scale])).join('')
  const right = font.glyphs.r.contours[0].bounds[2]
  const rAdvance = font.glyphs.r.advance
  return { d, width: (width - lsb - (rAdvance - right)) * scale }
}
