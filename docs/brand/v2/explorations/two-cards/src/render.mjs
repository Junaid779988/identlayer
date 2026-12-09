// Renders the PNG files with Playwright: node docs/brand/v2/explorations/two-cards/src/render.mjs
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright')
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const b = await chromium.launch()
async function png(svgFile, size, outFile) {
  const p = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
  const svg = readFileSync(join(root, svgFile), 'utf8')
  await p.setContent(`<html><head><style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style></head><body>${svg}</body></html>`)
  await p.waitForTimeout(100)
  await p.screenshot({ path: join(root, outFile), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } })
  await p.close()
}
await png('app-icon.svg', 180, 'app-icon-180.png')
await png('app-icon.svg', 512, 'app-icon-512.png')
await png('app-icon-ink.svg', 512, 'app-icon-ink-512.png')
await png('mark-16.svg', 16, 'favicon-16.png')
await png('mark-32.svg', 32, 'favicon-32.png')
const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 })
await p.goto('file://' + join(root, 'sheet.html'))
await p.waitForTimeout(400)
await p.screenshot({ path: join(root, 'sheet.png'), fullPage: true })
await b.close()
