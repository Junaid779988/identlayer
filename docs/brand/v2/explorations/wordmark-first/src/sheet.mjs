// Renders sheet.html to sheet.png at 2x. Usage: node src/sheet.mjs
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { fileURLToPath } from 'url';
import path from 'path';
const dir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
await p.goto(`file://${dir}/sheet.html`);
await p.evaluate(() => Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))));
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: `${dir}/sheet.png`, fullPage: true });
await b.close();
