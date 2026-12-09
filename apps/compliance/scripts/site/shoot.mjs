/**
 * Screenshots of marketing pages (docs/site/SYSTEM.md, "How to screenshot").
 *
 *   node scripts/site/shoot.mjs [base] [outdir] [route] [widths]
 *   node scripts/site/shoot.mjs http://localhost:3301 ../../docs/screens/site / 1440,1024,820,390
 *
 * For each width: the first screen, the full page (after scrolling through it
 * so every reveal has run), and the film frozen at six moments.
 * Set REDUCED=1 to emulate prefers-reduced-motion.
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const [base = 'http://localhost:3301', out = '../../docs/screens/site', route = '/', list = '1440,1024,820,390', film = '1'] = process.argv.slice(2)
const widths = list.split(',').map(Number)
const HEIGHT = { 1440: 900, 1024: 768, 820: 1180, 390: 844 }
const MOMENTS = [2.0, 4.4, 8.0, 10.8, 13.8, 18.6]
const name = route === '/' ? 'home' : route.replace(/^\//, '').replaceAll('/', '-')
mkdirSync(out, { recursive: true })

const browser = await chromium.launch()
for (const width of widths) {
  const height = HEIGHT[width] ?? 900
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: process.env.REDUCED ? 'reduce' : 'no-preference' })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto(base + route, { waitUntil: 'networkidle' })
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1400)
  const suffix = process.env.REDUCED ? '-reduced' : ''
  if (film === '1' && route === '/') await page.evaluate(() => window.seekFilm?.(8.0))
  await page.screenshot({ path: `${out}/${name}-${width}-first${suffix}.png` })
  if (film === '1' && route === '/') {
    for (const t of MOMENTS) {
      await page.evaluate((t) => window.seekFilm?.(t), t)
      await page.waitForTimeout(60)
      const stage = page.locator('.mk-stage')
      await stage.screenshot({ path: `${out}/${name}-${width}-film-t${t.toFixed(1).padStart(4, '0')}${suffix}.png` })
    }
  }
  /* The journey: one viewport shot per chapter, centred. */
  const chapters = await page.locator('[data-seq-chapter]').count()
  for (let i = 0; i < chapters; i += 1) {
    await page.evaluate((i) => {
      const c = document.querySelectorAll('[data-seq-chapter]')[i]
      const boxes = Array.from(c.children, (k) => k.getBoundingClientRect()).filter((b) => b.height > 0)
      const top = boxes[0].top
      const bottom = boxes[boxes.length - 1].bottom
      const box = { top, height: bottom - top }
      const stage = document.querySelector('[data-seq-stage]').getBoundingClientRect()
      const narrow = window.innerWidth < 900
      const anchor = narrow ? stage.height + 56 + (window.innerHeight - stage.height - 56) * 0.45 : window.innerHeight / 2
      window.scrollBy(0, box.top + box.height / 2 - anchor)
    }, i)
    await page.waitForTimeout(250)
    await page.evaluate((i) => window.scrollBy(0, 1), i)
    await page.waitForTimeout(250)
    await page.screenshot({ path: `${out}/${name}-${width}-journey-${i + 1}${process.env.REDUCED ? '-reduced' : ''}.png` })
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  /* Scroll through so reveals and play-on-view run, then back to the top. */
  const total = await page.evaluate(() => document.documentElement.scrollHeight)
  for (let y = 0; y < total; y += Math.round(height * 0.6)) {
    await page.mouse.wheel(0, Math.round(height * 0.6))
    await page.waitForTimeout(120)
  }
  /* WAIT (ms) lets play-on-view graphics finish before the full-page shot. */
  await page.waitForTimeout(Number(process.env.WAIT ?? 1500))
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/${name}-${width}-full${suffix}.png`, fullPage: true })
  if (errors.length) console.log(width, 'errors:', errors.slice(0, 5).join(' | '))
  await page.close()
}
await browser.close()
console.log('done')
