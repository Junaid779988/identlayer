/**
 * Officer pass (brief 7.1, 7.2, 7.3): the officer's deal page with the
 * Payments card (one row per payment, the engine's REAR marker on the cash
 * payment), the agent in the subtitle and the link panel on the console's own
 * deal page; the console home's greeting by the Dubai clock and "Reports
 * ready"; the buyer link's footer "Runs on identlayer" (it read "Verified with
 * identlayer", brief 7.3, until the film pass: no identity check runs today, so
 * it claimed what is not true; question 366). It runs on its
 * own server:
 *
 *   NEXT_DIST_DIR=.next-officer node_modules/.bin/next build
 *   E2E_PORT=3381 E2E_DATA_NAME=officer-e2e NEXT_DIST_DIR=.next-officer \
 *   E2E_SERVER_COMMAND='IDENTLAYER_SEED_OWNER_LINK_DEMO=1 node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3381' \
 *   node_modules/.bin/playwright test --project=officer-deal
 *
 * IDENTLAYER_SEED_OWNER_LINK_DEMO=1 adds the deal whose company buyer has an
 * owner who has not sent their steps (src/server/seed.ts, ownerLinkDemo), at
 * Demo Realty for the console and at Demo Estates for the desk's client
 * console (surfaces pass); the owner link tests are skipped, and say so, on a
 * seed without it.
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
const MAX_BYTES = 1_500_000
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
    /* The buyer already has a link out, so the panel is folded behind "Send a new link". At both widths (robustness pass: the 390 shot was missing). */
    const fold = panel.locator('[aria-expanded]')
    if ((await fold.count()) > 0 && (await fold.first().getAttribute('aria-expanded')) === 'false') await fold.first().click()
    await panel.getByRole('button', { name: 'Create link to copy' }).click()
    await expect(panel.getByTestId('link-ready').locator('input')).toHaveValue(/\/l\/[A-Za-z0-9_-]+$/)
    await panel.getByTestId('link-ready').evaluate((element) => element.scrollIntoView({ block: 'center' }))
    await shot(page, 'console', 'decision-send-link-ready', width, false)
    await context.close()
  }
})

test('the console deal page sends a link to an owner who has not sent their steps', async ({ browser }) => {
  const { ownerLink } = seedInfo() as ReturnType<typeof seedInfo> & { ownerLink?: { dealId: string; companyPartyId: string; ownerPartyId: string } }
  test.skip(ownerLink === undefined, 'The seed has no owner link demo: reset it with IDENTLAYER_SEED_OWNER_LINK_DEMO=1')
  if (ownerLink === undefined) return
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await open(page, `/console/decisions/${ownerLink.dealId}`)
    await expect(page.locator('#main-content h1')).toHaveText('Demo Lagoon Walk, unit 305')
    const card = page.getByTestId('decision-party-card').filter({ hasText: 'Demo Lagoon Holdings Ltd' })
    const owner = card.getByTestId('owner-links').locator(`[data-owner="${ownerLink.ownerPartyId}"]`)
    await expect(owner).toContainText('Omar Demo Lagoon')
    /* Review of the robustness pass: a deal with no payment says so once, not in the card and again in its summary line. */
    await expect(page.getByTestId('decision-payments').getByText('No payments recorded.', { exact: true })).toHaveCount(1)
    const panel = owner.getByTestId('send-owner-link')
    await expect(panel).toBeVisible()
    /* Only invited, so the panel is open: no "Send a new link" fold to open first. */
    await panel.getByRole('button', { name: 'Create link to copy' }).click()
    const link = panel.getByTestId('link-ready').locator('input')
    await expect(link).toHaveValue(/\/l\/[A-Za-z0-9_-]+$/)
    await panel.getByTestId('link-ready').evaluate((element) => element.scrollIntoView({ block: 'center' }))
    await shot(page, 'console', 'decision-send-owner-link-ready', width, false)

    /* The link opens the owner's own steps, under their own name. */
    const address = await link.inputValue()
    const holder = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } })
    const visit = await holder.newPage()
    await open(visit, new URL(address).pathname)
    await expect(visit.locator('body')).toContainText('Omar Demo Lagoon')
    await holder.close()
    await context.close()
  }
})

test("the desk's client console sends a link to an owner who has not sent their steps", async ({ browser }) => {
  const { ownerLink } = seedInfo() as ReturnType<typeof seedInfo> & { ownerLink?: { desk?: { dealId: string; companyPartyId: string; ownerPartyId: string } } }
  const desk = ownerLink?.desk
  test.skip(desk === undefined, 'The seed has no owner link demo at Demo Estates: reset it with IDENTLAYER_SEED_OWNER_LINK_DEMO=1')
  if (desk === undefined) return
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'managed-officer', width)
    /* The managed officer is Demo Estates' named officer: open its console from the desk, then the deal. */
    await open(page, '/desk')
    await page.locator('[data-testid="clients"] li[data-client="Demo Estates"]').getByTestId('open-console').getByRole('button').click()
    await page.waitForURL('**/desk/console')
    await open(page, `/desk/console/decisions/${desk.dealId}`)
    await expect(page.getByTestId('client-banner')).toContainText('Demo Estates')
    await expect(page.locator('#main-content h1')).toHaveText('Demo Lagoon Walk, unit 306')
    const card = page.getByTestId('decision-party-card').filter({ hasText: 'Demo Lagoon Estates Ltd' })
    const owner = card.getByTestId('owner-links').locator(`[data-owner="${desk.ownerPartyId}"]`)
    await expect(owner).toContainText('Huda Demo Lagoon')
    const panel = owner.getByTestId('send-owner-link')
    await expect(panel).toBeVisible()
    /* Links stay inside the desk: nothing on the page points at /console. */
    expect(await page.locator('#main-content a[href^="/console"]').count()).toBe(0)
    await panel.getByRole('button', { name: 'Create link to copy' }).click()
    const link = panel.getByTestId('link-ready').locator('input')
    await expect(link).toHaveValue(/\/l\/[A-Za-z0-9_-]+$/)
    await panel.getByTestId('link-ready').evaluate((element) => element.scrollIntoView({ block: 'center' }))
    await shot(page, 'desk', 'decision-send-owner-link-ready', width, false)

    /* The link opens the owner's own steps, under their own name. */
    const address = await link.inputValue()
    const holder = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } })
    const visit = await holder.newPage()
    await open(visit, new URL(address).pathname)
    await expect(visit.locator('body')).toContainText('Huda Demo Lagoon')
    await holder.close()
    await context.close()
  }
})

test("Demo Realty's officer never reaches the desk client's owner link deal", async ({ browser }) => {
  const { ownerLink } = seedInfo() as ReturnType<typeof seedInfo> & { ownerLink?: { desk?: { dealId: string } } }
  const desk = ownerLink?.desk
  test.skip(desk === undefined, 'The seed has no owner link demo at Demo Estates: reset it with IDENTLAYER_SEED_OWNER_LINK_DEMO=1')
  if (desk === undefined) return
  const { context, page } = await signedIn(browser, 'officer', 1440)
  const response = await page.goto(`/console/decisions/${desk.dealId}`)
  await streamed(page)
  expect(response?.status()).toBe(404)
  await expect(page.getByTestId('send-owner-link')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText('Huda Demo Lagoon')
  await context.close()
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

test('the buyer link footer reads "Runs on identlayer", with no claim that anything is verified', async ({ browser }) => {
  const { openLink } = seedInfo()
  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
    const page = await context.newPage()
    await open(page, `/l/${openLink.token}`)
    const footer = page.locator('footer').filter({ hasText: 'Runs on' })
    await expect(footer).toBeVisible()
    await expect(page.locator('footer').filter({ hasText: /verified/i })).toHaveCount(0)
    await expect(footer.getByRole('img', { name: 'identlayer' })).toBeVisible()
    await footer.scrollIntoViewIfNeeded()
    await shot(page, 'link', 'footer-runs-on', width, width >= 1000)
    await context.close()
  }
})
