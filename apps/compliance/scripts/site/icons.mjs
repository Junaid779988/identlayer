/**
 * The manifest's app icons, drawn the way docs/brand/src/build.mjs draws the
 * 180 px apple icon: ink square, white mark, full bleed, from identity.json.
 *
 *   node scripts/site/icons.mjs
 *
 * At 512 the mark is 10 px per grid unit (the brand build's own placement);
 * at 192 it is 3.75, so the bar is 45 px wide and its foot lands on a whole
 * pixel. The 512 icon is also the maskable one: the mark sits well inside
 * the 80% safe circle.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const ROOT = resolve(import.meta.dirname, '../../../..')
const ID = JSON.parse(readFileSync(resolve(ROOT, 'docs/brand/src/identity.json'), 'utf8'))
const OUT = resolve(ROOT, 'apps/compliance/public/brand')

/* The same construction as build.mjs: one bar, two cuts of one blade. */
const markPath = (m, k, dx, dy) => {
  const [x0, x1] = m.bar, t = m.top, r = m.rise, d = m.dot, g = m.gap
  const X = (v) => +(dx + v * k).toFixed(3), Y = (v) => +(dy + v * k).toFixed(3)
  return `M${X(x0)} ${Y(t)}L${X(x1)} ${Y(t - r)}V${Y(t - r + d)}L${X(x0)} ${Y(t + d)}Z` +
    `M${X(x0)} ${Y(t + d + g)}L${X(x1)} ${Y(t + d + g - r)}V${Y(m.base)}H${X(x0)}Z`
}

const PLACE = { 512: ID.appIcon['512'], 192: { scale: 3.75, x: 36, y: 37.75 } }
const { ink, white } = ID.colour

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 })
for (const [size, a] of Object.entries(PLACE)) {
  const n = Number(size)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${n}" height="${n}"><rect width="${n}" height="${n}" fill="${ink}"/><path fill="${white}" d="${markPath(ID.mark, a.scale, a.x, a.y)}"/></svg>`
  await page.setContent(`<body style="margin:0;background:${ink}">${svg}`)
  await page.screenshot({ clip: { x: 0, y: 0, width: n, height: n }, path: resolve(OUT, `icon-${n}.png`) })
}
await browser.close()
console.log('icons written to', OUT)
