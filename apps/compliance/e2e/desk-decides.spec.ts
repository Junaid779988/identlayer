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
 * Leftovers pass (11 December 2026), before those two, in order:
 *
 * 0. The dealer's owner (dealer-owner, Mansour Demo) opens the team page,
 *    reads that the desk officer is not their approved officer yet and that
 *    an upload closes decisions until the check (question 283), and uploads
 *    the supervisor's approval of the desk officer. The page then says it
 *    waits. Before, a fixture recorded the upload through the use-case.
 * 0b. While it waits, nobody decides: the dealer's sales desk (the sale
 *    page) and the desk officer (the client console's sale) read why a link
 *    would stall (question 265), in the sector's and the client's words.
 * 0c. The platform team's check on /admin names the upload as an outsourced
 *    desk officer replacing the dealer's approved officer, and accepts it.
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
 * scale factor 2, each under 1.5 MB, and since the leftovers pass the team
 * page (team/desk-officer-not-recorded, team/desk-officer-waiting), the
 * notes while the check waits (dpms/sale-officer-check,
 * desk/desk-console-sale-officer-check) and the platform's check
 * (workspace-settings/admin-approvals-desk-officer), each with its detail.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test'
import { signInAs, streamed, type PersonaId } from './helpers'
import { keyScreenWithDetail, SCREENS } from './key-screen'

const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env['DESK_DECIDES_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const
const MAX_BYTES = 1_500_000
const BROKERAGE_NOUNS = /\b(deals?|brokers?|brokerage|buyers?|sellers?|property|properties)\b/i

interface Fixtures {
  dealer: { orgName: string; customerId: string; customerName: string; listEntryReference: string; saleId: string; officerName: string }
  csp: { orgName: string }
}

const dataDir = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e')
const fixtures = (): Fixtures => JSON.parse(fs.readFileSync(path.join(dataDir, 'desk-decides-fixtures.json'), 'utf8')) as Fixtures

async function signedIn(browser: Browser, width: number, persona: PersonaId = 'managed-officer') {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, persona)
  return { context, page }
}

/* The smallest PDF header and end marker: what the upload checks by its first bytes. */
const PDF = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46])

/* The tests below build on each other: the upload, the waiting notes, the platform's check, then the desk officer's call. */
test.describe.configure({ mode: 'serial' })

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

test('the dealer owner reads who decides on the team page and uploads the approval of the named desk officer', async ({ browser }) => {
  test.setTimeout(120_000)
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width, 'dealer-owner')
    await open(page, '/app/team')
    const desk = page.getByTestId('desk-officer')
    await expect(desk).toHaveAttribute('data-approval', 'not_recorded')
    await expect(desk).toContainText('Decisions stay with the officer your accepted approval names.')
    /* Checks pass: the standing is a status pill, icon plus label, not the sentence alone. */
    await expect(desk.locator('[data-status="hold"]')).toHaveText('Not approved yet')
    await expect(desk.locator('[data-status="hold"] svg')).toHaveCount(1)
    /* Question 283: an upload closes decisions until the check, the approved officer's included. */
    await expect(page.getByTestId('desk-officer-closes')).toContainText('nobody records a decision for you until the platform team checks it')
    if (SHOTS) await keyScreenWithDetail(desk, 'team', 'desk-officer-not-recorded', width)
    await context.close()
  }

  const { context, page } = await signedIn(browser, 1440, 'dealer-owner')
  await open(page, '/app/team')
  await page.getByTestId('desk-officer').getByText("Upload the supervisor's approval of Fatima Demo").click()
  const form = page.getByTestId('desk-officer-form')
  await form.getByLabel(/reference/i).fill('DEMO-MOET-0282')
  await form.locator('input[type="file"]').setInputFiles({ name: 'approval.pdf', mimeType: 'application/pdf', buffer: PDF })
  await form.getByRole('button', { name: 'Upload for the check' }).click()
  await expect(page.getByTestId('desk-officer')).toHaveAttribute('data-approval', 'waiting')
  await context.close()

  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width, 'dealer-owner')
    await open(page, '/app/team')
    const desk = page.getByTestId('desk-officer')
    await expect(desk).toHaveAttribute('data-approval', 'waiting')
    await expect(desk).toContainText('Waiting for the platform check')
    await expect(desk.locator('[data-status="progress"]')).toHaveText('Waiting for the check')
    await expect(desk.locator('[data-status="progress"] svg')).toHaveCount(1)
    await expect(page.getByTestId('desk-officer-form')).toHaveCount(0)
    if (SHOTS) await keyScreenWithDetail(desk, 'team', 'desk-officer-waiting', width)
    await context.close()
  }
})

test('while the upload waits for the check, the sales desk and the desk officer read why a link would stall', async ({ browser }) => {
  test.setTimeout(120_000)
  const f = fixtures()
  for (const width of WIDTHS) {
    const sales = await signedIn(browser, width, 'dealer-sales')
    await open(sales.page, `/dealer/sales/${encodeURIComponent(f.dealer.saleId)}`)
    const note = sales.page.getByTestId('links-wait-for-officer')
    await expect(note).toHaveAttribute('data-who', 'sale')
    await expect(note).toContainText("Your compliance officer's approval is waiting for the platform check")
    await expect(note).toContainText('a customer who opens their link cannot start their checks')
    baseExpect(await note.innerText()).not.toMatch(BROKERAGE_NOUNS)
    if (SHOTS) await keyScreenWithDetail(note, 'dpms', 'sale-officer-check', width)
    await sales.context.close()

    const deskSide = await signedIn(browser, width)
    await openClient(deskSide.page, f.dealer.orgName)
    await open(deskSide.page, `/desk/console/decisions/${encodeURIComponent(f.dealer.saleId)}`)
    const deskNote = deskSide.page.getByTestId('links-wait-for-officer')
    await expect(deskNote).toHaveAttribute('data-client', 'yes')
    await expect(deskNote).toContainText("This client's officer approval is waiting for the platform check")
    await expect(deskNote).not.toContainText('Ask your owner')
    if (SHOTS) await keyScreenWithDetail(deskNote, 'desk', 'desk-console-sale-officer-check', width)
    await deskSide.context.close()
  }
})

test("the platform's check names an outsourced desk officer replacing the approved officer, and accepts it", async ({ browser }) => {
  test.setTimeout(120_000)
  const f = fixtures()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width, 'platform-admin')
    await open(page, '/admin/approvals')
    const card = page.locator(`li[data-org="${f.dealer.orgName}"]`).filter({ visible: true })
    await expect(card.getByTestId('approval-officer')).toHaveText('Named officer: Fatima Demo')
    await expect(card.getByTestId('approval-outsourced')).toContainText("a managed desk's officer")
    await expect(card.getByTestId('approval-replaces')).toContainText(`Replaces the approval of ${f.dealer.officerName}`)
    await expect(card.getByTestId('approval-replaces')).toContainText('nobody at this organisation can record decisions')
    if (SHOTS) await keyScreenWithDetail(card, 'workspace-settings', 'admin-approvals-desk-officer', width)
    if (width === WIDTHS[WIDTHS.length - 1]) {
      await card.getByTestId('accept-approval').click()
      await page.getByTestId('accept-approval-confirm').click()
      await expect(page.getByText('Document accepted').first()).toBeVisible()
      await open(page, '/admin/approvals')
      await expect(page.locator(`li[data-org="${f.dealer.orgName}"]`).filter({ visible: true }).getByTestId('approval-replaces')).toHaveCount(0)
    }
    await context.close()
  }
})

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
