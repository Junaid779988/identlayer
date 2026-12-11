/**
 * The marketing site (docs/site/v2/DIRECTION.md), through the running app.
 *
 * It runs on its own server, port and data directory, so it never touches the
 * shared build or another surface's run. Marketing pages need no seed:
 *
 *   E2E_PORT=3433 E2E_DATA_NAME=site-e2e NEXT_DIST_DIR=.next-site-e2e \
 *   E2E_SERVER_COMMAND='node_modules/.bin/next dev -p 3433' \
 *   node_modules/.bin/playwright test --project=site
 *
 * What it holds the site to: every page renders one h1, every link on it
 * resolves, nothing is wider than a 390 px phone, the console stays clean,
 * the walkthrough form sends in local mode, and a visitor who asks for
 * reduced motion sees the hero film and the cash moment already finished.
 */
import { expect as baseExpect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { keyScreenWithDetail } from './key-screen'
import { streamed } from './helpers'

/* Every page of the site. The sitemap test below fails if the sitemap lists one that is missing here. */
const GUIDES = [
  'who-supervises-real-estate-brokers',
  'beneficial-owners-25-percent',
  'source-of-funds',
  'sanctions-screening',
  'real-estate-activity-report',
  'record-keeping-five-years',
  'politically-exposed-persons',
  'enhanced-checks-high-risk-countries',
  'tipping-off',
  'str-and-sar',
  /* Checks pass: one guide per sector page beside real estate. */
  'dealer-report-55000-dirhams',
  'company-service-providers-in-scope',
  'accountants-in-scope',
]
const ROUTES = [
  '/',
  '/real-estate',
  '/how-it-works',
  '/inspection',
  '/security',
  '/pricing',
  '/coming-next',
  '/precious-metals-and-stones',
  '/corporate-service-providers',
  '/auditors-and-accountants',
  '/guides',
  ...GUIDES.map((slug) => `/guides/${slug}`),
  '/about',
  '/contact',
  '/privacy',
  '/terms',
]
const MISSING = '/this-page-does-not-exist'

test.setTimeout(180_000)
/* The dev server compiles each page on its first visit, so the first look can be slow. */
const expect = baseExpect.configure({ timeout: 20_000 })

/** Opens a page and collects what its console says, so a test can assert silence. */
async function visit(page: Page, route: string) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`)
  })
  const response = await page.goto(route, { waitUntil: 'networkidle' })
  await streamed(page)
  return { response, errors }
}

test.describe('every page', () => {
  test('the sitemap lists only pages this spec visits', async ({ request }) => {
    const xml = await (await request.get('/sitemap.xml')).text()
    const listed = [...xml.matchAll(/<loc>https?:\/\/[^/<]+(\/[^<]*)<\/loc>/g)].map((match) => match[1] ?? '')
    expect(listed.length).toBeGreaterThan(5)
    for (const route of listed) expect(ROUTES, `sitemap lists ${route}`).toContain(route)
  })

  for (const route of ROUTES) {
    test(`${route} renders one h1, a clean console and resolving links`, async ({ page }) => {
      const { response, errors } = await visit(page, route)
      expect(response?.status(), route).toBe(200)
      await expect(page.locator('h1')).toHaveCount(1)
      await expect(page.locator('h1')).toBeVisible()
      await expect(page.locator('main#main')).toHaveCount(1)
      expect(await page.title()).toMatch(/identlayer/)

      /* Links: same-page anchors land on an element, site links answer below 400, outside links are https. */
      const hrefs = await page.locator('a[href]').evaluateAll((links) => [...new Set(links.map((link) => link.getAttribute('href') ?? ''))])
      for (const href of hrefs) {
        if (href.startsWith('#')) {
          expect(await page.locator(`[id="${decodeURIComponent(href.slice(1))}"]`).count(), `${route} links to ${href}`).toBe(1)
        } else if (href.startsWith('/')) {
          const target = href.split('#')[0] ?? href
          const answer = await page.request.get(target, { maxRedirects: 5 })
          expect(answer.status(), `${route} links to ${href}`).toBeLessThan(400)
        } else {
          expect(href, `${route} links outside to ${href}`).toMatch(/^(https:\/\/|mailto:)/)
        }
      }

      /* The heading outline never skips a level. */
      const levels = await page.locator('h1, h2, h3, h4, h5, h6').evaluateAll((heads) => heads.map((head) => Number(head.tagName[1])))
      levels.reduce((previous, level) => {
        expect(level, `${route}: h${level} after h${previous}`).toBeLessThanOrEqual(previous + 1)
        return level
      }, 1)

      expect(errors, route).toEqual([])
    })
  }

  test('the site says the other sectors have demo workspaces, not offered yet, and never that their screens are not built', async ({ request }) => {
    for (const route of ['/', '/coming-next']) {
      const html = await (await request.get(route)).text()
      expect(html, route).not.toMatch(/screens are not built|Their screens are not built|their screens are not built/i)
    }
    const html = await (await request.get('/coming-next')).text()
    expect(html).toContain('demo workspaces exist for dealers, corporate service providers, and auditors and accountants')
    expect(html).toContain('They are not offered yet')
  })

  test('each sector page says what is built today and that it is not offered yet, and the old /sectors paths lead to it', async ({ page, request }) => {
    for (const route of ['/precious-metals-and-stones', '/corporate-service-providers', '/auditors-and-accountants']) {
      await page.goto(route, { waitUntil: 'networkidle' })
      await streamed(page)
      const today = page.locator('#today')
      await expect(today.getByRole('heading', { name: 'What you can use today.' })).toBeVisible()
      await expect(today.getByText('Demo organisations only').first()).toBeVisible()
      await expect(today.getByText('Built, not connected').first()).toBeVisible()
      await expect(today.getByText('Not offered yet')).toBeVisible()
      const old = await request.get(`/sectors${route}`, { maxRedirects: 0 })
      expect(old.status(), `/sectors${route}`).toBe(308)
      expect(old.headers()['location'], `/sectors${route}`).toBe(route)
    }
  })

  test('the Sectors button opens the list of sector pages and Escape closes it', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' })
    await streamed(page)
    const button = page.getByRole('button', { name: 'Sectors' })
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    const panel = page.locator('#ed-sectors')
    await expect(panel.getByRole('link', { name: /Precious metals and stones/ })).toHaveAttribute('href', '/precious-metals-and-stones')
    await expect(panel.getByRole('link', { name: /Real estate brokers/ })).toHaveAttribute('href', '/real-estate')
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(button).toBeFocused()
    await button.click()
    await panel.getByRole('link', { name: /Auditors and accountants/ }).click()
    await expect(page).toHaveURL(/\/auditors-and-accountants$/)
    await streamed(page)
    await expect(page.locator('h1')).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Sectors' })).toHaveAttribute('aria-expanded', 'false')
  })

  /*
   * Docs pass: the home page body links the four sector pages, with the names
   * and states of the Sectors list, under the "Where identlayer is today"
   * paragraph. With HOME_SECTORS_SHOTS=1 it saves docs/screens/site-sectors/home-sectors-<width>.png
   * (a key screen) and home-sectors-detail-<width>.png (the section) at 390
   * and 1440, device scale factor 2, each under 1.5 MB.
   */
  test('the home page body links each sector page, with its state', async ({ browser }) => {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' })
      const page = await context.newPage()
      await page.goto('/', { waitUntil: 'networkidle' })
      await streamed(page)
      const list = page.getByTestId('home-sectors')
      await expect(list.getByRole('heading', { name: 'The four kinds of business' })).toBeVisible()
      for (const [name, href, state] of [
        ['Real estate brokers', '/real-estate', 'Open to brokerages'],
        ['Precious metals and stones', '/precious-metals-and-stones', 'Demo workspace, not offered yet'],
        ['Corporate service providers', '/corporate-service-providers', 'Demo workspace, not offered yet'],
        ['Auditors and accountants', '/auditors-and-accountants', 'Demo workspace, not offered yet'],
      ] as const) {
        const link = list.getByRole('link', { name: new RegExp(`^${name}`) })
        await expect(link).toHaveAttribute('href', href)
        await expect(link).toContainText(state)
        const box = await link.boundingBox()
        expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
      if (process.env['HOME_SECTORS_SHOTS'] === '1') {
        /* A key screen with the section in view, the site header included, and the section alone as `home-sectors-detail` (polish pass; e2e/key-screen.ts). */
        await keyScreenWithDetail(page.locator('#now'), 'site-sectors', 'home-sectors', width)
      }
      await list.getByRole('link', { name: /^Corporate service providers/ }).click()
      await expect(page).toHaveURL(/\/corporate-service-providers$/)
      await streamed(page)
      await expect(page.locator('h1')).toHaveCount(1)
      await context.close()
    }
  })

  test('an unknown address answers 404 inside the site', async ({ page }) => {
    const response = await page.goto(MISSING)
    await streamed(page)
    expect(response?.status()).toBe(404)
    await expect(page.locator('h1')).toHaveCount(1)
    await expect(page.getByTestId('not-found')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/')
  })
})

test.describe('on a 390 px phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  for (const route of [...ROUTES, MISSING]) {
    test(`${route} is no wider than the screen`, async ({ page }) => {
      await page.goto(route, { waitUntil: 'networkidle' })
      await streamed(page)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `${route} scrolls sideways by ${overflow} px`).toBeLessThanOrEqual(0)
    })
  }

  test('the menu opens, keeps focus inside and closes on Escape', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' })
    await streamed(page)
    const button = page.getByRole('button', { name: 'Menu' })
    await button.click()
    const sheet = page.getByRole('dialog')
    await expect(sheet).toBeVisible()
    await expect(sheet.getByRole('link').first()).toBeFocused()
    for (let i = 0; i < 12; i++) await page.keyboard.press('Tab')
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest('header')))).toBe(true)
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await expect(page.getByRole('button', { name: 'Menu' })).toBeFocused()
  })
})

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('the hero film shows its finished last frame, and the cash moment its end', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' })
    await streamed(page)
    await expect(page.locator('html')).toHaveAttribute('data-edfilm', 'ready')
    const film = await page.evaluate(() => {
      const sheets = [...document.querySelectorAll<HTMLElement>('[data-film-sheet]')]
      return {
        sheets: sheets.length,
        landed: sheets.filter((sheet) => getComputedStyle(sheet).visibility === 'visible' && getComputedStyle(sheet).transform === 'none').length,
        fingerprint: getComputedStyle(document.querySelector('[data-film="fp"]') as Element).visibility,
        empty: getComputedStyle(document.querySelector('[data-film="empty"]') as Element).visibility,
      }
    })
    expect(film.sheets).toBe(6)
    expect(film.landed).toBe(6)
    expect(film.fingerprint).toBe('visible')
    expect(film.empty).toBe('hidden')
    /* Nothing is running: the control offers to play the film again. */
    await expect(page.getByRole('button', { name: /again/i })).toBeVisible()

    const draft = page.locator('.ed-paper-draft')
    await draft.scrollIntoViewIfNeeded()
    await expect(page.locator('.ed-pin.ed-cash-over')).toHaveCount(1)
    expect(await draft.evaluate((node) => getComputedStyle(node).transform)).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/)
  })
})

test.describe('the walkthrough form, in local mode', () => {
  test.describe.configure({ mode: 'serial' })

  test('an empty send names every missing field and puts the cursor in the first', async ({ page }) => {
    await page.goto('/contact', { waitUntil: 'networkidle' })
    await streamed(page)
    const form = page.getByTestId('walkthrough-form')
    await form.getByRole('button', { name: 'Request a walkthrough' }).click()
    await expect(form.getByRole('alert')).toHaveText('Check the fields marked below, then send again.')
    await expect(form.getByLabel('Your name')).toBeFocused()
    await expect(form.getByLabel('Your name')).toHaveAttribute('aria-invalid', 'true')
    await expect(form.getByText('Enter your name.')).toBeVisible()
    await expect(form.getByText('Choose where your firm is licensed. If you do not know, choose Not sure.')).toBeVisible()
  })

  test('a filled send says it is sent and leaves one email in the outbox', async ({ page }) => {
    const outbox = path.join(E2E_DATA_DIR, 'outbox.json')
    const before = fs.existsSync(outbox) ? (JSON.parse(fs.readFileSync(outbox, 'utf8')) as unknown[]).length : 0

    await page.goto('/contact', { waitUntil: 'networkidle' })
    await streamed(page)
    const form = page.getByTestId('walkthrough-form')
    await form.getByLabel('Your name').fill('Demo Person')
    await form.getByLabel('Work email').fill('demo.person@example.com')
    await form.getByLabel('Brokerage name').fill('Demo Realty')
    await form.getByLabel('Mainland').check()
    await form.getByRole('button', { name: 'Request a walkthrough' }).click()

    const sent = page.getByTestId('walkthrough-sent')
    await expect(sent).toBeVisible()
    await expect(sent.getByRole('heading', { name: 'Request sent.' })).toBeVisible()
    await expect(sent).toBeFocused()

    const after = JSON.parse(fs.readFileSync(outbox, 'utf8')) as { subject: string }[]
    expect(after).toHaveLength(before + 1)
    expect(after[after.length - 1]?.subject).toBe('Walkthrough request from Demo Realty')
  })
})
