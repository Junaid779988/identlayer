/**
 * Desk pass (11 December 2026), at 390 and 1440:
 *
 * 1. A desk officer named for a dealer client (Demo Gold and Gems, ae.dpms)
 *    records a match call for it, once the dealer's owner has uploaded the
 *    supervisor's approval naming them and the platform has accepted it
 *    (recordDeskOfficerApproval, open question 282). The call is the desk
 *    officer's own, on the review's history.
 * 2. The desk's "Waiting on client" view names a dealer client's customers
 *    and sales, and a provider client's clients and engagements, in the
 *    sector's own words (sectorNouns `waiting`): no buyer, seller or deal.
 *
 * It runs on its own server, with two fixtures on top of the seed:
 *
 *   NEXT_DIST_DIR=.next-desk-decides node_modules/.bin/next build
 *   E2E_PORT=3382 E2E_DATA_NAME=desk-decides-e2e NEXT_DIST_DIR=.next-desk-decides \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/dealer-match-fixtures.ts && node_modules/.bin/jiti scripts/desk-decides-fixtures.ts && node_modules/.bin/next start -p 3382' \
 *   node_modules/.bin/playwright test --project=desk-decides
 *
 * With DESK_DECIDES_SHOTS=1 it saves the recorded call and the dealer's
 * waiting view to docs/screens/desk/desk-decides-* at 390 and 1440, device
 * scale factor 2, each under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test'
import { signInAs, streamed } from './helpers'
import { SCREENS } from './key-screen'

const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env['DESK_DECIDES_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const
const MAX_BYTES = 1_500_000
const BROKERAGE_NOUNS = /\b(deals?|brokers?|brokerage|buyers?|sellers?|property|properties)\b/i

interface Fixtures {
  dealer: { orgName: string; customerId: string; customerName: string; listEntryReference: string; submissionId: string }
  csp: { orgName: string }
}

const dataDir = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e')
const fixtures = (): Fixtures => JSON.parse(fs.readFileSync(path.join(dataDir, 'desk-decides-fixtures.json'), 'utf8')) as Fixtures

async function signedIn(browser: Browser, width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, 'managed-officer')
  return { context, page }
}

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

async function openClient(page: Page, name: string): Promise<void> {
  await open(page, '/desk')
  await page.locator(`[data-testid="clients"] li[data-client="${name}"]`).getByTestId('open-console').getByRole('button').click()
  await page.waitForURL((url) => url.pathname === '/desk/console')
  await streamed(page)
}

test('a named desk officer records a match call for a dealer client once its owner has recorded the approval naming them', async ({ browser }) => {
  test.setTimeout(120_000)
  const f = fixtures()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)
    await openClient(page, f.dealer.orgName)
    /* The approval names the desk officer and is accepted: no "decisions are closed" note on the client console. */
    await expect(page.getByTestId('console-approval')).toHaveCount(0)
    await open(page, `/desk/console/matches/${encodeURIComponent(f.dealer.customerId)}/${encodeURIComponent(f.dealer.listEntryReference)}`)
    const form = page.getByTestId('match-decision-form')
    await expect(form).toBeVisible()
    const reason = `Demo: the passport shows another date of birth, called through the desk at ${width}.`
    await form.getByRole('radio', { name: 'Not the same person' }).click()
    await form.getByLabel('Reason').fill(reason)
    await page.getByRole('button', { name: 'Record call' }).click()
    await expect(page.getByText('Call recorded').first()).toBeVisible()
    await open(page, page.url())
    const latest = page.getByTestId('match-history-row').first()
    await expect(latest).toContainText(reason)
    await expect(latest).toContainText('Fatima Demo')
    baseExpect(await page.locator('#main-content').innerText()).not.toMatch(BROKERAGE_NOUNS)
    if (SHOTS) await shot(page, 'desk-decides-dealer-match-call', width)
    await context.close()
  }
})

test("the waiting on client view names a dealer's customers and a provider's clients in their own words", async ({ browser }) => {
  test.setTimeout(120_000)
  const f = fixtures()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)
    for (const [client, word] of [
      [f.dealer.orgName, 'Customer'],
      [f.csp.orgName, 'Client'],
    ] as const) {
      await openClient(page, client)
      await open(page, '/desk/console?view=waiting_on_client#queue')
      await expect(page.getByTestId('home-view')).toHaveAttribute('data-view', 'waiting_on_client')
      const list = page.getByTestId('waiting-on-client').or(page.getByTestId('waiting-table'))
      await expect(list).toBeVisible()
      await expect(list).toContainText(`${word} Demo`)
      const section = page.locator('#queue')
      const text = await section.innerText()
      baseExpect(text, `${client} at ${width}`).not.toMatch(BROKERAGE_NOUNS)
      baseExpect(text).toContain(word === 'Customer' ? 'Customers on open sales' : 'Clients on open engagements')
      if (SHOTS && word === 'Customer') await shot(page, 'desk-decides-dealer-waiting', width)
    }
    await context.close()
  }
})

async function shot(page: Page, name: string, width: number): Promise<void> {
  await page.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    window.scrollTo({ top: 0, behavior: 'instant' })
  })
  await page.waitForTimeout(300)
  const file = path.join(SCREENS, 'desk', `${name}-${width}.png`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await page.screenshot({ path: file, fullPage: true })
  if (fs.statSync(file).size >= MAX_BYTES) await page.screenshot({ path: file })
  baseExpect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}
