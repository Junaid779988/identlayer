/**
 * Matches pass (10 December 2026, critic findings 2 to 4): on the dealer
 * officer's customer and supplier files, each possible match says which party
 * matched (the file's own party or an owner beneath it, both on one list entry
 * here), names the call in force or "Waiting for a call" (brief 6.2.4), and
 * opens the console's match review for that party and entry in one click, as
 * an open match blocks proceed. The officer rail has "Match review". The sales
 * desk gets neither the files nor the review. It runs on its own server, with
 * the fixture on top of the seed:
 *
 *   NEXT_DIST_DIR=.next-matches node_modules/.bin/next build
 *   E2E_PORT=3381 E2E_DATA_NAME=matches-e2e NEXT_DIST_DIR=.next-matches \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/dealer-match-fixtures.ts && node_modules/.bin/next start -p 3381' \
 *   node_modules/.bin/playwright test --project=dealer-matches
 *
 * With MATCH_SHOTS=1 it saves the customer file's screening section to
 * docs/screens/dpms/customer-matches at 390 and 1440, device scale factor 2,
 * each under 1.5 MB: the file as a key screen with the section in view, and
 * the section alone as `-detail` (e2e/key-screen.ts).
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Locator, type Page } from '@playwright/test'
import { signInAs, streamed } from './helpers'
import { keyScreenWithDetail } from './key-screen'

const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env['MATCH_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const

interface Fixtures {
  listEntryReference: string
  customer: { customerId: string; customerName: string; ownerId: string; ownerName: string }
  supplier: { supplierId: string; supplierName: string; ownerId: string; ownerName: string }
}

function fixtures(): Fixtures {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e', 'dealer-match-fixtures.json')
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Fixtures
}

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

const reviewPath = (partyId: string, reference: string): string => `/console/matches/${encodeURIComponent(partyId)}/${encodeURIComponent(reference)}`

/** Both parties on the one entry, each named, one anchor for the entry. */
async function expectBothRows(page: Page, list: Locator, reference: string, names: readonly string[]): Promise<void> {
  const rows = list.getByTestId('dealer-match').filter({ hasText: reference })
  await expect(rows).toHaveCount(2)
  for (const name of names) await expect(rows.filter({ hasText: `Matched: ${name}` })).toHaveCount(1)
  await expect(page.locator(`[id="match-${encodeURIComponent(reference)}"]`)).toHaveCount(1)
}

/** Opens the review from the row for `partyId`, in one click, and checks the review is that party's. */
async function openReview(page: Page, list: Locator, partyId: string, reference: string, partyName: string): Promise<void> {
  const row = list.locator(`[data-testid="dealer-match"][data-party="${partyId}"]`).filter({ hasText: reference })
  const link = row.getByRole('link')
  /* Dealer pass: the address carries the file it was opened from, for the review's back link. */
  const href = await link.getAttribute('href')
  expect(href?.startsWith(`${reviewPath(partyId, reference)}?from=%2Fdealer%2Fofficer%2F`)).toBe(true)
  await link.click()
  await page.waitForURL((url) => url.pathname === reviewPath(partyId, reference))
  await streamed(page)
  await expect(page.locator('#main-content h1')).toHaveText(`Match for ${partyName}`)
  await expect(page.getByTestId('list-entry')).toContainText(reference)
}

test('the dealer officer opens each match from the customer file and the supplier file', async ({ browser }) => {
  const { listEntryReference: reference, customer, supplier } = fixtures()
  for (const [index, width] of WIDTHS.entries()) {
    const { context, page } = await signedIn(browser, 'dealer-officer', width)

    /* The customer file: the company and its owner on the one entry. */
    await open(page, `/dealer/officer/customers/${customer.customerId}`)
    const customerList = page.getByTestId('customer-matches')
    await expectBothRows(page, customerList, reference, [customer.customerName, customer.ownerName])
    if (index === 0) {
      await expect(customerList.getByTestId('dealer-match').filter({ hasText: reference }).locator('[data-match-state="waiting"]')).toHaveCount(2)
      /* The officer records a call on the owner from the review the row opens; the row then names the call. */
      await openReview(page, customerList, customer.ownerId, reference, customer.ownerName)
      const form = page.getByTestId('match-decision-form')
      await form.getByRole('radio', { name: 'Not the same person' }).click()
      await form.getByLabel('Reason').fill('Demo reason: a different date of birth on the owner’s passport.')
      await page.getByRole('button', { name: 'Record call' }).click()
      await expect(page.getByText('Call recorded').first()).toBeVisible()
      await open(page, `/dealer/officer/customers/${customer.customerId}`)
    }
    const ownerRow = customerList.locator(`[data-testid="dealer-match"][data-party="${customer.ownerId}"]`)
    await expect(ownerRow.locator('[data-match-state="false_positive"]')).toContainText('Not the same person')
    await expect(ownerRow.getByRole('link')).toHaveText('See the call')
    const companyRow = customerList.locator(`[data-testid="dealer-match"][data-party="${customer.customerId}"]`).filter({ hasText: reference })
    await expect(companyRow.locator('[data-match-state="waiting"]')).toContainText('Waiting for a call')
    await expect(companyRow.getByRole('link')).toHaveText('Review match')
    if (SHOTS) await keyScreenWithDetail(page.locator('#screening'), 'dpms', 'customer-matches', width)
    await openReview(page, customerList, customer.customerId, reference, customer.customerName)

    /* The supplier file: the supplier and its owner on the same entry. */
    await open(page, `/dealer/officer/suppliers/${supplier.supplierId}`)
    const supplierList = page.getByTestId('supplier-matches')
    await expectBothRows(page, supplierList, reference, [supplier.supplierName, supplier.ownerName])
    await openReview(page, supplierList, supplier.ownerId, reference, supplier.ownerName)

    /* The rail's way in: "Match review" opens the console's match list. */
    if (width === 1440) {
      await open(page, '/dealer/officer')
      const rail = page.getByRole('link', { name: 'Match review' })
      await expect(rail).toHaveAttribute('href', '/console/matches')
      await rail.click()
      await page.waitForURL((url) => url.pathname === '/console/matches')
      await streamed(page)
      await expect(page.locator('#main-content h1')).toHaveText('Match review')
      await expect(page.locator('#main-content')).toContainText(supplier.ownerName)
    }
    /* Review of the matches pass, dealer pass: in the console the dealer officer has the dealer officer rail, so the way back to the dealer pages is its "Queue", and nothing leads to the brokerage workspace (at 390 the rail sits behind the menu button). e2e/dealer-parity.spec.ts checks every console page. */
    await open(page, '/console/matches')
    if (width < 600) await page.getByRole('button', { name: 'Open menu' }).click()
    await expect(page.locator('nav a[href="/app"]')).toHaveCount(0)
    const back = page.locator('nav').getByRole('link', { name: 'Queue', exact: true }).last()
    await expect(back).toHaveAttribute('href', '/dealer/officer')
    await back.click()
    await page.waitForURL((url) => url.pathname === '/dealer/officer')
    await context.close()
  }
})

test('the sales desk gets neither the files nor the match review', async ({ browser }) => {
  const { listEntryReference: reference, customer, supplier } = fixtures()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'dealer-sales', width)
    await expect(page.getByRole('link', { name: 'Match review' })).toHaveCount(0)
    for (const address of [
      `/dealer/officer/customers/${customer.customerId}`,
      `/dealer/officer/suppliers/${supplier.supplierId}`,
      reviewPath(customer.ownerId, reference),
      reviewPath(supplier.supplierId, reference),
      '/console/matches',
    ]) {
      const response = await page.goto(address)
      await streamed(page)
      const html = (await response?.text()) ?? ''
      await expect(page.getByTestId('dealer-match')).toHaveCount(0)
      await expect(page.getByTestId('match-decision-form')).toHaveCount(0)
      await expect(page.locator('body')).not.toContainText(reference)
      /* The address itself carries the reference into the document's route data; nothing else may. */
      if (!address.includes(encodeURIComponent(reference))) baseExpect(html, address).not.toContain(reference)
      baseExpect(html, address).not.toContain('Demo Shared Entry')
      baseExpect(html, address).not.toContain(customer.ownerName)
      baseExpect(html, address).not.toContain(supplier.ownerName)
    }
    await context.close()
  }
})
