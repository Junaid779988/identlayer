// Captures stills. Run from the repository root: node docs/site/v2/concepts/editorial/shoot.cjs [only]
const { chromium } = require('playwright')
const path = require('path')
const dir = __dirname
const url = 'file://' + path.join(dir, 'index.html')
const only = process.argv[2]
;(async () => {
  const browser = await chromium.launch()
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    const shot = (n) => page.screenshot({ path: path.join(dir, 'shots', `${n}-${w}.png`) })
    if (!only || only === 'first') {
      await page.goto(url + '?t=20'); await page.waitForTimeout(400); await shot('first')
    }
    if (!only || only === 'film') {
      for (const t of [0.6, 3.6, 6.2, 10.9, 15.5]) {
        await page.goto(url + '?t=' + t); await page.waitForTimeout(300)
        const el = await page.$('.film-wrap')
        await el.screenshot({ path: path.join(dir, 'shots', `film-t${t}-${w}.png`) })
      }
    }
    if (!only || only === 'cash') {
      await page.goto(url + '?t=20'); await page.waitForTimeout(300)
      for (const p of [0.12, 0.45, 0.68, 0.95]) {
        const y = await page.evaluate((p) => { const pin = document.getElementById('pin'); const top = pin.getBoundingClientRect().top + scrollY; return top + p * (pin.offsetHeight - innerHeight) }, p)
        await page.evaluate((y) => scrollTo(0, y), y); await page.waitForTimeout(250)
        await shot('cash-p' + p)
      }
    }
    if (!only || only === 'full') {
      await page.goto(url + '?t=20'); await page.waitForTimeout(300)
      await page.evaluate(() => scrollTo(0, document.getElementById('pin').offsetTop + document.getElementById('pin').offsetHeight)); await page.waitForTimeout(200)
      await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(200)
      await page.addStyleTag({ content: '.pin{height:auto!important}.pin .stage{position:static!important;height:auto!important;padding:40px 0}' })
      await page.evaluate(() => { window.dispatchEvent(new Event('resize')) })
      await page.screenshot({ path: path.join(dir, 'shots', `full-${w}.png`), fullPage: true })
    }
    await ctx.close()
  }
  await browser.close()
})()
