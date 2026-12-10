/**
 * Risk pass (10 December 2026): the risk meter to brief 6.7 everywhere an
 * officer reads a rating ("a segmented bar (low, medium, high) with the active
 * segment filled. Below it, the top three reasons in plain words, each linking
 * to its evidence"): the console party page and deal page, the dealer
 * officer's customer and supplier files, and the provider officer's
 * engagement. Each reason links to the record behind it (core riskEvidenceOf),
 * or to its factor row with a line saying so. /design shows every meter state
 * and the rating icon. It runs on its own server:
 *
 *   NEXT_DIST_DIR=.next-risk node_modules/.bin/next build
 *   E2E_PORT=3381 E2E_DATA_NAME=risk-e2e NEXT_DIST_DIR=.next-risk \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3381' \
 *   node_modules/.bin/playwright test --project=risk-meter
 *
 * With RISK_SHOTS=1 it saves the new screens to docs/screens/<surface> at 390
 * and 1440, device scale factor 2, each under 1.5 MB: each page as a key
 * screen with the meter in view, and the meter's card alone as `-detail`
 * (polish pass).
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Locator, type Page } from '@playwright/test'
import { signInAs, streamed } from './helpers'
import { keyScreenWithDetail } from './key-screen'

const expect = baseExpect.configure({ timeout: 20_000 })
const SCREENS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens')
const MAX_BYTES = 1.5 * 1024 * 1024
const SHOTS = process.env['RISK_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const
const TO_FACTOR = 'No single record behind this reason. The link opens the factor.'

interface Seed {
  deals: Record<string, string>
  parties: Record<string, string>
  dealer: Record<string, string>
  engagements: { auditors: { engagementId: string } }
}

function seed(): Seed {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e', 'seed.json')
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Seed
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

/**
 * The page as a key screen with the meter's card in view, and the card alone as
 * `<name>-detail` (polish pass; e2e/key-screen.ts). The /design states are a
 * style guide section, not a screen, and stay a section shot.
 */
async function shot(page: Page, surface: string, name: string, width: number, target: Locator): Promise<void> {
  if (!SHOTS) return
  if (surface !== 'm1') {
    await keyScreenWithDetail(target, surface, name, width)
    return
  }
  const dir = path.join(SCREENS, surface)
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${name}-${width}.png`)
  /* An element shot scrolls the page; a sticky bar would be drawn over the element. */
  await page.addStyleTag({ content: 'header, nav, [class*="sticky"] { position: static !important; }' })
  await target.screenshot({ path: file })
  baseExpect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

/**
 * The meter in `scope`: one segment filled, at most three reasons, each a link
 * whose target is on the page (an anchor) or another page of ours, and a
 * reason that opens its factor says so. Returns the reasons' evidence kinds.
 */
async function meterHolds(page: Page, scope: Locator): Promise<string[]> {
  await expect(scope.locator('[role="img"][aria-label^="Rating: "]')).toHaveCount(1)
  const reasons = scope.locator('li[data-evidence]')
  const count = await reasons.count()
  baseExpect(count).toBeLessThanOrEqual(3)
  const kinds: string[] = []
  for (let index = 0; index < count; index += 1) {
    const reason = reasons.nth(index)
    const kind = (await reason.getAttribute('data-evidence')) ?? ''
    kinds.push(kind)
    const href = (await reason.locator('a').getAttribute('href')) ?? ''
    baseExpect(href.length, kind).toBeGreaterThan(1)
    if (kind === 'factor') {
      await expect(reason).toContainText(TO_FACTOR)
      baseExpect(href).toMatch(/#factor-/)
    } else {
      await expect(reason).not.toContainText(TO_FACTOR)
    }
    /* An anchor on this page must exist here. */
    if (href.startsWith('#')) await expect(page.locator(`[id="${decodeURIComponent(href.slice(1))}"]`)).toHaveCount(1)
    else baseExpect(href.startsWith('/')).toBe(true)
  }
  return kinds
}

test.describe.configure({ mode: 'serial' })

test('the console party page: the meter links an answer to the identity section and an observation to its factor row', async ({ browser }) => {
  const { parties } = seed()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await open(page, `/console/parties/${parties['highRiskBuyer']}`)
    const card = page.getByTestId('risk-card')
    const kinds = await meterHolds(page, card)
    /* The seed rates Demo Buyer Novak as not resident and not met in person (her answers) and records two observations with no record behind them. */
    baseExpect(kinds).toContain('answer')
    baseExpect(kinds).toContain('factor')
    const answer = card.locator('li[data-evidence="answer"] a').first()
    await expect(answer).toHaveAttribute('href', '#identity')
    await answer.click()
    await expect(page).toHaveURL(/#identity$/)
    await shot(page, 'console', 'party-risk-meter', width, card)
    await context.close()
  }
})

test('the console deal page: each party card links its reasons to the party page', async ({ browser }) => {
  const { deals, parties } = seed()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await open(page, `/console/decisions/${deals['highRisk']}`)
    const risk = page.getByTestId('decision-party-risk').first()
    const kinds = await meterHolds(page, risk)
    baseExpect(kinds.length).toBeGreaterThan(0)
    await expect(risk.locator('li[data-evidence="answer"] a').first()).toHaveAttribute('href', `/console/parties/${parties['highRiskBuyer']}#identity`)
    const factor = risk.locator('li[data-evidence="factor"] a').first()
    await factor.click()
    await page.waitForURL(/\/console\/parties\/[^/]+#factor-/)
    await streamed(page)
    const id = decodeURIComponent(new URL(page.url()).hash.slice(1))
    await expect(page.locator(`[id="${id}"]`)).toBeVisible()
    await page.goBack()
    await streamed(page)
    await shot(page, 'console', 'decision-risk-meter', width, page.getByTestId('decision-party-card').first())
    await context.close()
  }
})

test('the dealer customer file: the meter replaces the bare rating, the cash reason opens the payment on its sale', async ({ browser }) => {
  const { dealer } = seed()
  for (const [index, width] of WIDTHS.entries()) {
    const { context, page } = await signedIn(browser, 'dealer-officer', width)
    await open(page, `/dealer/officer/sales/${dealer['saleCash']}`)
    await page.locator('#customers a[href^="/dealer/officer/customers/"]').first().click()
    await page.waitForURL(/\/dealer\/officer\/customers\/[^/]+$/)
    await streamed(page)
    if (index === 0) {
      /* Assess once: the cash payment gives a payment reason, the ticked observation one with no record. */
      await page.locator('#risk summary').filter({ hasText: 'Assess risk' }).click()
      const form = page.getByTestId('assess-risk')
      await form.getByRole('checkbox').first().check()
      await page.locator('#risk').getByRole('button', { name: 'Record assessment', exact: true }).click()
      await expect(page.getByTestId('risk-meter')).toBeVisible({ timeout: 30_000 })
      await page.reload()
      await streamed(page)
    }
    const panel = page.getByTestId('risk')
    await expect(panel.locator('[data-testid^="rating-"]')).toHaveCount(0)
    const kinds = await meterHolds(page, panel)
    baseExpect(kinds).toContain('payment')
    baseExpect(kinds).toContain('factor')
    await shot(page, 'dpms', 'customer-risk-meter', width, page.locator('#risk'))
    const payment = panel.locator('li[data-evidence="payment"] a').first()
    await expect(payment).toHaveAttribute('href', new RegExp(`^/dealer/officer/sales/${dealer['saleCash']}#payment-`))
    await payment.click()
    await page.waitForURL(/\/dealer\/officer\/sales\/[^/]+#payment-/)
    await streamed(page)
    const id = decodeURIComponent(new URL(page.url()).hash.slice(1))
    await expect(page.locator(`[id="${id}"]`)).toBeVisible()
    await context.close()
  }
})

test('the dealer supplier file shows the meter once assessed', async ({ browser }) => {
  const { dealer } = seed()
  const { context, page } = await signedIn(browser, 'dealer-officer', 1440)
  await open(page, `/dealer/officer/suppliers/${dealer['supplier']}`)
  await page.locator('#risk summary').filter({ hasText: 'Assess risk' }).click()
  const form = page.getByTestId('assess-risk')
  await form.getByRole('checkbox').first().check()
  await page.locator('#risk').getByRole('button', { name: 'Record assessment', exact: true }).click()
  await expect(page.getByTestId('risk-meter')).toBeVisible({ timeout: 30_000 })
  await page.reload()
  await streamed(page)
  const kinds = await meterHolds(page, page.getByTestId('risk'))
  baseExpect(kinds.length).toBeGreaterThan(0)
  await context.close()
})

test('the provider officer file: a red flag reason opens the recorded entry, an observation its factor row', async ({ browser }) => {
  const { engagements } = seed()
  /* The auditors' engagement: the seed records no red flag there, so the one recorded here is the only record behind its reason. */
  const address = `/provider/officer/${engagements.auditors.engagementId}`
  for (const [index, width] of WIDTHS.entries()) {
    const { context, page } = await signedIn(browser, 'auditors-officer', width)
    await open(page, address)
    if (index === 0) {
      await page.getByTestId('record-red-flag').locator('summary').click()
      const flag = page.getByTestId('red-flag-form')
      await flag.getByTestId('pick-flagId').getByRole('radio').first().click()
      await flag.getByLabel(/What you saw/).fill('Demo note: the client asked twice to move the funds before the engagement letter was signed.')
      await page.getByRole('button', { name: 'Record red flag', exact: true }).last().click()
      await expect(page.getByTestId('red-flags-recorded')).toBeVisible({ timeout: 30_000 })
      await page.getByTestId('assess-risk').locator('summary').click()
      const assess = page.getByTestId('assess-risk')
      await assess.getByRole('checkbox').first().check()
      await page.locator('#risk').getByRole('button', { name: 'Assess risk', exact: true }).click()
      await expect(page.getByTestId('risk-meter')).toBeVisible({ timeout: 30_000 })
      await page.reload()
      await streamed(page)
    }
    const panel = page.getByTestId('risk')
    const kinds = await meterHolds(page, panel)
    baseExpect(kinds).toContain('record')
    baseExpect(kinds).toContain('factor')
    await shot(page, 'csp-auditors', 'provider-risk-meter', width, page.locator('#risk'))
    await context.close()
  }
})

test('/design shows every risk meter state and the rating icon', async ({ browser }) => {
  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
    const page = await context.newPage()
    await open(page, '/design')
    const status = page.locator('#status')
    /* Low, medium and high; then no reason, five reasons with three shown, and a reason that opens its factor. */
    await expect(status.locator('[role="img"][aria-label^="Risk: "]')).toHaveCount(6)
    await expect(status.getByText('Not met in person')).toHaveCount(0)
    await expect(status.locator('li[data-evidence="factor"]')).toContainText(TO_FACTOR)
    const icons = page.getByTestId('level-icons')
    for (const level of ['low', 'medium', 'high']) await expect(icons.locator(`svg[data-level-icon="${level}"]`)).toHaveCount(2)
    await shot(page, 'm1', 'design-risk-meter-states', width, status)
    await context.close()
  }
})

/*
 * Icons pass (10 December 2026): /design's match states, each with the icon of
 * its status through `matchStatus` (brief 6.3), the match review's field
 * comparison on plain tags with neutral marks, and the progress ring with a
 * part not needed (left out, listed with a minus, no arc when nothing is done).
 * Saved as m1/design-match-states with RISK_SHOTS=1.
 */
test('/design shows the match states, the field comparison and a ring with a part not needed', async ({ browser }) => {
  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
    const page = await context.newPage()
    await open(page, '/design')
    const states = page.getByTestId('match-states')
    const expected = { waiting: ['progress', 'Waiting for a call'], false_positive: ['cleared', 'Not the same person'], partial: ['hold', 'Partial match, more information needed'], confirmed: ['declined', 'Confirmed match'] } as const
    for (const [state, [status, words]] of Object.entries(expected)) {
      const pill = states.locator(`[data-match-state="${state}"] [data-status="${status}"]`)
      await expect(pill).toContainText(words)
    }
    await expect(states.locator('svg.lucide-circle-check')).toHaveCount(1)
    await expect(states.locator('svg.lucide-circle-x')).toHaveCount(1)
    const fields = page.getByTestId('field-outcomes')
    for (const words of ['Same', 'Close', 'Different', 'Could not be compared']) await expect(fields).toContainText(words)
    await expect(fields.locator('svg.lucide-circle-check, svg.lucide-circle-x, svg.lucide-circle-pause, svg.lucide-loader')).toHaveCount(0)
    await expect(fields.locator('svg.lucide-equal')).toHaveCount(1)
    await expect(fields.locator('svg.lucide-equal-not')).toHaveCount(1)
    const rings = page.getByTestId('ring-not-needed')
    const empty = rings.locator('[role="img"][aria-label="0 of 3 checks complete"]')
    await expect(empty.locator('circle[data-part]')).toHaveCount(3)
    await expect(empty.locator('circle[stroke="var(--cobalt-500)"]')).toHaveCount(0)
    await expect(rings.locator('[role="img"][aria-label="3 of 3 checks complete"] circle[stroke="var(--cobalt-500)"]')).toHaveCount(3)
    await expect(rings.locator('li[data-not-needed="true"]')).toHaveCount(2)
    await shot(page, 'm1', 'design-match-states', width, page.getByTestId('match-specimens'))
    await shot(page, 'm1', 'design-ring-not-needed', width, rings)
    await context.close()
  }
})
