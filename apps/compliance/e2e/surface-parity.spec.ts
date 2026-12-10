/**
 * Parity pass (10 December 2026): the console home and the desk's client
 * console home both greet by the Dubai clock and show "Reports ready" (core
 * consoleGreeting and reportsReady); the provider staff engagement page has a
 * file spine with staff-safe entries only (brief 6.7); setup (onboarding)
 * shows a checklist of status pills, not the Stepper (brief 6.7); /how-it-works
 * draws the four-step new deal wizard; the /real-estate report chapter links
 * the tipping-off and STR and SAR guides. It runs on its own server:
 *
 *   NEXT_DIST_DIR=.next-parity node_modules/.bin/next build
 *   E2E_PORT=3382 E2E_DATA_NAME=parity-e2e NEXT_DIST_DIR=.next-parity \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3382' \
 *   node_modules/.bin/playwright test --project=surface-parity
 *
 * With PARITY_SHOTS=1 it saves the new screens to docs/screens/<surface> at
 * 390 and 1440, device scale factor 2, each under 1.5 MB. A shot of one
 * section is a key screen (the whole window, shell included) with the section
 * alone as `<name>-detail` (polish pass, e2e/key-screen.ts).
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test'
import { keyScreenWithDetail } from './key-screen'
import { signInAs, streamed } from './helpers'

const expect = baseExpect.configure({ timeout: 20_000 })
const SCREENS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens')
const MAX_BYTES = 1.5 * 1024 * 1024
const SHOTS = process.env['PARITY_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const
const GREETING = /^Good (morning|afternoon|evening), /
/* Words that must never reach staff outside compliance (rule 3). */
const OFFICER_WORDS = /\b(STR|SAR|CNMR|PNMR|goAML)\b|suspici|red flag|rating|on hold|Hamdan Demo|Zayed Demo/i

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

async function context(browser: Browser, width: number) {
  const made = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  return { made, page: await made.newPage() }
}

async function shot(page: Page, surface: string, name: string, width: number, target?: string): Promise<void> {
  if (!SHOTS) return
  const dir = path.join(SCREENS, surface)
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${name}-${width}.png`)
  if (target === undefined) await page.screenshot({ path: file, fullPage: width >= 1000 })
  else {
    /* A key screen with the section in view, shell included, and the section alone as `<name>-detail` (polish pass; e2e/key-screen.ts). */
    await keyScreenWithDetail(page.locator(target), surface, name, width)
    return
  }
  baseExpect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

test.describe.configure({ mode: 'serial' })

test('the console home and the desk client console home both greet and show "Reports ready"', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { made, page } = await context(browser, width)
    await signInAs(page, 'officer')
    await expect(page.locator('#main-content h1')).toHaveText(/^Good (morning|afternoon|evening), Sara Demo$/)
    await expect(page.getByTestId('summary-reports')).toContainText('Reports ready')
    await made.close()

    const desk = await context(browser, width)
    await signInAs(desk.page, 'managed-officer')
    await desk.page.locator('[data-testid="clients"] li[data-client="Demo Estates"]').getByTestId('open-console').getByRole('button').click()
    await desk.page.waitForURL('**/desk/console')
    await streamed(desk.page)
    await expect(desk.page.locator('#main-content h1')).toHaveText(/^Good (morning|afternoon|evening), Fatima Demo$/)
    /* Brief 7.1: the subtitle is the console home's "N things need you today", counted from the Today view; the client's name is in the banner above the header. */
    const todayCount = Number((await desk.page.locator('a[href="/desk/console?view=today#queue"]').innerText()).match(/\d+/)?.[0] ?? NaN)
    const words = ['Nothing needs you today', 'One thing needs you today', 'Two things need you today', 'Three things need you today', 'Four things need you today', 'Five things need you today', 'Six things need you today', 'Seven things need you today', 'Eight things need you today', 'Nine things need you today']
    await expect(desk.page.locator('#main-content h1 + p')).toHaveText(words[todayCount] ?? `${todayCount} things need you today`)
    await expect(desk.page.getByTestId('client-banner')).toContainText('You are working in Demo Estates')
    await expect(desk.page.getByText('Demo Estates console. A managed client: its records only.')).toHaveCount(0)
    const card = desk.page.getByTestId('summary-reports')
    await expect(card).toContainText('Reports ready')
    /* The figure counts ready reports in the client's queue; drafts are named under it, as on the console home. */
    const ready = Number(await card.getAttribute('data-ready'))
    const drafts = Number(await card.getAttribute('data-drafts'))
    const reports = desk.page.locator('[data-testid="console-queue"] [data-kind="report"]')
    baseExpect(ready + drafts).toBe(await reports.count())
    await expect(card).toContainText(drafts === 0 ? 'No drafts to review.' : drafts === 1 ? 'One draft to review.' : `${drafts} drafts to review.`)
    await expect(desk.page.getByTestId('console-target')).toContainText('Not set')
    await shot(desk.page, 'desk', 'desk-console-greeting-reports-ready', width)
    await desk.made.close()
  }
})

test('the provider staff engagement page has a file spine with staff-safe entries only', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { made, page } = await context(browser, width)
    await signInAs(page, 'csp-staff')
    await page.getByTestId('engagement-row').first().click()
    await page.waitForURL('**/provider/engagements/**')
    await streamed(page)
    const spine = page.getByTestId('engagement-spine')
    await expect(spine).toBeVisible()
    await expect(spine.getByRole('heading', { name: 'The file' })).toBeVisible()
    await expect(spine).toContainText('Engagement opened')
    await expect(spine).toContainText('Client recorded')
    await baseExpect(await spine.innerText()).not.toMatch(OFFICER_WORDS)
    await shot(page, 'csp-auditors', 'provider-engagement-spine', width, width < 600 ? '[data-testid="engagement-spine"]' : undefined)
    await made.close()
  }
})

test('setup shows a checklist of status pills, not the Stepper', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { made, page } = await context(browser, width)
    await signInAs(page, 'owner')
    await open(page, '/onboarding/sector')
    const progress = page.getByTestId('onboarding-progress')
    await expect(progress).toBeVisible()
    await expect(progress).toContainText('Step 2 of 6')
    await expect(progress.locator('li[aria-current="step"]')).toHaveText('Sector')
    await expect(progress.locator('li')).toHaveCount(6)
    for (const state of await progress.locator('li').evaluateAll((items) => items.map((item) => item.getAttribute('data-state')))) baseExpect(['done', 'current', 'to_do']).toContain(state)
    await shot(page, 'account', 'onboarding-progress', width)
    await made.close()
  }
})

test('/how-it-works draws the four-step new deal wizard', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { made, page } = await context(browser, width)
    await open(page, '/how-it-works')
    const drawing = page.locator('.ed-hw-deal')
    await expect(drawing).toHaveAttribute('aria-label', /step 4 of 4, Check and create/)
    await expect(drawing).toContainText('Step 4 of 4')
    for (const name of ['Payment', 'Parties', 'Check and create', 'Change property', 'Change payment', 'Change parties', 'Create deal']) await expect(drawing).toContainText(name)
    await drawing.scrollIntoViewIfNeeded()
    await shot(page, 'site-v2', 'how-new-deal-wizard', width, '.ed-hw-deal')
    await made.close()
  }
})

test('the /real-estate report chapter links the tipping-off and STR and SAR guides', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { made, page } = await context(browser, width)
    await open(page, '/real-estate')
    const guides = page.locator('#report [data-testid="chapter-guides"]')
    await expect(guides.getByRole('link')).toHaveCount(2)
    await expect(guides.locator('a[href="/guides/tipping-off"]')).toBeVisible()
    await expect(guides.locator('a[href="/guides/str-and-sar"]')).toBeVisible()
    await guides.scrollIntoViewIfNeeded()
    await shot(page, 'site-v2', 'real-estate-report-guides', width, '#report')
    await made.close()
  }
})
