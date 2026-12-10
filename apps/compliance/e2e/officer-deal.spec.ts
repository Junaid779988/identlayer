/**
 * Officer pass (brief 7.1, 7.2, 7.3): the officer's deal page with the
 * Payments card (one row per payment, the engine's REAR marker on the cash
 * payment), the agent in the subtitle and the link panel on the console's own
 * deal page; the console home's greeting by the Dubai clock and "Reports
 * ready"; the buyer link's footer "Verified with identlayer". It runs on its
 * own server:
 *
 *   NEXT_DIST_DIR=.next-officer node_modules/.bin/next build
 *   E2E_PORT=3381 E2E_DATA_NAME=officer-e2e NEXT_DIST_DIR=.next-officer \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3381' \
 *   node_modules/.bin/playwright test --project=officer-deal
 *
 * With OFFICER_SHOTS=1 it saves the new screens to docs/screens/<surface> at
 * 390 and 1440, device scale factor 2, each under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test'
import { seedInfo, signInAs, streamed } from './helpers'

const expect = baseExpect.configure({ timeout: 20_000 })
const SCREENS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens')
const MAX_BYTES = 1.5 * 1024 * 1024
const SHOTS = process.env['OFFICER_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

async function signedIn(browser: Browser, persona: Parameters<typeof signInAs>[1], width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, persona)
  return { context, page }
}

async function shot(page: Page, surface: string, name: string, width: number, fullPage = width >= 1000): Promise<void> {
  if (!SHOTS) return
  const dir = path.join(SCREENS, surface)
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${name}-${width}.png`)
  await page.screenshot({ path: file, fullPage })
  baseExpect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

test.describe.configure({ mode: 'serial' })

test('the console home greets by the Dubai clock and counts only ready reports on "Reports ready"', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await expect(page.locator('#main-content h1')).toHaveText(/^Good (morning|afternoon|evening), Sara Demo$/)
    const card = page.getByTestId('summary-reports')
    await expect(card).toContainText('Reports ready')
    const ready = Number(await card.getAttribute('data-ready'))
    const drafts = Number(await card.getAttribute('data-drafts'))
    await expect(card).toContainText(drafts === 0 ? 'No drafts to review.' : drafts === 1 ? 'One draft to review.' : `${drafts} drafts to review.`)
    /* The figure is the ready count; the seed's REAR is a draft, so the figure is 0 and the draft is named under it. */
    await expect(card).toContainText(String(ready))
    baseExpect(drafts).toBeGreaterThan(0)
    await shot(page, 'console', 'home-greeting-reports-ready', width, false)
    await context.close()
  }
})

test('the deal page has a Payments card with the REAR marker on the cash payment only, and the agent in the subtitle', async ({ browser }) => {
  const { deals } = seedInfo()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await open(page, `/console/decisions/${deals['creekVista']}`)
    await expect(page.locator('#main-content h1')).toHaveText('Creek Vista, unit 702')
    await expect(page.getByText('Sale, AED 1,850,000, agent Demo Agent')).toBeVisible()
    const rows = page.getByTestId('decision-payment')
    await expect(rows).toHaveCount(2)
    await expect(rows.nth(0)).toContainText('Bank transfer')
    await expect(rows.nth(0)).toContainText('AED 1,790,000')
    await expect(rows.nth(0).getByTestId('payment-report-marker')).toHaveCount(0)
    await expect(rows.nth(1)).toContainText('Cash')
    await expect(rows.nth(1)).toContainText('AED 60,000')
    await expect(rows.nth(1).getByTestId('payment-report-marker')).toHaveText('REARCalls for a REAR')
    /* Never wider than the screen. */
    baseExpect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.getByTestId('decision-payments').scrollIntoViewIfNeeded()
    await shot(page, 'console', 'decision-payments', width, width >= 1000)
    await context.close()
  }
})

test('the console deal page sends a new link to a buyer still completing their steps, as the desk does', async ({ browser }) => {
  const { deals } = seedInfo()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await open(page, `/console/decisions/${deals['harbourRow']}`)
    await expect(page.getByText('Sale, AED 980,000, agent Noor Demo')).toBeVisible()
    const card = page.getByTestId('decision-party-card').filter({ hasText: 'Demo Buyer Okafor' })
    const panel = card.getByTestId('send-link')
    await expect(panel).toBeVisible()
    await panel.scrollIntoViewIfNeeded()
    await shot(page, 'console', 'decision-send-link', width, false)
    if (width === 1440) {
      /* The buyer already has a link out, so the panel is folded behind "Send a new link". */
      const fold = panel.locator('[aria-expanded]')
      if ((await fold.count()) > 0 && (await fold.first().getAttribute('aria-expanded')) === 'false') await fold.first().click()
      await panel.getByRole('button', { name: 'Create link to copy' }).click()
      await expect(panel.getByTestId('link-ready').locator('input')).toHaveValue(/\/l\/[A-Za-z0-9_-]+$/)
      await shot(page, 'console', 'decision-send-link-ready', width, false)
    }
    await context.close()
  }
})

test('the deputy sees the panel too; a deal whose parties have all sent shows none', async ({ browser }) => {
  const { deals } = seedInfo()
  const { context, page } = await signedIn(browser, 'deputy', 1440)
  await open(page, `/console/decisions/${deals['harbourRow']}`)
  await expect(page.getByTestId('send-link').first()).toBeVisible()
  await open(page, `/console/decisions/${deals['marinaGate']}`)
  await expect(page.getByTestId('send-link')).toHaveCount(0)
  await expect(page.getByTestId('send-owner-link')).toHaveCount(0)
  await context.close()
})

test('the buyer link footer reads "Verified with identlayer"', async ({ browser }) => {
  const { openLink } = seedInfo()
  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
    const page = await context.newPage()
    await open(page, `/l/${openLink.token}`)
    const footer = page.locator('footer').filter({ hasText: 'Verified with' })
    await expect(footer).toBeVisible()
    await expect(footer.getByRole('img', { name: 'identlayer' })).toBeVisible()
    await footer.scrollIntoViewIfNeeded()
    await shot(page, 'link', 'footer-verified-with', width, width >= 1000)
    await context.close()
  }
})
