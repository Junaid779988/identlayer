/**
 * Sign-up, onboarding, billing, the platform admin and the managed desk
 * (the account surface), through the running app.
 *
 * It runs on its own server, port and data directory, so it never touches the
 * shared build or another surface's run:
 *
 *   E2E_PORT=3105 E2E_DATA_NAME=account-e2e NEXT_DIST_DIR=.next-account-e2e \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next dev -p 3105' \
 *   node_modules/.bin/playwright test --project=account
 *
 * Acceptance:
 *  - A new organisation completes onboarding locally, and setup resumes where it stopped.
 *  - Without an accepted officer approval, a decision is refused with a plain message.
 *  - The platform admin accepts the uploaded approval, and the same decision then goes through.
 *  - Billing shows no invented price, and checkout stays closed.
 *
 * The tests run in order and share one organisation: each step is the next
 * thing a real brokerage would do.
 */
import { expect, test, type Page } from '@playwright/test'
import { signInAs } from './helpers'

test.describe.configure({ mode: 'serial' })

const ORG = 'Demo Harbour Homes'
const OWNER = 'Demo Owner Hessa'
const OFFICER = 'Demo Officer Rania'
const REFUSAL = /Decisions open once your compliance officer's approval is on record/

/** A one-page PDF, made up, small enough for any limit. */
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n')

let sampleDealPath = ''

async function signInAsAccount(page: Page, name: string) {
  await page.goto('/sign-in', { waitUntil: 'networkidle' })
  await page.locator(`button[data-account="${name}"]`).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/sign-in'))
}

async function signOut(page: Page) {
  await page.context().clearCookies()
}

test('a new brokerage signs up and completes onboarding', async ({ page }) => {
  /* Wait for the page to finish loading so the form runs as the app, not as a plain HTML form. */
  await page.goto('/sign-up', { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create your organisation')
  const signUp = page.getByTestId('sign-up-form')
  await signUp.getByLabel('Your name').fill(OWNER)
  await signUp.getByLabel('Work email').fill('owner@harbour.demo')
  await signUp.getByLabel('Brokerage name').fill(ORG)
  await signUp.getByRole('button', { name: 'Create organisation' }).click()
  await page.waitForURL('**/onboarding/organisation')

  /* Organisation and licence. */
  const organisation = page.getByTestId('organisation-form')
  await expect(organisation.getByLabel('Brokerage name')).toHaveValue(ORG)
  await organisation.getByRole('button', { name: 'Save and continue' }).click()
  await expect(organisation.getByText('Enter the trade licence number.')).toBeVisible()
  await organisation.getByLabel('Trade licence number').fill('DEMO-TL-0001')
  await organisation.getByLabel('Licensing authority').fill('Demo Licensing Office')
  await organisation.getByRole('radio', { name: 'Mainland' }).click()
  await organisation.getByRole('button', { name: 'Save and continue' }).click()
  await page.waitForURL('**/onboarding/sector')

  /* Sector: only real estate can be chosen. */
  const sector = page.getByTestId('sector-form')
  await expect(sector.getByRole('radio', { name: /Dealers in precious metals/ })).toBeDisabled()
  await sector.getByRole('radio', { name: /Real estate brokerage/ }).click()
  await sector.getByRole('button', { name: 'Save and continue' }).click()
  await page.waitForURL('**/onboarding/officer')

  /* Setup resumes where it stopped. */
  await page.goto('/onboarding', { waitUntil: 'networkidle' })
  await page.waitForURL('**/onboarding/officer')

  /* The officer, with the rule and its source, and the supervisor's approval. */
  await expect(page.getByTestId('officer-rule')).toBeVisible()
  await expect(page.getByTestId('officer-rule').getByTestId('rule-sources').locator('li').first()).toBeVisible()
  const officer = page.getByTestId('officer-form')
  await officer.getByLabel("Officer's name").fill(OFFICER)
  await officer.getByLabel("Officer's work email").fill('officer@harbour.demo')
  await officer.locator('input[type="file"]').setInputFiles({ name: 'approval.pdf', mimeType: 'application/pdf', buffer: PDF })
  await officer.getByRole('button', { name: 'Upload for the check' }).click()
  await expect(page.getByTestId('officer-status')).toContainText('Waiting for the platform check')
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.waitForURL('**/onboarding/team')

  /* Team: skipped for now. */
  await page.getByTestId('team-skip').click()
  await page.waitForURL('**/onboarding/plan')

  /* Plan: no price is shown that is not set. */
  const plan = page.getByTestId('plan-form')
  await expect(plan.getByText('Price not set').first()).toBeVisible()
  expect(await plan.innerText()).not.toMatch(/AED\s*\d/)
  await plan.getByRole('radio', { name: /^Brokerage/ }).first().click()
  await plan.getByRole('button', { name: 'Save and continue' }).click()
  await page.waitForURL('**/onboarding/done')

  /* Done: the officer approval still waits; a sample deal gives the console something. */
  await expect(page.getByTestId('done-officer')).toContainText('Waiting for the platform check')
  await page.getByTestId('add-sample-deal').click()
  const open = page.getByRole('link', { name: 'Open the sample deal' })
  await expect(open).toBeVisible()
  sampleDealPath = (await open.getAttribute('href')) ?? ''
  expect(sampleDealPath).toMatch(/^\/app\/deals\//)
  await page.getByTestId('finish-onboarding').click()
  await page.waitForURL((url) => url.pathname === '/app')

  /* Finished: setup sends the owner home. */
  await page.goto('/onboarding', { waitUntil: 'networkidle' })
  await page.waitForURL((url) => url.pathname === '/app')
})

test('billing shows no invented price and checkout stays closed', async ({ page }) => {
  await signInAsAccount(page, OWNER)
  await page.goto('/app/billing', { waitUntil: 'networkidle' })
  await expect(page.getByTestId('billing-demo')).toBeVisible()
  await expect(page.getByTestId('current-plan')).toContainText('Brokerage')
  await expect(page.getByTestId('current-plan').locator('[data-price="not-set"]')).toHaveText('Price not set')
  await expect(page.getByTestId('plans').locator('[data-price="set"]')).toHaveCount(0)
  expect(await page.locator('#main-content').innerText()).not.toMatch(/AED\s*\d/)
  await expect(page.getByTestId('invoices')).toContainText('No invoices yet')
  await page.getByTestId('open-portal').click()
  await expect(page.getByTestId('form-error').first()).toContainText('Nothing was charged')
})

test('without an accepted approval, the officer cannot record a decision', async ({ page }) => {
  await signInAsAccount(page, OFFICER)
  await page.goto('/console', { waitUntil: 'networkidle' })
  await expect(page.getByTestId('officer-approval-notice')).toContainText('Decisions are closed for now')

  const dealId = sampleDealPath.split('/').pop() ?? ''
  await page.goto(`/console/decisions/${dealId}`, { waitUntil: 'networkidle' })
  const form = page.getByTestId('decision-form')
  await form.getByRole('radio', { name: 'Put on hold' }).click()
  await form.getByLabel('Reason').fill('Demo reason: waiting for the buyer to send a second document.')
  await page.getByRole('button', { name: 'Record decision' }).click()
  await expect(page.getByText(REFUSAL).first()).toBeVisible()
  await expect(page.getByTestId('decision-history')).toHaveCount(0)
})

test('the platform admin accepts the approval, sees no party data, and the decision then goes through', async ({ page }) => {
  await signInAs(page, 'platform-admin')
  await page.goto('/admin', { waitUntil: 'networkidle' })
  await page.getByRole('link', { name: `Open ${ORG}` }).click()
  await expect(page.getByTestId('org-approval')).toContainText('Waiting for the check')
  const detail = await page.locator('#main-content').innerText()
  expect(detail).not.toContain('Demo Sample Buyer')
  expect(detail).not.toContain('DEMO-SAMPLE-0001')

  await page.goto('/admin/approvals', { waitUntil: 'networkidle' })
  const card = page.locator(`li[data-org="${ORG}"]`).filter({ visible: true })
  await expect(card).toContainText('Waiting for the check')
  await card.getByTestId('accept-approval').click()
  await page.getByTestId('accept-approval-confirm').click()
  await expect(page.getByText('Document accepted').first()).toBeVisible()
  await expect(card).toContainText('Officer approved')

  await signOut(page)
  await signInAsAccount(page, OFFICER)
  await page.goto('/console', { waitUntil: 'networkidle' })
  await expect(page.getByTestId('officer-approval-notice')).toHaveCount(0)
  const dealId = sampleDealPath.split('/').pop() ?? ''
  await page.goto(`/console/decisions/${dealId}`, { waitUntil: 'networkidle' })
  const form = page.getByTestId('decision-form')
  await form.getByRole('radio', { name: 'Put on hold' }).click()
  await form.getByLabel('Reason').fill('Demo reason: waiting for the buyer to send a second document.')
  await page.getByRole('button', { name: 'Record decision' }).click()
  await expect(page.getByText('Decision recorded').first()).toBeVisible()
  await expect(page.getByTestId('decision-history')).toContainText('Demo reason: waiting for the buyer to send a second document.')
})

test('the platform pages show config as it is: prices and costs not set', async ({ page }) => {
  await signInAs(page, 'platform-admin')
  await page.goto('/admin/plans', { waitUntil: 'networkidle' })
  await expect(page.getByTestId('admin-plans').locator('[data-price="not-set"]').first()).toBeVisible()
  await page.goto('/admin/usage', { waitUntil: 'networkidle' })
  await expect(page.getByTestId('costs-not-set')).toBeVisible()
  await page.goto('/admin/packs', { waitUntil: 'networkidle' })
  await expect(page.locator('[data-pack="ae.real_estate"]')).toContainText('Built')
  await page.goto('/admin/lists', { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('List health')
})

test('read only is confirmed, recorded, and stops changes until reinstated', async ({ page }) => {
  await signInAs(page, 'platform-admin')
  await page.goto('/admin/emergency', { waitUntil: 'networkidle' })
  const actions = page.locator(`[data-org-actions="${ORG}"]`).filter({ visible: true })
  await actions.getByTestId('set-read-only').click()
  await page.getByTestId('set-read-only-confirm').click()
  await expect(page.getByText('Write the reason.')).toBeVisible()
  await page.getByRole('dialog').getByLabel('Reason').fill('Demo reason: checking an unusual pattern of sign-ins.')
  await page.getByTestId('set-read-only-confirm').click()
  await expect(page.getByText('State changed').first()).toBeVisible()
  await expect(page.getByTestId('emergency-log')).toContainText('Demo reason: checking an unusual pattern of sign-ins.')

  await signOut(page)
  await signInAsAccount(page, OWNER)
  await page.goto('/app/billing', { waitUntil: 'networkidle' })
  await page.getByTestId('open-portal').click()
  await expect(page.getByTestId('form-error').first()).toBeVisible()
  await expect(page.getByTestId('form-error').first()).not.toContainText('Nothing was charged')

  await signOut(page)
  await signInAs(page, 'platform-admin')
  await page.goto('/admin/emergency', { waitUntil: 'networkidle' })
  await page.locator(`[data-org-actions="${ORG}"]`).filter({ visible: true }).getByTestId('set-active').click()
  await page.getByRole('dialog').getByLabel('Reason').fill('Demo reason: the pattern was explained.')
  await page.getByTestId('set-active-confirm').click()
  await expect(page.getByText('State changed').first()).toBeVisible()
})

test('the desk officer sees the queue and leaves a hand-off note', async ({ page }) => {
  await signInAs(page, 'managed-officer')
  await page.getByRole('link', { name: 'Queue' }).click()
  await page.waitForURL('**/desk/queue')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Queue')
  await page.goto('/desk', { waitUntil: 'networkidle' })
  await page.getByTestId('clients').getByRole('link').first().click()
  await page.waitForURL('**/desk/clients/**')
  const form = page.getByTestId('handoff-form')
  await form.getByLabel('Note').fill('Demo note: waiting for the second document on the open deal.')
  await form.getByRole('button', { name: 'Add note' }).click()
  await expect(page.getByTestId('handoff-notes')).toContainText('Demo note: waiting for the second document on the open deal.')
})

test('the account pages fit a 390px phone screen without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const fits = async (path: string) => {
    await page.goto(path, { waitUntil: 'networkidle' })
    await expect(page.locator('h1').first()).toBeVisible()
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width, `${path} is ${width}px wide`).toBeLessThanOrEqual(390)
  }
  await fits('/sign-up')
  await fits('/sign-in')
  await signInAsAccount(page, OWNER)
  await fits('/app/billing')
  await fits('/onboarding/officer')
  await signOut(page)
  await signInAs(page, 'platform-admin')
  for (const path of ['/admin', '/admin/approvals', '/admin/plans', '/admin/usage', '/admin/packs', '/admin/lists', '/admin/emergency']) await fits(path)
  await signOut(page)
  await signInAs(page, 'managed-officer')
  await fits('/desk')
  await fits('/desk/queue')
})
