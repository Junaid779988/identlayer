/**
 * Checks pass (11 December 2026): the stale-form refusal of a match call, in
 * a browser. A match review binds the hash of the list entry it drew
 * (`listEntryHash`, MatchScreen.tsx); recordMatchDecision refuses a call on
 * an entry that has changed since (`conflict`, usecases.json
 * `matchCalls.entryChanged`) and writes nothing (review of the calls pass,
 * src/server/usecases/call-stale-review.test.ts). Until now only the
 * use-case tests and a source check covered it.
 *
 * Here, at 390 and 1440: the demo dealer officer opens the customer's match
 * review, chooses a call and writes a reason; the list entry then changes
 * (a later screening of the same entry with another hash and an amended
 * name); the officer sends the form drawn before the change. The form says,
 * in the console's words for a refused conflict, that the record changed
 * since the page was opened and to reload it; no call is recorded, and
 * the match still waits. Opened again, the review draws the amended entry
 * and a call on it is recorded.
 *
 * The local store is held in the server's memory, so the change is made
 * with the server stopped: scripts/restartable-server.mjs restarts
 * `next start` on the same port when the spec asks, running
 * scripts/stale-call-fixtures.ts in between. The browser page stays open
 * throughout, as an officer's tab would while the list changed.
 *
 *   NEXT_DIST_DIR=.next-checks node_modules/.bin/next build
 *   E2E_PORT=3384 E2E_DATA_NAME=checks-stale-e2e NEXT_DIST_DIR=.next-checks \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/dealer-match-fixtures.ts && node scripts/restartable-server.mjs 3384 "node_modules/.bin/jiti scripts/stale-call-fixtures.ts"' \
 *   node_modules/.bin/playwright test --project=stale-call
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Page } from '@playwright/test'
import { E2E_DATA_DIR } from '../playwright.config'
import { signInAs, streamed } from './helpers'

const expect = baseExpect.configure({ timeout: 20_000 })
const WIDTHS = [390, 1440] as const

interface DealerFixtures {
  listEntryReference: string
  customer: { customerId: string; customerName: string }
}
const dealer = (): DealerFixtures => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'dealer-match-fixtures.json'), 'utf8')) as DealerFixtures
const reviewPath = (partyId: string, reference: string): string => `/console/matches/${encodeURIComponent(partyId)}/${encodeURIComponent(reference)}`

test.describe.configure({ mode: 'serial' })
test.setTimeout(180_000)

/** Asks scripts/restartable-server.mjs to stop the server, change the entry and start again; waits for it. */
async function changeEntryWhileOpen(page: Page): Promise<void> {
  const done = path.join(E2E_DATA_DIR, 'restart-done')
  const before = fs.existsSync(done) ? (JSON.parse(fs.readFileSync(done, 'utf8')) as { restarts: number }).restarts : 0
  fs.writeFileSync(path.join(E2E_DATA_DIR, 'restart-request'), 'change the list entry', 'utf8')
  await expect
    .poll(() => (fs.existsSync(done) ? (JSON.parse(fs.readFileSync(done, 'utf8')) as { restarts: number; status: number }) : { restarts: 0, status: -1 }), { timeout: 120_000, intervals: [250] })
    .toMatchObject({ restarts: before + 1, status: 0 })
  await expect.poll(async () => (await page.request.get('/status')).status(), { timeout: 60_000 }).toBe(200)
}

const callsOnRecord = (page: Page) => page.getByTestId('match-history-row')

for (const width of WIDTHS) {
  test(`a call sent from a review drawn before the list entry changed is refused and nothing is recorded, at ${width}`, async ({ browser }) => {
    const { listEntryReference: reference, customer } = dealer()
    const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } })
    const page = await context.newPage()
    await signInAs(page, 'dealer-officer')
    await page.goto(reviewPath(customer.customerId, reference))
    await streamed(page)
    const form = page.getByTestId('match-decision-form')
    await expect(form).toBeVisible()
    const callsBefore = await callsOnRecord(page).count()
    const drawn = (await page.locator('#main-content').innerText()).match(/Demo Shared Entry(, amended \d+)?/)?.[0] ?? ''
    expect(drawn, 'the entry the review drew').toMatch(/^Demo Shared Entry/)

    await form.getByRole('radio', { name: 'Not the same person' }).check()
    await form.getByLabel('Reason').fill(`Demo reason: stale form at ${width}, read on the entry as drawn.`)

    /* The entry changes while the review is open. */
    await changeEntryWhileOpen(page)
    const amended = (JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'stale-call-fixtures.json'), 'utf8')) as { matchedEntryName: string }).matchedEntryName
    expect(amended).not.toBe(drawn)
    await expect(page.locator('#main-content')).not.toContainText(amended)

    await page.getByRole('button', { name: 'Record call' }).click()
    /* The form shows the console's words for a refused `conflict` (console.json formError.conflict), in an alert. */
    await expect(page.getByRole('alert').filter({ hasText: 'This has changed since you opened the page. Reload it and try again.' })).toBeVisible()
    await expect(page.getByText('Call recorded')).toHaveCount(0)

    /* Nothing was written: opened again, the review shows the amended entry, the same calls on record, and the form. */
    await page.goto(reviewPath(customer.customerId, reference))
    await streamed(page)
    await expect(page.locator('#main-content')).toContainText(amended)
    await expect(callsOnRecord(page)).toHaveCount(callsBefore)
    await expect(page.locator('#main-content')).not.toContainText(`stale form at ${width}`)

    /* A call on the entry now drawn is recorded. */
    const again = page.getByTestId('match-decision-form')
    await again.getByRole('radio', { name: 'Not the same person' }).check()
    await again.getByLabel('Reason').fill(`Demo reason: read again at ${width}, on the amended entry.`)
    await page.getByRole('button', { name: 'Record call' }).click()
    await expect(page.getByText('Call recorded').first()).toBeVisible()
    await expect(page.getByTestId('match-history')).toContainText(`read again at ${width}`)
    await context.close()
  })
}
