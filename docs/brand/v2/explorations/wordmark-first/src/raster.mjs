// Rasterises SVGs to PNG at exact pixel sizes with Chromium. Usage: node src/raster.mjs
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'url';
import path from 'path';
const dir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const jobs = [
  ['mark-16.svg', 16, 1, 'mark-16.png'], ['mark-32.svg', 32, 1, 'mark-32.png'],
  ['mark-16-white.svg', 16, 1, 'mark-16-white.png'], ['mark-32-white.svg', 32, 1, 'mark-32-white.png'],
  ['app-icon-180.svg', 180, 1, 'app-icon-180.png'], ['app-icon-512.svg', 512, 1, 'app-icon-512.png'],
];
const b = await chromium.launch();
for (const [src, size, dpr, out] of jobs) {
  const p = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: dpr });
  await p.goto(`file://${dir}/src/frame.html?src=${src}&size=${size}`);
  await p.waitForFunction(() => document.images[0].complete && document.images[0].naturalWidth > 0);
  await p.waitForTimeout(100);
  await p.screenshot({ path: `${dir}/${out}`, omitBackground: true });
  await p.close();
}
await b.close();
