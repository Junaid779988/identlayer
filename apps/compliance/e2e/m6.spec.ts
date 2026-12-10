/**
 * M6 acceptance (docs/BUILD_BRIEF.md, section 11): "a new brokerage can go
 * from sign-up to its first buyer link without help, in under 15 minutes"
 * (and section 1: it "signs up, gets its compliance officer approved inside
 * the product, and sends its first buyer link in under 15 minutes").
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
 *   CMD='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3335'
 *   E2E_PORT=3335 E2E_DATA_NAME=workspace-e2e NEXT_DIST_DIR=.next-workspace E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=m6
 */
import { expect, test, type Locator, type Page } from '@playwright/test'
import { signInAs, streamed } from './helpers'

test.setTimeout(300_000)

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
}

test('a new brokerage signs up, uploads its officer approval and sends its first buyer link in under 15 minutes', async ({ page, context }) => {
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
