/**
 * Desk parity (desk pass, brief 5 and 7.1): the desk's client console home
 * has the console's views (Today, This week, Waiting on client); our managed
 * officer starts a deal and sends a link for the client in hand; the console
 * home has "New deal" in its header; the owner exports the inspection pack.
 * It runs on its own server with the desk demo seed:
 *
 *   NEXT_DIST_DIR=.next-desk-parity node_modules/.bin/next build
 *   E2E_PORT=3382 E2E_DATA_NAME=desk-parity-e2e NEXT_DIST_DIR=.next-desk-parity \
 *   E2E_SERVER_COMMAND='IDENTLAYER_SEED_DESK_DEMO=1 node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3382' \
 *   node_modules/.bin/playwright test --project=desk-parity
 *
 * With DESK_PARITY_SHOTS=1 it also saves the new screens to
 * docs/screens/<surface> at 390 and 1440, device scale factor 2, each under
 * 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test'
import { signInAs, streamed } from './helpers'

const expect = baseExpect.configure({ timeout: 20_000 })
const SCREENS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens')
const MAX_BYTES = 1.5 * 1024 * 1024
const SHOTS = process.env['DESK_PARITY_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const

test.describe.configure({ mode: 'serial' })
test.setTimeout(180_000)

async function as(browser: Browser, width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  return { context, page: await context.newPage() }
}

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

async function shot(page: Page, surface: string, name: string, width: number): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${surface}/${name} at ${width} scrolls sideways`).toBeLessThanOrEqual(0)
  if (!SHOTS) return
  await page.evaluate(() => document.fonts.ready)
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  await page.evaluate(() => window.scrollTo(0, 0))
  const file = path.join(SCREENS, surface, `${name}-${width}.png`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  /* The first screen and what follows it, not one tall page: the views and the wizard sit near the top. */
  await page.screenshot({ path: file, fullPage: width < 600, animations: 'disabled', caret: 'hide' })
  if (fs.statSync(file).size >= MAX_BYTES) await page.screenshot({ path: file, fullPage: false, animations: 'disabled', caret: 'hide' })
  expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

async function openEstates(page: Page): Promise<void> {
  await open(page, '/desk')
  await page.locator('[data-testid="clients"] li[data-client="Demo Estates"]').getByTestId('open-console').getByRole('button').click()
  await page.waitForURL('**/desk/console')
  await streamed(page)
}

test('the console home offers "New deal" to the officer and the owner, and it opens the wizard', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await as(browser, width)
    await signInAs(page, 'officer')
    await open(page, '/console')
    const button = page.getByTestId('header-new-deal')
    await expect(button).toBeVisible()
    await shot(page, 'console', 'home-new-deal', width)
    await button.click()
    await page.waitForURL('**/app/deals/new')
    await streamed(page)
    await expect(page.getByTestId('new-deal-form')).toBeVisible()
    await context.close()
  }
  const { context, page } = await as(browser, 1440)
  await signInAs(page, 'owner')
  await open(page, '/console')
  await expect(page.getByTestId('header-new-deal')).toBeVisible()
  await context.close()
})

test('the client console home has the console views, with their definitions, and links stay in the client console', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await as(browser, width)
    await signInAs(page, 'managed-officer')
    await openEstates(page)
    const views = page.getByRole('navigation', { name: 'Queue views' })
    await expect(views.getByRole('link')).toHaveText([/^All/, /^Today/, /^This week/, /^Waiting on client/])
    for (const [label, view, definition] of [
      ['Today', 'today', 'anything due today in Dubai'],
      ['This week', 'this_week', 'The week starts on Monday.'],
      ['Waiting on client', 'waiting_on_client', 'who have their link and have not sent their steps yet'],
    ] as const) {
      await views.getByRole('link', { name: new RegExp(`^${label}`) }).click()
      await page.waitForURL(`**/desk/console?view=${view}*`)
      await streamed(page)
      await expect(page.getByTestId('home-view')).toHaveAttribute('data-view', view)
      await expect(page.locator('#queue')).toContainText(definition)
      const hrefs = await page.getByTestId('home-view').locator('a').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))
      for (const href of hrefs) expect(href).toMatch(/^\/desk\/console\//)
      if (view === 'waiting_on_client') await shot(page, 'desk', 'console-waiting-on-client', width)
      if (view === 'today') await shot(page, 'desk', 'console-views', width)
    }
    await context.close()
  }
})

test('the managed officer starts a deal for the client in hand and sends its buyer a link, on both records', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await as(browser, width)
    await signInAs(page, 'managed-officer')
    await openEstates(page)
    await page.getByTestId('header-new-deal').click()
    await page.waitForURL('**/desk/console/deals/new')
    await streamed(page)
    await expect(page.getByTestId('client-banner')).toHaveAttribute('data-client', 'org-demo-estates')
    await expect(page.locator('#main-content h1')).toHaveText('New deal for Demo Estates')
    await shot(page, 'desk', 'new-deal', width)

    await page.getByRole('combobox', { name: 'Emirate' }).click()
    await page.getByRole('option', { name: 'Dubai' }).click()
    await page.getByLabel('Community or building').fill('Demo Desk Gardens')
    await page.getByLabel('Unit', { exact: true }).fill(`D-${width}`)
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByTestId('new-deal-step-title')).toHaveText('Payment')
    await page.getByLabel('Price in AED').fill('1,250,000')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByTestId('new-deal-step-title')).toHaveText('Parties')
    await page.getByLabel('Full name or company name').fill(`Demo Desk Buyer ${width}`)
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByTestId('new-deal-step-title')).toHaveText('Check and create')
    await page.getByRole('button', { name: 'Create deal' }).click()
    await page.waitForURL((url) => /^\/desk\/console\/decisions\/[^/]+$/.test(url.pathname))
    await streamed(page)
    await expect(page.locator('#main-content h1')).toHaveText(`Demo Desk Gardens, unit D-${width}`)

    const card = page.getByTestId('decision-party-card').filter({ hasText: `Demo Desk Buyer ${width}` })
    const panel = card.getByTestId('send-link')
    await expect(panel).toBeVisible()
    await panel.getByRole('button', { name: 'Create link to copy' }).click()
    await expect(panel.getByTestId('link-ready')).toBeVisible()
    await expect(panel.getByTestId('link-ready').locator('input')).toHaveValue(/\/l\/[A-Za-z0-9_-]+$/)
    await shot(page, 'desk', 'deal-send-link', width)

    /* The desk's record shows both, and the buyer now waits on the client. */
    await open(page, '/desk/console?view=waiting_on_client')
    await expect(page.getByTestId('home-view')).toContainText(`Demo Desk Buyer ${width}`)
    await expect(page.locator('#activity')).toContainText('Started a deal')
    await expect(page.locator('#activity')).toContainText('Created a party link')
    await context.close()
  }
})

test('the new deal page is closed to an officer with no client open', async ({ browser }) => {
  const { context, page } = await as(browser, 1440)
  await signInAs(page, 'managed-officer')
  await open(page, '/desk')
  /* Leave any client open from an earlier test. */
  await open(page, '/desk/console/deals/new')
  if ((await page.getByTestId('client-banner').count()) > 0) {
    await page.getByTestId('client-banner').getByRole('button').first().click()
    await page.waitForURL('**/desk')
    await open(page, '/desk/console/deals/new')
  }
  await expect(page.getByTestId('console-none')).toBeVisible()
  await expect(page.getByTestId('new-deal-form')).toHaveCount(0)
  await context.close()
})

test('the owner exports an inspection pack from the console', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await as(browser, width)
    await signInAs(page, 'owner')
    await open(page, '/console/inspection')
    await expect(page.getByTestId('inspection-refusal')).toHaveCount(0)
    const form = page.getByTestId('inspection-export')
    await expect(form).toBeVisible()
    await shot(page, 'inspection', 'owner-export', width)
    if (width === 1440) {
      await form.getByRole('button', { name: 'Export inspection pack' }).click()
      await page.waitForURL((url) => /^\/console\/inspection\/[^/]+$/.test(url.pathname), { timeout: 60_000 })
      await streamed(page)
      await expect(page.getByTestId('inspection-access')).toContainText('Omar Demo')
    }
    await context.close()
  }
})
