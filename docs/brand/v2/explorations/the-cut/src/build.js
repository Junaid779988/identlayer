// Builds every file in ../ from the numbers here and in params.json.
// Needs the npm packages "paper" and "playwright" on NODE_PATH (installed outside the repo), e.g.
//   NODE_PATH=/path/to/scratch/node_modules node build.js
const fs = require('fs'), path = require('path');
const paper = require('paper');
const word = require('./make.js');
const OUT = path.resolve(__dirname, '..');
const C = { ink: '#15203a', cobalt: '#2e48d6', white: '#ffffff', mist: '#f5f7fa' };

// ---------- mark: 32 unit grid, one path, two pieces ----------
// The bar is 12 wide (x 10 to 22). The blade rises 1 unit in 4 (14.04 degrees).
// Top cut: (10,4) to (22,1). Dot base: (10,11) to (22,8). Gap: 3. Stem top: (10,14) to (22,11). Base: y 31.
const MARK = 'M10 4L22 1V8L10 11Z M10 14L22 11V31H10Z';
// 16 px drawing: bar 6 wide (x 5 to 11). The blade becomes one pixel step at the centre, so no edge is grey.
// Dot: 4 px tall. Gap: 2 px. Stem: 6 to 7 px.
const MARK16 = 'M5 3H8V2H11V6H8V7H5Z M5 9H8V8H11V15H5Z';
// 32 px drawing: the master, with each slanted edge redrawn as three 4 px treads of 1 px rise (the master's 1 in 4).
const MARK32 = 'M10 4H14V3H18V2H22V9H18V10H14V11H10Z M10 14H14V13H18V12H22V31H10Z';

const svg = (vb, body, w, h) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"${w ? ` width="${w}" height="${h}"` : ''}>${body}</svg>\n`;
const write = (f, s) => fs.writeFileSync(path.join(OUT, f), s);

write('mark.svg', svg('0 0 32 32', `<path fill="${C.ink}" d="${MARK}"/>`));
write('mark-cobalt.svg', svg('0 0 32 32', `<path fill="${C.cobalt}" d="${MARK}"/>`));
write('mark-white.svg', svg('0 0 32 32', `<path fill="${C.white}" d="${MARK}"/>`));
write('mark-16.svg', svg('0 0 16 16', `<path fill="${C.ink}" d="${MARK16}"/>`, 16, 16));
write('mark-32.svg', svg('0 0 32 32', `<path fill="${C.ink}" d="${MARK32}"/>`, 32, 32));
write('favicon.svg', svg('0 0 16 16', `<style>path{fill:${C.ink}}@media (prefers-color-scheme:dark){path{fill:#fff}}</style><path d="${MARK16}"/>`));

// ---------- app icon: ink square, white mark, full bleed (the platform applies its own mask) ----------
// Mark is 30 units tall; on the 512 icon one unit is 9.6 px, so the mark is 288 px tall (56 percent).
// It is lowered by 0.5 unit from centre because the slanted top makes the top look heavier.
const appIcon = (bg, fg) => svg('0 0 512 512', `<rect width="512" height="512" fill="${bg}"/><g transform="translate(${256 - 16 * 9.6} ${256 - 16 * 9.6 + 4.8}) scale(9.6)"><path fill="${fg}" d="${MARK}"/></g>`);
write('app-icon.svg', appIcon(C.ink, C.white));
write('app-icon-cobalt.svg', appIcon(C.cobalt, C.white));

// ---------- wordmark ----------
const P = JSON.parse(fs.readFileSync(path.join(__dirname, 'params.json')));
const w = word(P, 'identlayer', P.kern);
const wp = new paper.CompoundPath(w.d); const b = wp.bounds;
// Box: from the left edge of the i to the right edge of the r, from the ascender to the descender.
const box = { x: Math.floor(b.x), y: -P.A, w: Math.ceil(b.width), h: P.A + 210 };
const wd = wp.pathData;
fs.writeFileSync(path.join(__dirname, 'wordmark-path.txt'), wd);
const vbW = `${box.x} ${box.y} ${box.w} ${box.h}`;
write('wordmark.svg', svg(vbW, `<path fill="${C.ink}" d="${wd}"/>`));
write('wordmark-white.svg', svg(vbW, `<path fill="${C.white}" d="${wd}"/>`));
write('wordmark-cobalt.svg', svg(vbW, `<path fill="${C.cobalt}" d="${wd}"/>`));
// lockup = the wordmark. The mark is its first letter, so no symbol stands beside it.
write('lockup.svg', svg(vbW, `<title>identlayer</title><path fill="${C.ink}" d="${wd}"/>`));
write('lockup-white.svg', svg(vbW, `<title>identlayer</title><path fill="${C.white}" d="${wd}"/>`));
// compact lockup for app stores and avatars: tile, then the word. Tile height = ascender to baseline.
{ const th = P.A, gapU = 0.5 * th; const s = th / 512; const off = th + gapU - box.x;
  write('lockup-tile.svg', svg(`0 ${-P.A} ${th + gapU + box.w} ${box.h}`,
   `<g transform="translate(0 ${-P.A}) scale(${s})"><rect width="512" height="512" rx="115" fill="${C.ink}"/><g transform="translate(${256 - 16 * 9.6} ${256 - 16 * 9.6 + 4.8}) scale(9.6)"><path fill="#fff" d="${MARK}"/></g></g><path transform="translate(${off} 0)" fill="${C.ink}" d="${wd}"/>`)); }
fs.writeFileSync(path.join(__dirname, 'geometry.json'), JSON.stringify({ MARK, MARK16, box, X: P.X ?? 520, A: P.A, D: 210, S: P.S, angle: P.angle, wordmark: wd }, null, 1));

// ---------- rasters ----------
(async () => {
  const { chromium } = require('playwright');
  const br = await chromium.launch(); const pg = await br.newPage();
  async function png(file, size, out) {
    await pg.setViewportSize({ width: size, height: size });
    const tmp = path.join(OUT, 'src', '.raster.html'); fs.writeFileSync(tmp, `<html><body style="margin:0"><img src="../${file}" width=${size} height=${size} style="display:block"></body></html>`);
    await pg.goto('file://' + tmp);
    await pg.waitForTimeout(100);
    await pg.screenshot({ path: path.join(OUT, out), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  }
  await png('app-icon.svg', 512, 'app-icon-512.png');
  await png('app-icon.svg', 180, 'app-icon-180.png');
  await png('mark-16.svg', 16, 'favicon-16.png');
  await png('mark-32.svg', 32, 'favicon-32.png');
  await br.close(); fs.unlinkSync(path.join(OUT, 'src', '.raster.html'));
})();
