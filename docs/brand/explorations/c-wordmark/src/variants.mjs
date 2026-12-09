// Round 1: five distinct interventions on the word, each with a derived monogram.
import { G, contours, path, tab, rect, rrect, layout, n } from './lib.mjs';
const W = 500, B = 800; // weight, baseline y
const glyph = (r, dy = 0) => path(r.cmds, r.x, B + dy);
const stemOnly = (r) => path(contours(r.cmds)[0], r.x, B);

function wordA(c, tw = 244) { // dot of the i becomes a wide index tab, flush with the stem's left edge
  const L = layout(W); const i = L[0];
  const d = stemOnly(i) + L.slice(1).map((r) => glyph(r)).join('');
  return { w: G[W].width, inner: `<path fill="${c.ink}" d="${d}"/><path fill="${c.accent}" d="${tab(i.x + 86, B - 740, tw, 122, 50)}"/>` };
}
function wordD(c) { // subtle: dot becomes a stem-width tab
  const L = layout(W); const i = L[0];
  const d = stemOnly(i) + L.slice(1).map((r) => glyph(r)).join('');
  return { w: G[W].width, inner: `<path fill="${c.ink}" d="${d}"/><path fill="${c.accent}" d="${tab(i.x + 70, B - 762, 154, 122, 50)}"/>` };
}
function wordB(c) { // baseline step: "layer" sits one stem-width lower
  const L = layout(W);
  return { w: G[W].width, inner: `<path fill="${c.ink}" d="${L.slice(0, 5).map((r) => glyph(r)).join('')}"/><path fill="${c.accent}" d="${L.slice(5).map((r) => glyph(r, 122)).join('')}"/>` };
}
function wordC(c) { // shared stroke: the t's bar runs on into the l
  const L = layout(W); const t = L[4], l = L[5];
  const bar = rect(t.x + 367, B - 527, l.x + 73 - (t.x + 367), 114);
  return { w: G[W].width, inner: `<path fill="${c.ink}" d="${L.map((r) => glyph(r)).join('')}${bar}"/>` };
}
function wordG(c) { // the l carries the tab: a card edge with its tab rising over "ayer"
  const L = layout(W); const l = L[5];
  return { w: G[W].width, inner: `<path fill="${c.ink}" d="${L.map((r) => glyph(r)).join('')}"/><path fill="${c.accent}" d="${tab(l.x + 195 + 0, B - 740, 230, 122, 50).replace(/^M[^V]+V[^A]+A[^H]+H/, `M${n(l.x + 195)} ${n(B - 618)}V${n(B - 740)}H`)}"/>` };
}
const tile = (c) => (c.tile ? `<path fill="${c.tile}" d="${rrect(0, 0, 64, 64, 14)}"/>` : '');
function markA(c) { return `${tile(c)}<path fill="${c.glyph}" d="${rect(21, 29, 12, 22)}"/><path fill="${c.dot || c.glyph}" d="${tab(21, 13, 23, 11, 4.5)}"/>`; }
function markD(c) { return `${tile(c)}<path fill="${c.glyph}" d="${rect(26, 29, 12, 22)}"/><path fill="${c.dot || c.glyph}" d="${tab(24.5, 12, 15, 12, 5)}"/>`; }
function markB(c) { return `${tile(c)}<path fill="${c.glyph}" d="${rect(19, 14, 11, 30)}${rect(34, 20, 11, 30)}"/>`; }
function markC(c) { return `${tile(c)}<path fill="${c.glyph}" d="${rect(19, 16, 10, 34)}${rect(12, 26, 26, 9)}${rect(38, 12, 10, 38)}"/>`; }
function markG(c) { return `${tile(c)}<path fill="${c.glyph}" d="${rect(21, 13, 12, 38)}"/><path fill="${c.dot || c.glyph}" d="M33 24V13H39A5 5 0 0 1 44 18V24Z"/>`; }
export const variants = [
  { id: 'A', title: 'A. tab for a dot (wide, flush left)', word: wordA, mark: markA },
  { id: 'D', title: 'D. tab for a dot (stem width, centred)', word: wordD, mark: markD },
  { id: 'B', title: 'B. baseline step between ident and layer', word: wordB, mark: markB },
  { id: 'C', title: 'C. shared stroke: t bar runs into l', word: wordC, mark: markC },
  { id: 'G', title: 'G. tab on the l', word: wordG, mark: markG },
];
export const B0 = B;
