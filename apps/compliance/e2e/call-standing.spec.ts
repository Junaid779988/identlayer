/**
 * Calls pass (11 December 2026): a match call made before its list entry
 * changed reads "Needs a new call", with the earlier call kept visible, the
 * same way on every surface that shows a call, at 390 and 1440:
 *
 * 1. The console (Demo Realty's officer): the match list puts the match back
 *    among the waiting with the earlier call named, the party page's
 *    screening row says so, and the match review says so above the records
 *    and keeps the earlier call in its history.
 * 2. The dealer officer's customer and supplier files: each changed match row
 *    reads "Needs a new call" with the earlier call beside it, read the
 *    console's way (callStandingOf and callStandingView), and a row with no
 *    call still waits. The sales desk opens neither file.
 *
 * It runs on its own server, with two fixtures on top of the seed:
 *
 *   NEXT_DIST_DIR=.next-calls node_modules/.bin/next build
 *   E2E_PORT=3381 E2E_DATA_NAME=calls-e2e NEXT_DIST_DIR=.next-calls \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/dealer-match-fixtures.ts && node_modules/.bin/jiti scripts/call-standing-fixtures.ts && node_modules/.bin/next start -p 3381' \
 *   node_modules/.bin/playwright test --project=call-standing
 *
 * With CALL_STANDING_SHOTS=1 it saves the match list, the party page's
 * screening section and the review to docs/screens/console/call-standing-*,
 * and the customer and supplier files' screening sections to
 * docs/screens/dpms/call-standing-*, at 390 and 1440, device scale factor 2,
 * each under 1,500,000 bytes.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test'
import { signInAs, streamed, type PersonaId } from './helpers'
import { keyScreenWithDetail, SCREENS } from './key-screen'

const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env['CALL_STANDING_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const
const MAX_BYTES = 1_500_000

interface Fixtures {
  realty: { partyId: string; partyName: string; listEntryReference: string; earlierCall: string }
  dealer: { listEntryReference: string; customerId: string; customerName: string; supplierId: string; supplierName: string }
}

const dataDir = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e')
const fixtures = (): Fixtures => JSON.parse(fs.readFileSync(path.join(dataDir, 'call-standing-fixtures.json'), 'utf8')) as Fixtures
const CALL_WORDS: Record<string, string> = { false_positive: 'Not the same person', partial: 'Partial match, more information needed', confirmed: 'Confirmed match' }

async function signedIn(browser: Browser, persona: PersonaId, width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, persona)
  return { context, page }
}

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

async function shot(page: Page, surface: string, name: string, width: number): Promise<void> {
  await page.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    window.scrollTo({ top: 0, behavior: 'instant' })
  })
  await page.waitForTimeout(300)
  const file = path.join(SCREENS, surface, `${name}-${width}.png`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await page.screenshot({ path: file, fullPage: true })
  if (fs.statSync(file).size >= MAX_BYTES) await page.screenshot({ path: file })
  baseExpect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

test('the console: the match list, the party page and the review say "Needs a new call" and keep the earlier call', async ({ browser }) => {
  const f = fixtures().realty
  const earlier = `Earlier call: ${CALL_WORDS[f.earlierCall] ?? ''}`
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'officer', width)

    await open(page, '/console/matches')
    const waitingCard = page.getByTestId('matches-waiting').getByTestId('needs-new-call')
    const waitingTable = page.getByTestId('matches-waiting-table')
    if ((await waitingCard.count()) > 0) {
      await expect(waitingCard.first()).toHaveAttribute('data-earlier-call', f.earlierCall)
      await expect(waitingCard.first()).toContainText('Needs a new call')
      /* Leftovers pass: a status (icon plus label), as the table and the party page draw it, not a caption sentence. */
      await expect(waitingCard.first().locator('svg')).not.toHaveCount(0)
      await expect(waitingCard.first()).toContainText(earlier)
    } else {
      await expect(waitingTable).toContainText('Needs a new call')
      await expect(waitingTable).toContainText(earlier)
    }
    /* Not among the calls on record any more: it waits again. */
    await expect(page.locator('#main-content')).toContainText(f.partyName)
    if (SHOTS) await shot(page, 'console', 'call-standing-matches', width)

    await open(page, `/console/parties/${encodeURIComponent(f.partyId)}`)
    const row = page.getByTestId('party-matches').getByTestId('call-needs-new')
    await expect(row).toHaveCount(1)
    await expect(row).toHaveAttribute('data-earlier-call', f.earlierCall)
    await expect(row).toContainText('Needs a new call')
    await expect(row).toContainText(earlier)
    if (SHOTS) await keyScreenWithDetail(page.getByTestId('party-matches'), 'console', 'call-standing-party', width)

    await open(page, `/console/matches/${encodeURIComponent(f.partyId)}/${encodeURIComponent(f.listEntryReference)}`)
    await expect(page.getByTestId('call-standing')).toHaveAttribute('data-state', 'needs_new_call')
    await expect(page.getByTestId('review-earlier-call')).toHaveText(earlier)
    const history = page.getByTestId('match-history-row')
    await expect(history).toHaveCount(1)
    await expect(history.first()).toHaveAttribute('data-entry-changed', 'true')
    await expect(history.first()).toContainText(CALL_WORDS[f.earlierCall] ?? '')
    if (SHOTS) await shot(page, 'console', 'call-standing-review', width)
    await context.close()
  }
})

test('the dealer files: a changed match reads "Needs a new call" with the earlier call, as the console reads it; the sales desk sees neither', async ({ browser }) => {
  const f = fixtures().dealer
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'dealer-officer', width)
    for (const file of [
      { address: `/dealer/officer/customers/${encodeURIComponent(f.customerId)}`, partyId: f.customerId, call: 'false_positive', name: 'call-standing-customer' },
      { address: `/dealer/officer/suppliers/${encodeURIComponent(f.supplierId)}`, partyId: f.supplierId, call: 'partial', name: 'call-standing-supplier' },
    ]) {
      await open(page, file.address)
      const changed = page.locator(`[data-testid="dealer-match"][data-party="${file.partyId}"]`)
      await expect(changed).toHaveAttribute('data-standing', 'needs_new_call')
      await expect(changed.getByTestId('call-needs-new')).toHaveAttribute('data-earlier-call', file.call)
      await expect(changed).toContainText('Needs a new call')
      await expect(changed).toContainText(`Earlier call: ${CALL_WORDS[file.call] ?? ''}`)
      /* The owner beneath, with no call, still waits for one. */
      const other = page.locator(`[data-testid="dealer-match"]:not([data-party="${file.partyId}"])`)
      await expect(other).toHaveCount(1)
      await expect(other).toHaveAttribute('data-standing', 'none')
      await expect(other).toContainText('Waiting for a call')
      if (SHOTS) await keyScreenWithDetail(changed.locator('xpath=ancestor::ul[1]'), 'dpms', file.name, width)
    }
    await context.close()

    const sales = await signedIn(browser, 'dealer-sales', width)
    for (const address of [`/dealer/officer/customers/${encodeURIComponent(f.customerId)}`, `/dealer/officer/suppliers/${encodeURIComponent(f.supplierId)}`]) {
      const response = await sales.page.goto(address)
      await streamed(sales.page)
      const html = (await response?.text()) ?? ''
      await expect(sales.page.getByTestId('dealer-match')).toHaveCount(0)
      baseExpect(html, address).not.toContain('Needs a new call')
      baseExpect(html, address).not.toContain('Earlier call')
    }
    await sales.context.close()
  }
})

/*
 * Review of the calls pass: the review sends the hash of the entry it showed
 * with the call (recordMatchDecision `listEntryHash`), so a new call made on
 * the changed entry stands, the earlier one stays in the history, and the
 * file reads the call in force. Runs last: it changes the supplier's match.
 */
test('the dealer officer makes a new call on the changed entry from the review, and the supplier file reads it in force', async ({ browser }) => {
  const f = fixtures().dealer
  const { context, page } = await signedIn(browser, 'dealer-officer', 1440)
  await open(page, `/console/matches/${encodeURIComponent(f.supplierId)}/${encodeURIComponent(f.listEntryReference)}`)
  await expect(page.getByTestId('call-standing')).toHaveAttribute('data-state', 'needs_new_call')
  const form = page.getByTestId('match-decision-form')
  await form.getByRole('radio', { name: 'Not the same person' }).click()
  await form.getByLabel('Reason').fill('Demo reason: the amended entry names another country.')
  await page.getByRole('button', { name: 'Record call' }).click()
  await expect(page.getByText('Call recorded').first()).toBeVisible()

  await open(page, `/console/matches/${encodeURIComponent(f.supplierId)}/${encodeURIComponent(f.listEntryReference)}`)
  /* Made on the latest screening: no note on a changed entry or an earlier list version. */
  await expect(page.getByTestId('call-standing')).toHaveCount(0)
  await expect(page.getByTestId('review-earlier-call')).toHaveCount(0)
  await expect(page.getByTestId('match-history-row')).toHaveCount(2)

  await open(page, `/dealer/officer/suppliers/${encodeURIComponent(f.supplierId)}`)
  const row = page.locator(`[data-testid="dealer-match"][data-party="${f.supplierId}"]`)
  await expect(row).toHaveAttribute('data-standing', 'in_force')
  await expect(row).toContainText('Not the same person')
  await expect(row.getByTestId('call-needs-new')).toHaveCount(0)
  await context.close()
})
