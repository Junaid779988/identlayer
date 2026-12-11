/**
 * Country pass (11 December 2026): a buyer who lives in a country MoET
 * circular MoET/AML/002/2026 lists is rated with the country reason, shown on
 * the risk meter at 390 and 1440 on the console party page and the deal page,
 * and the reason links to the buyer's answers. Country limits pass: beside
 * the reason, and on the business risk page, the list's date and what it
 * leaves out; a rating stored before the list was read is in the queue and
 * says it needs a new assessment. Ratings pass: the same on a gold supplier's
 * list row and file, "Needs a new look" on the business risk page for a
 * sign-off with no recorded list, and the desk's managed officer (named for
 * the provider by the fixtures) following a provider client's queue item to
 * the desk's shared party page and assessing again. Stale pass: the desk's
 * cross-client queue (/desk/queue) lists the dealer's and the provider's
 * stale ratings, and the desk, named for the dealer too, follows the dealer
 * customer's item to the shared party page and assesses again (screens in
 * docs/screens/desk: queue-cross-reassess, dealer-queue-reassess,
 * dealer-party-reassess). It runs on its own server:
 *
 *   NEXT_DIST_DIR=.next-country node_modules/.bin/next build
 *   E2E_PORT=3381 E2E_DATA_NAME=country-e2e NEXT_DIST_DIR=.next-country \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/country-risk-fixtures.ts && node_modules/.bin/next start -p 3381' \
 *   node_modules/.bin/playwright test --project=country-risk
 *
 * With COUNTRY_SHOTS=1 it saves the screens to docs/screens/console at 390 and
 * 1440, device scale factor 2, each under 1.5 MB (e2e/key-screen.ts).
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser } from '@playwright/test'
import { signInAs, streamed } from './helpers'
import { keyScreenWithDetail } from './key-screen'

const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env['COUNTRY_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const
/* The pack's own words for re.high_risk_jurisdiction (core ae-real-estate.ts, RE-058). */
const REASON = 'lives in, is a national of, or is registered in a country on the high-risk country list supplied'

interface Fixtures {
  dealId: string
  partyId: string
  staleId: string
  dealerStaleId: string
  providerStaleEngagementId: string
  providerStaleClientId: string
  providerOrgName: string
  supplierStaleId: string
  dealerOrgName: string
}

function fixtures(): Fixtures {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e', 'country-risk-fixtures.json')
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Fixtures
}

/* Country limits pass: console.json `countryList`, beside a country reason. */
async function limitsShown(scope: import('@playwright/test').Locator) {
  const limits = scope.getByTestId('country-list-limits')
  await expect(limits).toHaveCount(1)
  await expect(limits).toContainText('MoET/AML/002/2026')
  await expect(limits).toContainText('19 June 2026')
  await expect(limits.locator('[data-limit="greyList"]')).toContainText('grey list')
  await expect(limits.locator('[data-limit="reports"]')).toContainText('open question 12')
  await expect(limits.locator('[data-source="CR-049"]')).toHaveCount(1)
  return limits
}

async function signedIn(browser: Browser, width: number, persona: 'officer' | 'dealer-officer' | 'csp-officer' | 'managed-officer' = 'officer') {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, persona)
  return { context, page }
}

test.describe.configure({ mode: 'serial' })

test('the party page: rated high, the country reason on the meter, linked to the buyer\'s answers', async ({ browser }) => {
  const { partyId } = fixtures()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)
    await page.goto(`/console/parties/${partyId}`)
    await streamed(page)
    const card = page.getByTestId('risk-card')
    await expect(card.locator('[role="img"][aria-label^="Rating: "]')).toHaveAttribute('aria-label', /high/i)
    const reason = card.locator('li[data-evidence]').filter({ hasText: REASON })
    await expect(reason).toHaveCount(1)
    await expect(reason).toHaveAttribute('data-evidence', 'answer')
    await expect(reason.locator('a')).toHaveAttribute('href', '#identity')
    const limits = await limitsShown(card)
    await expect(card.getByTestId('risk-reassess')).toHaveCount(0)
    if (SHOTS) await keyScreenWithDetail(card, 'console', 'party-country-risk', width)
    if (SHOTS) await keyScreenWithDetail(limits, 'console', 'party-country-limits', width)
    await reason.locator('a').click()
    await expect(page).toHaveURL(/#identity$/)
    await context.close()
  }
})

test('the deal page: the buyer\'s card carries the same reason, linked to the party page', async ({ browser }) => {
  const { dealId, partyId } = fixtures()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)
    await page.goto(`/console/decisions/${dealId}`)
    await streamed(page)
    const risk = page.getByTestId('decision-party-risk').first()
    const reason = risk.locator('li[data-evidence]').filter({ hasText: REASON })
    await expect(reason).toHaveCount(1)
    await expect(reason.locator('a')).toHaveAttribute('href', `/console/parties/${partyId}#identity`)
    await limitsShown(risk)
    if (SHOTS) await keyScreenWithDetail(page.getByTestId('decision-party-card').first(), 'console', 'decision-country-risk', width)
    await context.close()
  }
})

test('a rating stored before the country list was read: in the queue and on its meter, kept until the officer assesses again', async ({ browser }) => {
  const { staleId } = fixtures()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)
    await page.goto('/console/queue?kind=reassessment_needed')
    await streamed(page)
    const queue = page.getByTestId('queue')
    const item = queue.locator('[data-kind="reassessment_needed"]').filter({ hasText: 'Demo Buyer Earlier Rating' })
    await expect(item).toHaveCount(1)
    await expect(item).toContainText('rating low needs a new assessment')
    await expect(item).toContainText('Stored before the country list was read')
    await expect(item.getByRole('link')).toHaveAttribute('href', `/console/parties/${staleId}#risk`)
    if (SHOTS) await keyScreenWithDetail(item, 'console', 'queue-reassess', width)

    await page.goto(`/console/parties/${staleId}`)
    await streamed(page)
    const card = page.getByTestId('risk-card')
    await expect(card.locator('[role="img"][aria-label^="Rating: "]')).toHaveAttribute('aria-label', /low/i)
    const notice = card.getByTestId('risk-reassess')
    await expect(notice).toHaveAttribute('data-reason', 'assessed_without_country_list')
    await expect(notice).toContainText('Needs a new assessment')
    /* No country reason on this rating, so no limits note. */
    await expect(card.getByTestId('country-list-limits')).toHaveCount(0)
    if (SHOTS) await keyScreenWithDetail(card, 'console', 'party-reassess', width)
    await context.close()
  }
})

test('the business risk page: the country count suggestion with the list\'s date and limits', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)
    await page.goto('/console/risk')
    await streamed(page)
    const builder = page.locator('#builder')
    const limits = await limitsShown(builder)
    if (SHOTS) await keyScreenWithDetail(limits, 'console', 'risk-country-limits', width)
    await context.close()
  }
})

/* Country limits review: the dealer's and the provider's own queues carry the stale rating too. */
test('the dealer and provider queues: a rating stored before the list was read needs a new assessment', async ({ browser }) => {
  const { dealerStaleId, providerStaleEngagementId } = fixtures()
  for (const width of WIDTHS) {
    const dealer = await signedIn(browser, width, 'dealer-officer')
    await dealer.page.goto('/dealer/officer')
    await streamed(dealer.page)
    const customer = dealer.page.getByTestId('dealer-customers').locator('li').filter({ has: dealer.page.locator(`a[href$="${dealerStaleId}"]`) })
    await expect(customer).toHaveCount(1)
    await expect(customer.getByTestId('reassess-tag')).toHaveText('Needs a new assessment')
    await expect(dealer.page.getByTestId('reassess-tag')).toHaveCount(1)
    if (SHOTS) await keyScreenWithDetail(customer, 'dpms', 'queue-reassess', width)
    await dealer.context.close()

    const provider = await signedIn(browser, width, 'csp-officer')
    await provider.page.goto('/provider/officer')
    await streamed(provider.page)
    const row = provider.page.getByTestId('officer-engagement-list').locator('li').filter({ has: provider.page.locator(`a[href$="${providerStaleEngagementId}"]`) })
    await expect(row).toHaveCount(1)
    await expect(row.getByTestId('reassess-tag')).toHaveText('Needs a new assessment')
    await expect(provider.page.getByTestId('reassess-tag')).toHaveCount(1)
    if (SHOTS) await keyScreenWithDetail(row, 'csp-auditors', 'engagements-reassess', width)
    await provider.context.close()
  }
})

/* Ratings pass: a gold supplier's rating stored before the list was read, on the supplier list and the supplier file. */
test('the supplier list and file: a rating stored before the list was read needs a new assessment', async ({ browser }) => {
  const { supplierStaleId } = fixtures()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width, 'dealer-officer')
    await page.goto('/dealer/officer/suppliers')
    await streamed(page)
    const row = page.getByTestId('supplier-list').locator('li').filter({ has: page.locator(`a[href$="${supplierStaleId}"]`) })
    await expect(row).toHaveCount(1)
    await expect(row.getByTestId('reassess-tag')).toHaveText('Needs a new assessment')
    await expect(page.getByTestId('supplier-list').getByTestId('reassess-tag')).toHaveCount(1)
    if (SHOTS) await keyScreenWithDetail(row, 'dpms', 'suppliers-reassess', width)

    await page.goto(`/dealer/officer/suppliers/${supplierStaleId}`)
    await streamed(page)
    const notice = page.locator('#risk').getByTestId('risk-reassess')
    await expect(notice).toHaveAttribute('data-reason', 'assessed_without_country_list')
    await expect(notice).toContainText('Needs a new assessment')
    if (SHOTS) await keyScreenWithDetail(page.locator('#risk'), 'dpms', 'supplier-reassess', width)
    await context.close()
  }
})

/* Ratings pass: a business risk sign-off stored before the sign-off recorded the list. */
test('the business risk page: a sign-off with no recorded list needs a new look, and says it stays in force', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)
    await page.goto('/console/risk')
    await streamed(page)
    const notice = page.getByTestId('bra-reassess')
    await expect(notice).toHaveAttribute('data-reason', 'assessed_without_country_list')
    await expect(notice).toContainText('Needs a new look')
    await expect(notice).toContainText('It stays in force')
    await expect(notice).toContainText('open question 355')
    if (SHOTS) await keyScreenWithDetail(notice, 'console', 'risk-reassess', width)
    await context.close()
  }
})

/*
 * Stale pass: the desk's cross-client queue lists a stale rating at each
 * client it is named for (no party name: those are one step on), and the desk,
 * working for the dealer client, follows the dealer customer's item to the
 * shared party page and assesses again. The supplier's stale rating at the
 * dealer and the provider client's stay (the next test assesses the provider's).
 */
test('the desk queue and a dealer client: a customer\'s stale rating, from /desk/queue to the shared party page and a new assessment', async ({ browser }) => {
  const { dealerStaleId, supplierStaleId, dealerOrgName, providerOrgName } = fixtures()
  const reassessAt = (page: import('@playwright/test').Page, client: string) => page.locator(`[data-testid="desk-queue"] li[data-client="${client}"][data-kind="reassessment_needed"]`)
  for (const [index, width] of WIDTHS.entries()) {
    const last = index === WIDTHS.length - 1
    const { context, page } = await signedIn(browser, width, 'managed-officer')
    await page.goto('/desk/queue')
    await streamed(page)
    /* The dealer's customer and supplier, and the provider's client: one item each, named by client and kind, never by party. */
    await expect(reassessAt(page, dealerOrgName)).toHaveCount(2)
    await expect(reassessAt(page, providerOrgName)).toHaveCount(1)
    const item = reassessAt(page, dealerOrgName).first()
    await expect(item).toContainText('Rating to assess again')
    await expect(item).toContainText(dealerOrgName)
    await expect(page.getByTestId('desk-queue')).not.toContainText('Demo Customer Earlier Rating')
    /* Stale review: a sale and an engagement are named in their client's words, never as a unit (the invoice reference and the service id were shown as "unit"). */
    for (const client of [dealerOrgName, providerOrgName]) await expect(page.locator(`[data-testid="desk-queue"] li[data-client="${client}"]`).filter({ hasText: /\bunit\b/ })).toHaveCount(0)
    await expect(reassessAt(page, dealerOrgName).last()).toContainText('No sale linked')
    if (SHOTS) await keyScreenWithDetail(item, 'desk', 'queue-cross-reassess', width)
    /* The oldest first: the customer's rating was stored before the supplier's. */
    await item.getByTestId('open-item').getByRole('button').click()
    await page.waitForURL((url) => url.pathname === `/desk/console/parties/${dealerStaleId}`)
    await streamed(page)
    const card = page.getByTestId('risk-card')
    await expect(card.locator('[role="img"][aria-label^="Rating: "]')).toHaveAttribute('aria-label', /low/i)
    const notice = card.getByTestId('risk-reassess')
    await expect(notice).toHaveAttribute('data-reason', 'assessed_without_country_list')
    await expect(notice).toContainText('Needs a new assessment')
    if (SHOTS) await keyScreenWithDetail(card, 'desk', 'dealer-party-reassess', width)

    /* The dealer client's own console, in the session now: its queue names the customer and links to the same page. */
    await page.goto('/desk/console')
    await streamed(page)
    const consoleItem = page.getByTestId('console-queue').locator('[data-kind="reassessment_needed"]').filter({ hasText: 'Demo Customer Earlier Rating' })
    await expect(consoleItem).toHaveCount(1)
    await expect(consoleItem).toContainText('rating low needs a new assessment')
    await expect(consoleItem.getByRole('link')).toHaveAttribute('href', `/desk/console/parties/${dealerStaleId}#risk`)
    await expect(page.getByTestId('console-queue').locator('[data-kind="reassessment_needed"]').filter({ hasText: 'Demo Refinery Earlier Rating' })).toHaveCount(1)
    if (SHOTS) await keyScreenWithDetail(consoleItem, 'desk', 'dealer-queue-reassess', width)

    if (last) {
      /* The desk officer assesses the dealer customer again: a new rating, the notice and both queue items go; the supplier's stays. */
      await consoleItem.getByRole('link').click()
      await page.waitForURL((url) => url.pathname === `/desk/console/parties/${dealerStaleId}`)
      await streamed(page)
      await page.getByTestId('assess-risk').locator('summary').click()
      const form = page.getByTestId('assess-risk-form')
      await form.getByRole('radio', { name: 'Met in person', exact: true }).click()
      await page.getByRole('button', { name: 'Record assessment' }).click()
      await expect(page.getByText('Risk assessment recorded').first()).toBeVisible()
      await page.reload()
      await streamed(page)
      await expect(page.getByTestId('risk-card').getByTestId('risk-reassess')).toHaveCount(0)
      await page.goto('/desk/console')
      await streamed(page)
      await expect(page.getByTestId('console-queue').locator('[data-kind="reassessment_needed"]').filter({ hasText: 'Demo Customer Earlier Rating' })).toHaveCount(0)
      await page.goto('/desk/queue')
      await streamed(page)
      await expect(reassessAt(page, dealerOrgName)).toHaveCount(1)
      await expect(reassessAt(page, providerOrgName)).toHaveCount(1)
      /* What is left at the dealer is the supplier's. */
      await reassessAt(page, dealerOrgName).getByTestId('open-item').getByRole('button').click()
      await page.waitForURL((url) => url.pathname === `/desk/console/parties/${supplierStaleId}`)
    }
    await context.close()
  }
})

/*
 * Ratings pass: the desk's managed officer, named for the provider, sees the
 * provider client's stale rating in the client console's queue; the item
 * opens the desk's shared party page (not /console), whose meter says it needs
 * a new assessment; and a new assessment there clears both. Last: it changes
 * the fixture.
 */
test('the desk: a provider client\'s stale rating, from the queue item to the shared party page and a new assessment', async ({ browser }) => {
  const { providerStaleClientId, providerOrgName } = fixtures()
  for (const [index, width] of WIDTHS.entries()) {
    const { context, page } = await signedIn(browser, width, 'managed-officer')
    await page.goto('/desk')
    await streamed(page)
    await page.locator(`[data-testid="clients"] li[data-client="${providerOrgName}"]`).getByTestId('open-console').getByRole('button').click()
    await page.waitForURL((url) => url.pathname === '/desk/console')
    await streamed(page)
    const item = page.getByTestId('console-queue').locator('[data-kind="reassessment_needed"]').filter({ hasText: 'Demo Client Earlier Rating' })
    const last = index === WIDTHS.length - 1
    await expect(item).toHaveCount(1)
    await expect(item).toContainText('rating low needs a new assessment')
    const link = item.getByRole('link')
    await expect(link).toHaveAttribute('href', `/desk/console/parties/${providerStaleClientId}#risk`)
    if (SHOTS) await keyScreenWithDetail(item, 'desk', 'queue-reassess', width)
    await link.click()
    await page.waitForURL((url) => url.pathname === `/desk/console/parties/${providerStaleClientId}`)
    await streamed(page)
    const card = page.getByTestId('risk-card')
    await expect(card.locator('[role="img"][aria-label^="Rating: "]')).toHaveAttribute('aria-label', /low/i)
    const notice = card.getByTestId('risk-reassess')
    await expect(notice).toHaveAttribute('data-reason', 'assessed_without_country_list')
    await expect(notice).toContainText('Needs a new assessment')
    if (SHOTS) await keyScreenWithDetail(card, 'desk', 'party-reassess', width)
    if (last) {
      /* The desk officer assesses again: a new rating, the notice and the queue item go. */
      await page.getByTestId('assess-risk').locator('summary').click()
      const form = page.getByTestId('assess-risk-form')
      await form.getByRole('radio', { name: 'Met in person', exact: true }).click()
      await page.getByRole('button', { name: 'Record assessment' }).click()
      await expect(page.getByText('Risk assessment recorded').first()).toBeVisible()
      await page.reload()
      await streamed(page)
      await expect(page.getByTestId('risk-card').getByTestId('risk-reassess')).toHaveCount(0)
      await page.goto('/desk/console')
      await streamed(page)
      await expect(page.getByTestId('console-queue').locator('[data-kind="reassessment_needed"]').filter({ hasText: 'Demo Client Earlier Rating' })).toHaveCount(0)
    }
    await context.close()
  }
})
