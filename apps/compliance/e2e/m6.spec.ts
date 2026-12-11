/**
 * M6 acceptance (docs/BUILD_BRIEF.md, section 18, M6): "a new brokerage can go
 * from sign-up to its first buyer link without help, in under 15 minutes"
 * (and section 1: it "signs up, gets its compliance officer approved inside
 * the product, and sends its first buyer link in under 15 minutes").
 *
 * Section 5: "Officer, deputy, owner, admin and managed-officer accounts must
 * use multi-factor sign-in." So the owner sets up a second factor on the way:
 * the server runs with IDENTLAYER_TEST_LOCAL_SECOND_FACTOR=1 (test only,
 * src/server/auth/local-second-factor.ts), the new owner's session starts at
 * aal1, setup and the workspace stay closed, and the owner enrols an
 * authenticator app on the real second-factor screens (/auth/second-factor,
 * the same ones e2e/second-factor.spec.ts runs on Postgres) with a real TOTP
 * code.
 *
 * A robot is faster than a person, so the run is timed twice: the real time
 * the run took, and the time a person would take for the same steps, from a
 * fixed model of a careful first-time user (below). Both must be under 15
 * minutes. The model is ours, not a measured one; each step is counted as it
 * happens, so a new required field or page adds to the total.
 *
 * It runs on its own server, port and data directory:
 *
 *   NEXT_DIST_DIR=.next-workspace node_modules/.bin/next build
 *   CMD='node_modules/.bin/jiti scripts/seed-reset.ts && IDENTLAYER_TEST_LOCAL_SECOND_FACTOR=1 node_modules/.bin/next start -p 3335'
 *   E2E_PORT=3335 E2E_DATA_NAME=workspace-e2e NEXT_DIST_DIR=.next-workspace E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=m6
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { totpCode } from '../src/server/auth/totp'
import { signInAs, streamed } from './helpers'

test.setTimeout(300_000)

/** `M6_SHOTS=1` saves the deal page's note while the approval waits for the check (officers pass) to docs/screens/doors at 390 and 1440, scale 2. */
const SHOTS = process.env['M6_SHOTS'] === '1'
const SHOTS_ROOT = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'doors')

/** Seconds a careful first-time user takes. Our model, not a measurement. */
const HUMAN = {
  /** Reading a new page before acting on it. */
  page: 20,
  /** Finding a field and typing into it: 5 s, plus 3 characters a second. */
  field: (text: string) => 5 + text.length / 3,
  /** Finding and pressing a button, a radio or a link. */
  click: 4,
  /** Finding a file on the computer and choosing it. */
  file: 45,
  /** Pasting a link into a message to the buyer. */
  send: 30,
  /** Installing an authenticator app on the phone, for someone who has none yet. */
  authenticatorInstall: 120,
  /** Opening the app, adding the account by its QR code and reading the six digits. */
  authenticatorScan: 60,
} as const

const LIMIT_SECONDS = 15 * 60
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n')

class Stopwatch {
  seconds = 0
  readonly steps: Array<{ step: string; seconds: number }> = []
  private add(step: string, seconds: number) {
    this.seconds += seconds
    this.steps.push({ step, seconds })
  }
  async page(page: Page, name: string) {
    await streamed(page)
    this.add(`read ${name}`, HUMAN.page)
  }
  async fill(field: Locator, text: string) {
    await field.fill(text)
    this.add('type', HUMAN.field(text))
  }
  async click(target: Locator) {
    await target.click()
    this.add('click', HUMAN.click)
  }
  async file(input: Locator, file: { name: string; mimeType: string; buffer: Buffer }) {
    await input.setInputFiles(file)
    this.add('choose a file', HUMAN.file)
  }
  send() {
    this.add('send the link to the buyer', HUMAN.send)
  }
  authenticator() {
    this.add('install an authenticator app', HUMAN.authenticatorInstall)
    this.add('scan the code and read six digits', HUMAN.authenticatorScan)
  }
}

test('a new brokerage signs up, sets up the owner\'s second factor, uploads its officer approval and sends its first buyer link in under 15 minutes', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const started = Date.now()
  const clock = new Stopwatch()

  /* Sign-up. */
  await page.goto('/sign-up', { waitUntil: 'networkidle' })
  await streamed(page)
  await clock.page(page, 'sign-up')
  const signUp = page.getByTestId('sign-up-form')
  await clock.fill(signUp.getByLabel('Your name'), 'Demo Owner Mansoor')
  await clock.fill(signUp.getByLabel('Work email'), 'mansoor@m6-homes.demo')
  await clock.fill(signUp.getByLabel('Brokerage name'), 'Demo M6 Homes')
  await clock.click(signUp.getByRole('button', { name: 'Create organisation' }))
  await page.waitForURL('**/auth/second-factor')

  /* The second factor, before anything else (brief section 5). At aal1 setup stays closed. */
  await streamed(page)
  await expect(page.getByTestId('second-factor')).toHaveAttribute('data-step', 'enrol')
  await page.goto('/onboarding/organisation')
  await streamed(page)
  await expect(page.getByTestId('organisation-form')).toHaveCount(0)
  await expect(page.getByTestId('not-for-you')).toBeVisible()
  await page.goto('/auth/second-factor')
  await streamed(page)
  await clock.page(page, 'second factor')
  await clock.click(page.getByTestId('second-factor-start'))
  const secret = (await page.getByTestId('second-factor-secret').innerText()).trim()
  expect(secret).toMatch(/^[A-Z2-7]{32}$/)
  clock.authenticator()
  /* The code for now, or the next one if the 30 second step is about to turn. */
  const at = Date.now()
  const code = totpCode(secret, new Date(at % 30_000 > 25_000 ? at + 5_000 : at))
  const factor = page.getByTestId('second-factor-form')
  await clock.fill(factor.getByLabel('Six digit code'), code)
  await clock.click(factor.getByRole('button', { name: 'Confirm code' }))
  await page.waitForURL('**/onboarding/organisation')

  /* Organisation and licence. */
  await clock.page(page, 'organisation')
  const organisation = page.getByTestId('organisation-form')
  await clock.fill(organisation.getByLabel('Trade licence number'), 'DEMO-TL-0606')
  await clock.fill(organisation.getByLabel('Licensing authority'), 'Demo Licensing Office')
  await clock.click(organisation.getByRole('radio', { name: 'Mainland' }))
  await clock.click(organisation.getByRole('button', { name: 'Save and continue' }))
  await page.waitForURL('**/onboarding/sector')

  /* Sector. */
  await clock.page(page, 'sector')
  const sector = page.getByTestId('sector-form')
  await clock.click(sector.getByRole('radio', { name: /Real estate brokerage/ }))
  await clock.click(sector.getByRole('button', { name: 'Save and continue' }))
  await page.waitForURL('**/onboarding/officer')

  /* The officer and the supervisor's written approval. */
  await clock.page(page, 'officer')
  const officer = page.getByTestId('officer-form')
  await clock.fill(officer.getByLabel("Officer's name"), 'Demo Officer Latifa')
  await clock.fill(officer.getByLabel("Officer's work email"), 'latifa@m6-homes.demo')
  await clock.file(officer.locator('input[type="file"]'), { name: 'approval.pdf', mimeType: 'application/pdf', buffer: PDF })
  await clock.click(officer.getByRole('button', { name: 'Upload for the check' }))
  await expect(page.getByTestId('officer-status')).toContainText('Waiting for the platform check')
  await clock.click(page.getByRole('link', { name: 'Continue' }))
  await page.waitForURL('**/onboarding/team')

  /* Team: later. */
  await clock.page(page, 'team')
  await clock.click(page.getByTestId('team-skip'))
  await page.waitForURL('**/onboarding/plan')

  /* Plan. */
  await clock.page(page, 'plan')
  const plan = page.getByTestId('plan-form')
  await clock.click(plan.getByRole('radio', { name: /^Brokerage/ }).first())
  await clock.click(plan.getByRole('button', { name: 'Save and continue' }))
  await page.waitForURL('**/onboarding/done')

  /* Done. */
  await clock.page(page, 'done')
  await clock.click(page.getByTestId('finish-onboarding'))
  await page.waitForURL((url) => url.pathname === '/app')

  /* The first deal and its buyer. */
  await clock.page(page, 'home')
  await clock.click(page.getByRole('link', { name: 'New deal' }).first())
  await page.waitForURL('**/app/deals/new')
  await clock.page(page, 'new deal')
  await clock.click(page.getByRole('combobox', { name: 'Emirate' }))
  await clock.click(page.getByRole('option', { name: 'Dubai' }))
  await clock.fill(page.getByLabel('Community or building'), 'Demo Creek Heights')
  await clock.fill(page.getByLabel('Unit', { exact: true }), '1203')
  await clock.fill(page.getByLabel('Permit or title deed number'), 'DEMO-TITLE-1203')
  await clock.click(page.getByRole('radio', { name: 'Freehold' }))
  await clock.click(page.getByRole('button', { name: 'Continue' }))
  await clock.fill(page.getByLabel('Price in AED'), '1,850,000')
  await clock.click(page.getByRole('button', { name: 'Continue' }))
  await clock.fill(page.getByLabel('Full name or company name'), 'Demo Buyer Farah')
  await clock.click(page.getByRole('button', { name: 'Continue' }))
  await expect(page.getByTestId('new-deal-review')).toBeVisible()
  await clock.click(page.getByRole('button', { name: 'Create deal' }))
  await page.waitForURL(/\/app\/deals\/[^/]+$/)

  /* The first buyer link. */
  await clock.page(page, 'deal')
  const party = page.getByTestId('deal-party').filter({ visible: true }).filter({ hasText: 'Demo Buyer Farah' })
  await expect(party.getByTestId('stage')).toHaveText('Link not sent')
  const send = party.getByTestId('send-link')
  await clock.fill(send.getByLabel('Their email address'), 'demo.buyer.farah@example.test')
  await clock.click(send.getByRole('button', { name: 'Send link' }))
  await expect(page.getByText('Link sent', { exact: true }).first()).toBeVisible()
  const ready = page.getByTestId('link-ready').filter({ visible: true })
  const url = await ready.getByRole('textbox').inputValue()
  expect(url).toMatch(/\/l\/[A-Za-z0-9_-]+$/)
  clock.send()
  await expect(party.getByTestId('stage')).toHaveText('Completing steps')

  /* The link opens for the buyer, under the brokerage's name. */
  const buyer = await context.browser()!.newContext()
  const buyerPage = await buyer.newPage()
  await buyerPage.goto(url.replace(/^https?:\/\/[^/]+/, test.info().project.use.baseURL ?? ''), { waitUntil: 'networkidle' })
  await streamed(buyerPage)
  await expect(buyerPage.getByTestId('link-brand')).toContainText('Demo M6 Homes')
  await buyer.close()

  const brokerageSeconds = clock.seconds
  const brokerageWall = (Date.now() - started) / 1000

  /*
   * Officers pass (11 December 2026): until the platform checks the approval nobody counts as the
   * officer (core decidersOf), so a buyer cannot start the checks yet (question 293). The deal page
   * says the approval waits for the check, with no way to name another officer. Outside the timing.
   */
  const note = page.getByTestId('links-wait-for-officer').filter({ visible: true }).first()
  await expect(note).toContainText("Your compliance officer's approval is waiting for the platform check")
  await expect(note).toContainText('Until it is checked, a buyer or seller who opens their link cannot start their checks.')
  await expect(note.getByRole('link')).toHaveCount(0)
  if (SHOTS) {
    const state = await context.storageState()
    for (const width of [390, 1440] as const) {
      const shotContext = await context.browser()!.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai', storageState: state })
      const shotPage = await shotContext.newPage()
      await shotPage.goto(page.url(), { waitUntil: 'networkidle' })
      await streamed(shotPage)
      await expect(shotPage.getByTestId('links-wait-for-officer').filter({ visible: true }).first()).toBeVisible()
      fs.mkdirSync(SHOTS_ROOT, { recursive: true })
      const file = path.join(SHOTS_ROOT, `deal-officer-check-owner-${String(width)}.png`)
      await shotPage.screenshot({ path: file, fullPage: true, animations: 'disabled', caret: 'hide' })
      expect(fs.statSync(file).size, file).toBeLessThan(1_500_000)
      await shotContext.close()
    }
  }

  /* The officer approval checked inside the product by the platform team: the other half of section 1's sentence. */
  await page.context().clearCookies()
  await signInAs(page, 'platform-admin')
  await page.goto('/admin/approvals', { waitUntil: 'networkidle' })
  await streamed(page)
  await clock.page(page, 'approvals')
  const card = page.locator('li[data-org="Demo M6 Homes"]').filter({ visible: true })
  await clock.click(card.getByTestId('accept-approval'))
  await clock.click(page.getByTestId('accept-approval-confirm'))
  await expect(card).toContainText('Officer approved')

  const wall = (Date.now() - started) / 1000
  const summary = `simulated: ${Math.round(brokerageSeconds)} s to the first link, ${Math.round(clock.seconds)} s with the approval checked; real: ${Math.round(brokerageWall)} s and ${Math.round(wall)} s; ${String(clock.steps.length)} steps`
  test.info().annotations.push({ type: 'M6 timing', description: summary })
  console.log(`M6 timing: ${summary}`)
  expect(brokerageSeconds, 'a person would take under 15 minutes to the first link').toBeLessThan(LIMIT_SECONDS)
  expect(clock.seconds, 'and under 15 minutes with the approval checked').toBeLessThan(LIMIT_SECONDS)
  expect(wall, 'the run itself took under 15 minutes').toBeLessThan(LIMIT_SECONDS)
})
