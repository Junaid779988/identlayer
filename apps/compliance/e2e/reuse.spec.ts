/**
 * Reusing a verified identity across brokerages (M10), through the running app.
 *
 * Two servers from one build. Port 3115 has the `reusableIdentity` flag on
 * for demo organisations; port 3116 has it off, with its own data directory
 * seeded the same way (the seed is deterministic, so the link token is the
 * same on both):
 *
 *   NEXT_DIST_DIR=.next-reuse node_modules/.bin/next build
 *   E2E_PORT=3115 E2E_DATA_NAME=reuse-e2e NEXT_DIST_DIR=.next-reuse \
 *   E2E_SERVER_COMMAND='export IDENTLAYER_SEED_REUSE_DEMO=1; node_modules/.bin/jiti scripts/seed-reset.ts && IDENTLAYER_DATA_DIR=.data/reuse-e2e-off node_modules/.bin/jiti scripts/seed-reset.ts && (IDENTLAYER_DATA_DIR=.data/reuse-e2e-off IDENTLAYER_BASE_URL=http://localhost:3116 node_modules/.bin/next start -p 3116 &) && IDENTLAYER_FLAG_REUSABLE_IDENTITY=demo node_modules/.bin/next start -p 3115' \
 *   node_modules/.bin/playwright test --project=reuse
 *
 * Acceptance (M10), flag on:
 *  - A Demo buyer verified at Demo Realty reuses that identity at Demo Estates
 *    after giving consent that names Demo Estates.
 *  - Demo Estates' officer sees the identity marked as reused, with the date
 *    it passed, and still screens, assesses and decides.
 *  - Nothing of Demo Realty's officer material reaches the buyer or Demo Estates.
 * Flag off: the step does not appear.
 */
import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { holdsDesktopLayout, signInAs, streamed } from './helpers'

/* The flag-off server. E2E_REUSE_OFF_URL lets a reviewer run the flag-off test against its own server on its own port. */
const OFF = process.env['E2E_REUSE_OFF_URL'] ?? 'http://localhost:3116'
const BUYER = 'Demo Buyer Haddad'
const OFFICER = 'Fatima Demo'
/* Demo Realty's own work on this buyer and its other files. None of it may cross. */
const REALTY_MATERIAL = /Demo Realty|Sara Demo|Layla Demo|Marina Gate|Demo Gardens|Volkov|Demo reason: checks complete|Demo note:|DEMO-TITLE-1203|org-demo-realty/

function seed(): { reuse: { token: string; partyId: string; dealId: string } } {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'reuse-e2e', 'seed.json')
  return JSON.parse(fs.readFileSync(file, 'utf8')) as ReturnType<typeof seed>
}

async function fits(page: Page, width: number) {
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(scroll, `${page.url()} is ${scroll}px wide`).toBeLessThanOrEqual(width)
}

async function openEstatesConsole(page: Page) {
  await signInAs(page, 'managed-officer')
  await page.locator('[data-testid="clients"] li[data-client="Demo Estates"]').getByTestId('open-console').getByRole('button').click()
  await page.waitForURL('**/desk/console')
}

/*
 * Screenshots of the buyer's reuse step, every state, at 390 and 1440 wide and
 * scale 2, into docs/screens/reuse/l-token-*.png. Off unless REUSE_SCREENS
 * names the folder. It shares the identity, so it runs alone on a fresh seed
 * (the flag-off server is not needed):
 *
 *   REUSE_SCREENS=../../docs/screens/reuse E2E_PORT=3115 E2E_DATA_NAME=reuse-e2e NEXT_DIST_DIR=.next-reuse \
 *   E2E_SERVER_COMMAND='export IDENTLAYER_SEED_REUSE_DEMO=1; node_modules/.bin/jiti scripts/seed-reset.ts && IDENTLAYER_FLAG_REUSABLE_IDENTITY=demo node_modules/.bin/next start -p 3115' \
 *   node_modules/.bin/playwright test --project=reuse --grep screenshots
 */
test('screenshots of the reuse step', async ({ browser }) => {
  const folder = process.env['REUSE_SCREENS']
  test.skip(folder === undefined || folder === '', 'Set REUSE_SCREENS to take the screenshots')
  const out = path.resolve(folder ?? '')
  fs.mkdirSync(out, { recursive: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
  const page = await context.newPage()
  /* Both widths of each state from the one page: the step moves on only once both are taken. */
  const shot = async (name: string) => {
    for (const [width, height] of [[390, 844], [1440, 900]] as const) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => window.scrollTo(0, 0))
      await fits(page, width)
      const file = path.join(out, `${name}-${String(width)}.png`)
      await page.screenshot({ path: file, fullPage: true, animations: 'disabled', caret: 'hide' })
      expect(fs.statSync(file).size, file).toBeLessThan(1.5 * 1024 * 1024)
    }
  }
  await page.goto(`/l/${seed().reuse.token}`, { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('reuse-offer')).toHaveAttribute('data-ready', 'true')
  await shot('l-token')
  await page.getByRole('button', { name: 'Use my verified identity' }).click()
  await expect(page.getByTestId('reuse-consent')).toBeVisible()
  await shot('l-token-consent')
  await page.getByRole('button', { name: 'Agree and share' }).click()
  await expect(page.getByTestId('link-problem')).toBeVisible()
  await shot('l-token-consent-missing')
  await page.getByRole('checkbox', { name: 'I agree that identlayer shares my verified identity with Demo Estates' }).click()
  await page.getByRole('button', { name: 'Agree and share' }).click()
  await expect(page.getByTestId('reuse-done')).toBeVisible()
  await shot('l-token-done')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByTestId('reuse-shared')).toHaveAttribute('data-ready', 'true')
  await shot('l-token-shared')
  await context.close()
})

test('the reuse step fits a phone and is reachable by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/l/${seed().reuse.token}`, { waitUntil: 'networkidle' })
  await streamed(page)
  const offer = page.getByTestId('reuse-offer')
  await expect(offer).toHaveAttribute('data-ready', 'true')
  await fits(page, 390)
  const use = page.getByRole('button', { name: 'Use my verified identity' })
  let reached = false
  for (let step = 0; step < 20 && !reached; step += 1) {
    await page.keyboard.press('Tab')
    reached = await use.evaluate((element) => element === document.activeElement)
  }
  expect(reached).toBe(true)
  expect(await use.evaluate((element) => getComputedStyle(element).outlineStyle)).not.toBe('none')
  /* Choosing to verify again leaves the ordinary flow, untouched. */
  await page.getByRole('button', { name: 'Verify again here' }).click()
  await expect(page.getByTestId('link-flow')).toBeVisible()
})

test('a buyer verified at Demo Realty reuses that identity at Demo Estates after consent naming it', async ({ page }) => {
  const { token } = seed().reuse
  await page.goto(`/l/${token}`, { waitUntil: 'networkidle' })
  await streamed(page)
  const offer = page.getByTestId('reuse-offer')
  await expect(offer).toHaveAttribute('data-ready', 'true')
  await expect(offer).toContainText('Use the identity you already verified')
  await expect(offer).toContainText('instead of doing the check again')
  await expect(offer).toContainText('Demo Estates still makes its own checks and its own decision')
  await expect(page.getByTestId('reuse-simulated')).toHaveText('Simulated check')
  expect(await (await page.request.get(`/l/${token}`)).text()).not.toMatch(REALTY_MATERIAL)

  await page.getByRole('button', { name: 'Use my verified identity' }).click()
  const consent = page.getByTestId('reuse-consent')
  await expect(consent.getByRole('heading', { level: 1 })).toHaveText('Share your verified identity with Demo Estates')
  await expect(page.getByTestId('reuse-consent-text')).toHaveAttribute('data-version', 'en-reuse-2026-12-09')
  await page.getByRole('button', { name: 'Agree and share' }).click()
  await expect(page.getByTestId('link-problem')).toHaveText('Tick the box to agree, or go back and verify again here.')
  await page.getByRole('checkbox', { name: 'I agree that identlayer shares my verified identity with Demo Estates' }).click()
  await page.getByRole('button', { name: 'Agree and share' }).click()

  await expect(page.getByTestId('reuse-done')).toBeVisible()
  await page.getByRole('button', { name: 'Continue' }).click()
  const shared = page.getByTestId('reuse-shared')
  await expect(shared).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('reuse-shared-notice')).toContainText('Identity shared with Demo Estates')
  /* The flow below reads identity as done: the buyer carries on with consent and funds. */
  await expect(page.locator('[data-step="identity"] [data-status="cleared"]')).toBeVisible()
  await expect(page.locator('[data-step="consent"] [data-status="open"]')).toBeVisible()

  /* Withdrawal stops future sharing. */
  await page.getByRole('button', { name: 'Stop future sharing' }).click()
  await page.getByRole('button', { name: 'Yes, stop sharing' }).click()
  await expect(page.getByTestId('reuse-stopped')).toContainText('No other brokerage can receive your verified identity from now on')
  expect(await (await page.request.get(`/l/${token}`)).text()).not.toMatch(REALTY_MATERIAL)
})

test('Demo Estates’ officer sees the identity marked as reused with its date, and still screens, assesses and decides', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openEstatesConsole(page)
  await page.getByRole('link', { name: 'Reused identities' }).click()
  await page.waitForURL('**/desk/console/reused')
  await expect(page.getByTestId('client-banner')).toContainText('Demo Estates')
  const item = page.locator(`[data-testid="reused-item"][data-party="${BUYER}"]`)
  await expect(item).toBeVisible()
  await expect(item).toContainText('Reused identity')
  await expect(item.getByTestId('reused-source-date')).toHaveText(/^Identity passed on \d{1,2} [A-Z][a-z]+ 2026$/)
  await expect(item).toContainText('Stopped by the person on')
  await expect(item.getByTestId('reused-outstanding')).toContainText('Screen this party')
  await expect(item.getByTestId('reused-outstanding')).toContainText('Assess the risk')
  await expect(item.getByTestId('reused-outstanding')).toContainText('Record a decision')
  await fits(page, 1440)
  await holdsDesktopLayout(page)
  /* None of Demo Realty's work came with the share. */
  expect(await (await page.request.get('/desk/console/reused')).text()).not.toMatch(REALTY_MATERIAL)

  /* The officer's own screening and rating. */
  await item.getByTestId('reused-screen').locator('..').getByRole('button', { name: 'Screen now' }).click()
  await expect(page.getByText('Screening recorded').first()).toBeVisible()
  await expect(item.getByTestId('reused-outstanding')).not.toContainText('Screen this party')
  await item.getByRole('radio', { name: 'Not face to face' }).check()
  await item.getByRole('button', { name: 'Assess risk' }).click()
  await expect(page.getByText('Risk assessed').first()).toBeVisible()
  await expect(item.getByTestId('reused-outstanding')).not.toContainText('Assess the risk')

  /* And the decision, on the deal, under the officer's name. */
  await item.getByRole('link', { name: /Open the deal to decide/ }).click()
  await page.waitForURL('**/desk/console/decisions/**')
  const form = page.getByTestId('decision-form')
  await form.getByLabel('Put on hold').check()
  await form.getByLabel('Reason').fill('Demo reason: waiting for the source of funds from the buyer.')
  await page.getByRole('button', { name: 'Record decision' }).click()
  await expect(page.getByText('Decision recorded').first()).toBeVisible()
  await expect(page.getByTestId('decision-history')).toContainText(OFFICER)

  await page.goto('/desk/console/reused', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.locator(`[data-testid="reused-item"][data-party="${BUYER}"]`).getByTestId('reused-outstanding')).toContainText('Nothing outstanding')

  /* At 390 the page still fits. */
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload({ waitUntil: 'networkidle' })
  await streamed(page)
  await fits(page, 390)
})

test('Demo Realty sees nothing of what Demo Estates received, and people outside compliance cannot open the page', async ({ page }) => {
  await signInAs(page, 'officer')
  await page.goto('/console/reused', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('reused-identities')).toHaveAttribute('data-flag', 'on')
  await expect(page.getByTestId('reused-list')).toHaveCount(0)
  await expect(page.getByText('Parties who reuse an identity they verified with another brokerage will appear here.')).toBeVisible()

  /* Demo Realty's owner reads the console page and gets no risk form: assessing stays with the officer. */
  await page.context().clearCookies({ name: 'il_persona' })
  await signInAs(page, 'owner')
  await page.goto('/console/reused', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('reused-identities')).toBeVisible()

  /* Outside compliance: neither the document nor the router payload (flight data) carries the page or the buyer. */
  for (const persona of ['agent', 'viewer', 'developer-owner', 'developer-member', 'platform-admin'] as const) {
    await page.context().clearCookies({ name: 'il_persona' })
    await signInAs(page, persona)
    for (const headers of [{}, { RSC: '1' }] as Array<Record<string, string>>) {
      for (const route of ['/console/reused', '/desk/console/reused']) {
        const body = await (await page.request.get(route, { headers })).text()
        expect(body, `${persona} ${route}`).not.toContain(BUYER)
        expect(body, `${persona} ${route}`).not.toContain('reused-identities')
        expect(body, `${persona} ${route}`).not.toMatch(/Reuse covers the identity check only|Identity passed on/)
      }
    }
  }
})

test('with the flag off, the step does not appear', async ({ page }) => {
  const { token } = seed().reuse
  await page.goto(`${OFF}/l/${token}`, { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('link-flow')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('reuse-offer')).toHaveCount(0)
  await expect(page.getByTestId('reuse-shared')).toHaveCount(0)
  expect(await (await page.request.get(`${OFF}/l/${token}`)).text()).not.toContain('Use my verified identity')

  await signInAs(page, 'officer')
  await page.goto(`${OFF}/console/reused`, { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('reuse-flag-off')).toBeVisible()
})
