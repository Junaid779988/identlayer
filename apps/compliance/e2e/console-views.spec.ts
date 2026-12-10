/**
 * Console pass (brief 7.1, 7.2, 6.7): the console home's views and "Cleared
 * this week", the officer's deal page (party cards with a progress ring and a
 * risk meter, the sticky file spine, "Record decision" in the header), and
 * dense mode on every console list, rendered once, with a hint on a phone
 * when columns are out of view. It runs on its own server:
 *
 *   NEXT_DIST_DIR=.next-console node_modules/.bin/next build
 *   E2E_PORT=3383 E2E_DATA_NAME=console-e2e NEXT_DIST_DIR=.next-console \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3383' \
 *   node_modules/.bin/playwright test --project=console-views
 *
 * With CONSOLE_VIEWS_SHOTS=1 it saves the new screens to docs/screens/console
 * at 390 and 1440, device scale factor 2, each under 1.5 MB. Two are phone
 * only (decision-parties, dense-more-columns); docs/screens/console/PAIRS.md
 * names their 1440 counterparts.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { seedInfo, signInAs, streamed } from './helpers'

const SHOTS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'console')
const MAX_BYTES = 1.5 * 1024 * 1024

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

const denseSwitch = (page: Page) => page.getByRole('switch', { name: 'Dense table' })

/** Flips the switch; the page is rendered again in the saved view. */
async function setDense(page: Page, on: boolean): Promise<void> {
  if ((await denseSwitch(page).getAttribute('aria-checked')) === String(on)) return
  const saved = page.waitForResponse((response) => response.request().method() === 'POST')
  await denseSwitch(page).click()
  await saved
  await expect(page.locator(`[data-view-shown="${on ? 'table' : 'cards'}"]`).first()).toBeVisible()
}

async function signedIn(browser: Browser, persona: Parameters<typeof signInAs>[1], width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, persona)
  return { context, page }
}

async function shot(page: Page, name: string, width: number): Promise<void> {
  if (process.env['CONSOLE_VIEWS_SHOTS'] !== '1') return
  fs.mkdirSync(SHOTS, { recursive: true })
  const file = path.join(SHOTS, `${name}-${width}.png`)
  await page.screenshot({ path: file, fullPage: width >= 1000 })
  expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

test.describe.configure({ mode: 'serial' })

test('the console home shows Due today, Cleared this week and the queue views with their definitions', async ({ browser }) => {
  const { context, page } = await signedIn(browser, 'officer', 1440)
  await open(page, '/console')
  for (const id of ['summary-urgent', 'summary-cleared', 'summary-reports']) await expect(page.getByTestId(id)).toBeVisible()
  await expect(page.getByTestId('summary-cleared')).toContainText('Deals cleared this week')
  const views = page.getByRole('navigation', { name: 'Queue views' })
  for (const name of ['All', 'Today', 'This week', 'Waiting on client']) await expect(views.getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible()

  await views.getByRole('link', { name: /^Today/ }).click()
  await streamed(page)
  await expect(page.getByTestId('home-view')).toHaveAttribute('data-view', 'today')
  await expect(page.getByText('Reports to file without delay, and anything due today in Dubai or already past its date.')).toBeVisible()
  /* The seed's REAR due without delay is in Today. */
  await expect(page.getByTestId('queue').locator('[data-kind="report"]').first()).toBeVisible()
  const today = await page.getByTestId('queue').locator('li').count()

  await page.getByRole('navigation', { name: 'Queue views' }).getByRole('link', { name: /^This week/ }).click()
  await streamed(page)
  await expect(page.getByTestId('home-view')).toHaveAttribute('data-view', 'this_week')
  expect(await page.getByTestId('queue').locator('li').count()).toBeGreaterThanOrEqual(today)

  await page.getByRole('navigation', { name: 'Queue views' }).getByRole('link', { name: /^Waiting on client/ }).click()
  await streamed(page)
  await expect(page.getByTestId('home-view')).toHaveAttribute('data-view', 'waiting_on_client')
  await expect(page.getByText('Nothing here needs you until they send.')).toBeVisible()
  await expect(page.getByTestId('waiting-on-client').locator('> li').first()).toBeVisible()
  await context.close()
})

test('dense mode sends each list once, on the home queue and every console list STATUS names', async ({ browser }) => {
  const { context, page } = await signedIn(browser, 'officer', 1440)
  await open(page, '/console')
  await setDense(page, true)
  await expect(page.getByTestId('queue-table')).toBeVisible()
  /* The page as sent: the table, and no row cards, in the HTML and in the data that follows it. */
  const html = await (await page.request.get('/console')).text()
  expect(html).toContain('queue-table')
  expect(html).not.toContain('data-testid="queue"')
  expect(html).not.toMatch(/\\?"data-testid\\?":\\?"queue\\?"/)
  for (const [address, table] of [
    ['/console/audit', 'audit-table'],
    ['/console?view=waiting_on_client', 'waiting-table'],
  ] as const) {
    await open(page, address)
    await expect(page.getByTestId(table)).toBeVisible()
  }
  /* The seed has no monitoring results and no reused identities: the switch is there and remembered, the empty state stands in for both views. */
  for (const address of ['/console/monitoring', '/console/reused']) {
    await open(page, address)
    await expect(denseSwitch(page)).toHaveAttribute('aria-checked', 'true')
  }
  /* Back to cards: the cards come back from the server. */
  await open(page, '/console/audit')
  await setDense(page, false)
  await expect(page.getByTestId('audit-events')).toBeVisible()
  await context.close()

  for (const [persona, address, table] of [
    ['dealer-officer', '/dealer/officer', 'dealer-reports-table'],
    ['dealer-officer', '/dealer/officer/customers', 'dealer-officer-customers-table'],
    ['dealer-officer', '/dealer/officer/suppliers', 'supplier-table'],
    ['csp-officer', '/provider/officer', 'officer-engagement-table'],
  ] as const) {
    const signed = await signedIn(browser, persona, 1440)
    await open(signed.page, address)
    await setDense(signed.page, true)
    await expect(signed.page.getByTestId(table)).toBeVisible()
    await signed.context.close()
  }
})

test('on a phone the dense table says more columns scroll, until the end is reached', async ({ browser }) => {
  const { context, page } = await signedIn(browser, 'officer', 390)
  await open(page, '/console/queue')
  await setDense(page, true)
  const hint = page.getByTestId('more-columns').first()
  await expect(hint).toBeVisible()
  await expect(hint).toHaveText('Scroll sideways for more columns')
  await shot(page, 'dense-more-columns', 390)
  /* The box is a keyboard stop named by its caption, and the page itself does not scroll sideways. */
  const box = page.locator('[data-overflows="true"]').first()
  await expect(box).toHaveAttribute('tabindex', '0')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  await box.evaluate((element) => element.scrollTo({ left: element.scrollWidth }))
  await expect(hint).toBeHidden()
  await setDense(page, false)
  await context.close()
})

test('the officer deal page: Record decision in the header, party cards with ring and meter, the spine stays in view', async ({ browser }) => {
  const deal = seedInfo().deals['marinaGate']
  if (deal === undefined) throw new Error('The seed has no Marina Gate deal')
  for (const width of [1440, 390]) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await open(page, `/console/decisions/${deal}`)
    const cards = page.getByTestId('decision-party-card')
    await expect(cards.first()).toBeVisible()
    await expect(cards.first().getByRole('img', { name: /of \d+ checks done/ })).toBeVisible()
    await expect(page.getByTestId('decision-party-risk').first()).toBeVisible()
    await shot(page, 'decision', width)
    /* Review: the page never scrolls sideways, and each party card fits the screen (390 and 1440). */
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    for (const card of await cards.all()) {
      const box = await card.boundingBox()
      expect(box).not.toBeNull()
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width)
    }
    if (width === 390) {
      await cards.first().scrollIntoViewIfNeeded()
      await shot(page, 'decision-parties', width)
    }
    const action = page.getByTestId('header-record-decision')
    await expect(action).toBeVisible()
    await expect(action).toHaveText('Record decision')
    await action.click()
    await expect(page).toHaveURL(/#record-decision$/)
    await expect(page.getByTestId('decision-form')).toBeInViewport()
    if (width === 1440) {
      /* Scrolled to the form, the spine's top is still on screen. */
      const top = await page.getByTestId('decision-spine').evaluate((element) => element.getBoundingClientRect().top)
      expect(top).toBeGreaterThanOrEqual(0)
      expect(top).toBeLessThan(200)
    }
    await context.close()
  }
})

test('the home and the deal page at 390 and 1440 for the record', async ({ browser }) => {
  test.skip(process.env['CONSOLE_VIEWS_SHOTS'] !== '1', 'Screenshots only with CONSOLE_VIEWS_SHOTS=1')
  for (const width of [1440, 390]) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await open(page, '/console')
    await shot(page, 'home-views', width)
    await open(page, '/console?view=waiting_on_client')
    await shot(page, 'home-waiting-on-client', width)
    await context.close()
  }
})
