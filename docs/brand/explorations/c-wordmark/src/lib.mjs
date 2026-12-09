// Shared geometry helpers. All output coordinates are baked (no transforms), y down.
import fs from 'fs';
export const G = JSON.parse(fs.readFileSync(import.meta.dirname + '/glyphs.json', 'utf8'));
export const INK = '#15203A', COBALT = '#2E48D6', ACCENT = '#3B5BFD', MIST = '#F5F7FA';
const r1 = (n) => { const v = Math.round(n * 10) / 10; return Object.is(v, -0) ? '0' : String(v); };
export const n = r1;

// Split a fontkit command list into contours.
export function contours(cmds) {
  const out = []; let cur = [];
  for (const c of cmds) { cur.push(c); if (c.command === 'closePath') { out.push(cur); cur = []; } }
  return out;
}
// Convert font-unit commands (y up) to an SVG path string with origin (ox, baseline), scale s.
export function path(cmds, ox, baseline, s = 1) {
  const X = (x) => r1(ox + x * s), Y = (y) => r1(baseline - y * s);
  return cmds.map((c) => {
    const a = c.args;
    switch (c.command) {
      case 'moveTo': return `M${X(a[0])} ${Y(a[1])}`;
      case 'lineTo': return `L${X(a[0])} ${Y(a[1])}`;
      case 'quadraticCurveTo': return `Q${X(a[0])} ${Y(a[1])} ${X(a[2])} ${Y(a[3])}`;
      case 'bezierCurveTo': return `C${X(a[0])} ${Y(a[1])} ${X(a[2])} ${Y(a[3])} ${X(a[4])} ${Y(a[5])}`;
      case 'closePath': return 'Z';
    }
  }).join('');
}
// Index tab: flat base, two rounded top corners (true circular arcs).
export function tab(x, yTop, w, h, r) {
  return `M${n(x)} ${n(yTop + h)}V${n(yTop + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + r)} ${n(yTop)}H${n(x + w - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w)} ${n(yTop + r)}V${n(yTop + h)}Z`;
}
export function rect(x, y, w, h) { return `M${n(x)} ${n(y)}H${n(x + w)}V${n(y + h)}H${n(x)}Z`; }
export function rrect(x, y, w, h, r) {
  return `M${n(x + r)} ${n(y)}H${n(x + w - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w)} ${n(y + r)}V${n(y + h - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w - r)} ${n(y + h)}H${n(x + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y + h - r)}V${n(y + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + r)} ${n(y)}Z`;
}
// Lay out the word; opts.track adds units after every glyph; opts.adjust = {index: dx} pair tweaks (applied before glyph index).
export function layout(w, opts = {}) {
  const g = G[w]; let shift = 0;
  return g.run.map((r, i) => {
    shift += (opts.adjust && opts.adjust[i]) || 0;
    const x = r.x + shift; shift += opts.track || 0;
    return { ...r, x, i };
  });
}
export const svg = (vb, inner, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"${extra}>${inner}</svg>\n`;
