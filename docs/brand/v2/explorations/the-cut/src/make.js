const build = require('./glyphs.js');
const paper = require('paper');
module.exports = function word(opts = {}, text = 'identlayer', kern = {}) {
  const { G, X, A, D } = build(opts);
  const sb = Object.assign({ i:[70,70], d:[60,70], e:[60,55], n:[70,70], t:[30,30], l:[70,70], a:[60,70], y:[20,25], r:[70,10] }, opts.sb||{});
  let x = 0, out = [];
  for (let k = 0; k < text.length; k++) {
    const c = text[k]; const g = G[c];
    x += sb[c][0] + (kern[text.slice(k-1,k+1)] ?? 0) + (opts.track ?? 0);
    const p = g.path.clone(); p.translate(new paper.Point(x, 0)); out.push(p);
    x += g.adv + sb[c][1];
  }
  const all = out.reduce((a, b) => a.unite(b));
  return { d: all.pathData, width: x, X, A, D };
};
