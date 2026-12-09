// Captures stills. Run from the repository root: node docs/site/v2/reference/shoot.cjs [only]
const { chromium } = require('playwright')
const path = require('path')
const dir = __dirname
const url = 'file://' + path.join(dir, 'index.html')
const only = process.argv[2]
const out = (n) => path.join(dir, 'shots', n + '.png')
;(async () => {
  const browser = await chromium.launch()
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    page.on('console', (m) => { if (m.type() === 'error') console.log('console error', w, m.text()) })
    page.on('pageerror', (e) => console.log('page error', w, e.message))
    if (!only || only === 'first') {
      await page.goto(url + '?t=16'); await page.waitForTimeout(500); await page.screenshot({ path: out(`first-${w}`) })
    }
    if (!only || only === 'film') {
      for (const t of [0.6, 2.0, 4.1, 6.4, 8.5, 10.8, 13.0, 15.0]) {
        await page.goto(url + '?t=' + t); await page.waitForTimeout(350)
        const el = await page.$('.film-wrap')
        await el.screenshot({ path: out(`film-t${t}-${w}`) })
      }
    }
    if (!only || only === 'cash') {
      await page.goto(url + '?t=16'); await page.waitForTimeout(300)
      for (const p of [0.1, 0.4, 0.6, 0.9]) {
        const y = await page.evaluate((p) => { const pin = document.getElementById('pin'); const top = pin.getBoundingClientRect().top + scrollY; return top + p * (pin.offsetHeight - innerHeight) }, p)
        await page.evaluate((y) => scrollTo(0, y), y); await page.waitForTimeout(250)
        await page.screenshot({ path: out(`cash-p${p}-${w}`) })
      }
    }
    if (!only || only === 'record') {
      for (const tam of ['0', '1']) {
        await page.goto(url + '?t=16&tamper=' + tam); await page.waitForTimeout(500)
        const el = await page.$('#record')
        await el.screenshot({ path: out(`record-tamper${tam}-${w}`) })
      }
    }
    if (!only || only === 'menu') {
      if (w === 390) { await page.goto(url + '?t=16'); await page.waitForTimeout(300); await page.click('#menuBtn'); await page.waitForTimeout(200); await page.screenshot({ path: out('menu-390') }) }
    }
    if (!only || only === 'full') {
      await page.goto(url + '?t=16&p=1'); await page.waitForTimeout(500)
      await page.addStyleTag({ content: '.pin{height:auto!important}.pin .stage{position:static!important;height:auto!important;padding:48px 0}' })
      await page.evaluate(() => { window.dispatchEvent(new Event('resize')) }); await page.waitForTimeout(300)
      await page.screenshot({ path: out(`full-${w}`), fullPage: true })
      const H = await page.evaluate(() => document.documentElement.scrollHeight); console.log('height', w, H)
    }
    await ctx.close()
  }
  await browser.close()
})()
