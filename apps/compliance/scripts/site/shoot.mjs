/**
 * Screenshots of the marketing home page (docs/site/SYSTEM.md, "Checking a page").
 *
 *   node scripts/site/shoot.mjs [base] [outDir] [what]
 *   node scripts/site/shoot.mjs http://localhost:3421 ../../docs/screens/site-v2
 *
 * `what` is one of: pages (default: first screen and full page at 1440, 1024,
 * 820 and 390), film (frozen frames, 0.2 s apart, for the overlap check),
 * cash (the scroll moment at four points), record (the ledger before and
 * after the tamper button), menu (the phone menu open).
 *
 * The film is frozen at its last frame with ?t=16. For the full page the
 * cash moment's runway is flattened, so the end state is drawn once.
 */
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const [base = 'http://localhost:3421', outArg = 'docs/screens/site-v2', what = 'pages', path = '/'] = process.argv.slice(2)
const out = resolve(outArg)
mkdirSync(out, { recursive: true })
const name = path === '/' ? 'home' : path.replace(/^\//, '').replaceAll('/', '-')
const WIDTHS = [
  [1440, 900],
  [1024, 768],
  [820, 1180],
  [390, 844],
]
const HIDE_DEV = 'nextjs-portal{display:none!important}'
const FLATTEN = '.ed-pin{block-size:auto!important}.ed-stage{position:static!important;block-size:auto!important;padding-block:48px}'

const browser = await chromium.launch()
async function open(width, height, query) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  page.on('pageerror', (error) => console.log('page error', width, error.message))
  page.on('console', (message) => message.type() === 'error' && console.log('console error', width, message.text()))
  await page.goto(`${base}${path}${query}`, { waitUntil: 'networkidle' })
  await page.addStyleTag({ content: HIDE_DEV })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(400)
  return page
}

if (what === 'pages') {
  for (const [width, height] of WIDTHS) {
    let page = await open(width, height, '?t=16')
    await page.screenshot({ path: join(out, `${name}-${width}-first.png`) })
    await page.close()
    page = await open(width, height, '?t=16&p=1')
    await page.addStyleTag({ content: FLATTEN })
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(out, `${name}-${width}-full.png`), fullPage: true })
    console.log(width, 'height', await page.evaluate(() => document.documentElement.scrollHeight))
    await page.close()
  }
}

if (what === 'film') {
  for (const [width, height] of [WIDTHS[0], WIDTHS[3]]) {
    const page = await open(width, height, '?t=0')
    const film = await page.$('.ed-film-wrap')
    for (let i = 0; i <= 80; i += 1) {
      const t = Math.round(i * 2) / 10
      await page.evaluate((s) => window.dispatchEvent(new CustomEvent('edfilm:seek', { detail: s })), t)
      await page.waitForTimeout(30)
      await film.screenshot({ path: join(out, `film-${width}-t${t.toFixed(1)}.png`) })
    }
    await page.close()
  }
}

if (what === 'cash') {
  for (const [width, height] of [WIDTHS[0], WIDTHS[3]]) {
    const page = await open(width, height, '?t=16')
    for (const p of [0.1, 0.4, 0.6, 0.9]) {
      const y = await page.evaluate((share) => {
        const pin = document.querySelector('.ed-pin')
        const top = pin.getBoundingClientRect().top + window.scrollY
        return top + share * (pin.offsetHeight - window.innerHeight)
      }, p)
      await page.evaluate((top) => window.scrollTo(0, top), y)
      await page.waitForTimeout(300)
      await page.screenshot({ path: join(out, `cash-${width}-p${p}.png`) })
    }
    await page.close()
  }
}

if (what === 'record') {
  for (const [width, height] of [WIDTHS[0], WIDTHS[3]]) {
    for (const tamper of ['0', '1']) {
      const page = await open(width, height, `?t=16&tamper=${tamper}`)
      await page.waitForTimeout(400)
      await (await page.$('#record')).screenshot({ path: join(out, `record-${width}-tamper${tamper}.png`) })
      await page.close()
    }
  }
}

if (what === 'menu') {
  const page = await open(390, 844, '?t=16')
  await page.click('.ed-menu-button')
  await page.waitForTimeout(200)
  await page.screenshot({ path: join(out, 'menu-390.png') })
  await page.close()
}

await browser.close()
