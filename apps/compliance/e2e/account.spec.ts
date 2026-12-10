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
 *
 * With ACCOUNT_SHOTS=1 it also saves the onboarding steps, billing and the
 * console of the new organisation, the paused page and the platform admin's
 * pages to docs/screens/account at 390 by 844 and 1440 by 900, device scale
 * factor 2: the full page, or the window when the full page would pass
 * 1.5 MB (screens pass).
 */
import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { holdsDesktopLayout, REPORT_WORDS, signInAs, streamed } from './helpers'

test.describe.configure({ mode: 'serial' })

const SHOTS = process.env['ACCOUNT_SHOTS'] === '1'
if (SHOTS) test.use({ deviceScaleFactor: 2 })
const SHOTS_DIR = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'account')
const MAX_BYTES = 1.5 * 1024 * 1024

/** The page as it stands, at 390 and 1440, only with ACCOUNT_SHOTS=1; the viewport is put back after. */
async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return
  const before = page.viewportSize()
  fs.mkdirSync(SHOTS_DIR, { recursive: true })
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }' })
  for (const width of [390, 1440] as const) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.waitForTimeout(300)
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    const file = path.join(SHOTS_DIR, `${name}-${String(width)}.png`)
    await page.screenshot({ path: file, fullPage: true })
    if (fs.statSync(file).size >= MAX_BYTES) await page.screenshot({ path: file })
    expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
    expect(fs.readFileSync(file).readUInt32BE(16), file).toBe(width * 2)
  }
  if (before !== null) await page.setViewportSize(before)
}

const ORG = 'Demo Harbour Homes'
const OWNER = 'Demo Owner Hessa'
const OFFICER = 'Demo Officer Rania'
const REFUSAL = /Decisions open once your compliance officer's approval is on record/

/** A one-page PDF, made up, small enough for any limit. */
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n')

let sampleDealPath = ''
let documentPath = ''

async function signInAsAccount(page: Page, name: string) {
  await page.goto('/sign-in', { waitUntil: 'networkidle' })
  await streamed(page)
  await page.locator(`button[data-account="${name}"]`).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/sign-in'))
}

async function signOut(page: Page) {
  await page.context().clearCookies()
}

test('a new brokerage signs up and completes onboarding', async ({ page }) => {
  /* Wait for the page to finish loading so the form runs as the app, not as a plain HTML form. */
  await page.goto('/sign-up', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create your organisation')
  const signUp = page.getByTestId('sign-up-form')
  await signUp.getByLabel('Your name').fill(OWNER)
  await signUp.getByLabel('Work email').fill('owner@harbour.demo')
  await signUp.getByLabel('Brokerage name').fill(ORG)
  await signUp.getByRole('button', { name: 'Create organisation' }).click()
  await page.waitForURL('**/onboarding/organisation')
  await streamed(page)
  await shot(page, 'onboarding-organisation')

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
  await streamed(page)
  await shot(page, 'onboarding-sector')

  /* Sector: only real estate can be chosen. */
  const sector = page.getByTestId('sector-form')
  await expect(sector.getByRole('radio', { name: /Dealers in precious metals/ })).toBeDisabled()
  await sector.getByRole('radio', { name: /Real estate brokerage/ }).click()
  await sector.getByRole('button', { name: 'Save and continue' }).click()
  await page.waitForURL('**/onboarding/officer')

  /* Setup resumes where it stopped. */
  await page.goto('/onboarding', { waitUntil: 'networkidle' })
  await streamed(page)
  await page.waitForURL('**/onboarding/officer')

  /* The officer, with the rule and its source, and the supervisor's approval. */
  await expect(page.getByTestId('officer-rule')).toBeVisible()
  await expect(page.getByTestId('officer-rule').getByTestId('rule-sources').locator('li').first()).toBeVisible()
  await shot(page, 'onboarding-officer')
  const officer = page.getByTestId('officer-form')
  await officer.getByLabel("Officer's name").fill(OFFICER)
  await officer.getByLabel("Officer's work email").fill('officer@harbour.demo')
  await officer.locator('input[type="file"]').setInputFiles({ name: 'approval.pdf', mimeType: 'application/pdf', buffer: PDF })
  await officer.getByRole('button', { name: 'Upload for the check' }).click()
  await expect(page.getByTestId('officer-status')).toContainText('Waiting for the platform check')
  await shot(page, 'onboarding-officer-submitted')
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.waitForURL('**/onboarding/team')
  await streamed(page)
  await shot(page, 'onboarding-team')

  /* Team: skipped for now. */
  await page.getByTestId('team-skip').click()
  await page.waitForURL('**/onboarding/plan')
  await streamed(page)
  await shot(page, 'onboarding-plan')

  /* Plan: no price is shown that is not set. */
  const plan = page.getByTestId('plan-form')
  await expect(plan.getByText('Price not set').first()).toBeVisible()
  expect(await plan.innerText()).not.toMatch(/AED\s*\d/)
  await plan.getByRole('radio', { name: /^Brokerage/ }).first().click()
  await plan.getByRole('button', { name: 'Save and continue' }).click()
  await page.waitForURL('**/onboarding/done')

  /* Done: the officer approval still waits; a sample deal gives the console something. */
  await expect(page.getByTestId('done-officer')).toContainText('Waiting for the platform check')
  await shot(page, 'onboarding-done')
  await page.getByTestId('add-sample-deal').click()
  const open = page.getByRole('link', { name: 'Open the sample deal' })
  await expect(open).toBeVisible()
  sampleDealPath = (await open.getAttribute('href')) ?? ''
  expect(sampleDealPath).toMatch(/^\/app\/deals\//)
  await page.getByTestId('finish-onboarding').click()
  await page.waitForURL((url) => url.pathname === '/app')

  /* Finished: setup sends the owner home. */
  await page.goto('/onboarding', { waitUntil: 'networkidle' })
  await streamed(page)
  await page.waitForURL((url) => url.pathname === '/app')
})

test('billing shows no invented price and checkout stays closed', async ({ page }) => {
  await signInAsAccount(page, OWNER)
  await page.goto('/app/billing', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('billing-demo')).toBeVisible()
  await expect(page.getByTestId('current-plan')).toContainText('Brokerage')
  await expect(page.getByTestId('current-plan').locator('[data-price="not-set"]')).toHaveText('Price not set')
  await expect(page.getByTestId('plans').locator('[data-price="set"]')).toHaveCount(0)
  expect(await page.locator('#main-content').innerText()).not.toMatch(/AED\s*\d/)
  await expect(page.getByTestId('invoices')).toContainText('No invoices yet')
  await shot(page, 'billing-new')
  /* Billing is not connected: no portal button, a sentence instead (billing hardening pass). */
  await expect(page.getByTestId('open-portal')).toHaveCount(0)
  await expect(page.getByTestId('portal-closed')).toHaveText('The payment portal opens once payments are connected.')
  await page.getByTestId('checkout-brokerage').click()
  await expect(page.getByTestId('form-error').first()).toContainText('Nothing was charged')
})

test('without an accepted approval, the officer cannot record a decision', async ({ page }) => {
  await signInAsAccount(page, OFFICER)
  await page.goto('/console', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('officer-approval-notice')).toContainText('Decisions are closed for now')
  await shot(page, 'console-not-approved')

  const dealId = sampleDealPath.split('/').pop() ?? ''
  await page.goto(`/console/decisions/${dealId}`, { waitUntil: 'networkidle' })
  await streamed(page)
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
  await streamed(page)
  await shot(page, 'admin')
  await page.getByRole('link', { name: `Open ${ORG}` }).click()
  await expect(page.getByTestId('org-approval')).toContainText('Waiting for the check')
  await shot(page, 'admin-organisation')
  const detail = await page.locator('#main-content').innerText()
  expect(detail).not.toContain('Demo Sample Buyer')
  expect(detail).not.toContain('DEMO-SAMPLE-0001')

  await page.goto('/admin/approvals', { waitUntil: 'networkidle' })
  await streamed(page)
  const card = page.locator(`li[data-org="${ORG}"]`).filter({ visible: true })
  await expect(card).toContainText('Waiting for the check')
  /* The check is of the approval of the person named, so the person is named. */
  await expect(card.getByTestId('approval-officer')).toHaveText(`Named officer: ${OFFICER}`)
  await shot(page, 'admin-approvals')
  documentPath = (await card.getByRole('link', { name: 'Open the document' }).getAttribute('href')) ?? ''
  expect(documentPath).toMatch(/^\/admin\/approvals\/document\//)
  const opened = await page.request.get(documentPath)
  expect(opened.status()).toBe(200)
  expect(opened.headers()['content-type']).toBe('application/pdf')
  await card.getByTestId('accept-approval').click()
  await page.getByTestId('accept-approval-confirm').click()
  await expect(page.getByText('Document accepted').first()).toBeVisible()
  await expect(card).toContainText('Officer approved')

  await signOut(page)
  await signInAsAccount(page, OFFICER)
  await page.goto('/console', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('officer-approval-notice')).toHaveCount(0)
  const dealId = sampleDealPath.split('/').pop() ?? ''
  await page.goto(`/console/decisions/${dealId}`, { waitUntil: 'networkidle' })
  await streamed(page)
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
  await streamed(page)
  await expect(page.getByTestId('admin-plans').locator('[data-price="not-set"]').first()).toBeVisible()
  await shot(page, 'admin-plans')
  await page.goto('/admin/usage', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('costs-not-set')).toBeVisible()
  await shot(page, 'admin-usage')
  await page.goto('/admin/packs', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.locator('[data-pack="ae.real_estate"]')).toContainText('Built')
  await shot(page, 'admin-packs')
  await page.goto('/admin/lists', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('List health')
  await shot(page, 'admin-lists')
})

test('read only is confirmed, recorded, and stops changes until reinstated', async ({ page }) => {
  await signInAs(page, 'platform-admin')
  await page.goto('/admin/emergency', { waitUntil: 'networkidle' })
  await streamed(page)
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
  await streamed(page)
  await page.getByTestId('checkout-brokerage').click()
  await expect(page.getByTestId('form-error').first()).toContainText('read only for now')
  await expect(page.getByTestId('form-error').first()).not.toContainText('Nothing was charged')
  /* Reading still works. */
  await expect(page.getByTestId('current-plan')).toContainText('Brokerage')

  await signOut(page)
  await signInAs(page, 'platform-admin')
  await page.goto('/admin/emergency', { waitUntil: 'networkidle' })
  await streamed(page)
  await page.locator(`[data-org-actions="${ORG}"]`).filter({ visible: true }).getByTestId('set-active').click()
  await page.getByRole('dialog').getByLabel('Reason').fill('Demo reason: the pattern was explained.')
  await page.getByTestId('set-active-confirm').click()
  await expect(page.getByText('State changed').first()).toBeVisible()
})

test('a suspended organisation sees one calm page, and opens again when reinstated', async ({ page }) => {
  await signInAs(page, 'platform-admin')
  await page.goto('/admin/emergency', { waitUntil: 'networkidle' })
  await streamed(page)
  await page.locator(`[data-org-actions="${ORG}"]`).getByTestId('set-suspended').click()
  await page.getByRole('dialog').getByLabel('Reason').fill('Demo reason: the account is under review.')
  await page.getByTestId('set-suspended-confirm').click()
  await expect(page.getByText('State changed').first()).toBeVisible()

  await signOut(page)
  await signInAsAccount(page, OFFICER)
  for (const path of ['/console', '/app', '/app/billing']) {
    await page.goto(path, { waitUntil: 'networkidle' })
    await streamed(page)
    await expect(page.getByTestId('organisation-paused')).toContainText('This organisation is paused')
    await expect(page.locator('nav')).toHaveCount(0)
    if (path === '/console') await shot(page, 'organisation-paused')
  }
  /* The page data holds nothing from the surface either: no queue, no deal. */
  const html = await (await page.request.get('/console')).text()
  expect(html).not.toContain('Demo Sample Gardens')
  expect(html).not.toContain('Demo Sample Buyer')

  await signOut(page)
  await signInAs(page, 'platform-admin')
  await page.goto('/admin/emergency', { waitUntil: 'networkidle' })
  await streamed(page)
  await page.locator(`[data-org-actions="${ORG}"]`).getByTestId('set-active').click()
  await page.getByRole('dialog').getByLabel('Reason').fill('Demo reason: the review is finished.')
  await page.getByTestId('set-active-confirm').click()
  await expect(page.getByText('State changed').first()).toBeVisible()
  await expect(page.getByTestId('emergency-log')).toContainText('Demo reason: the account is under review.')
  await shot(page, 'admin-emergency-log')

  await signOut(page)
  await signInAsAccount(page, OFFICER)
  await page.goto('/console', { waitUntil: 'networkidle' })
  await streamed(page)
  await expect(page.getByTestId('organisation-paused')).toHaveCount(0)
})

test('nobody outside the account surfaces gets anything from them, in the page or its data', async ({ page }) => {
  /* Platform staff: names, states and counts only. No party, no deal, no report wording from a brokerage. */
  await signInAs(page, 'platform-admin')
  await page.goto('/admin', { waitUntil: 'networkidle' })
  await streamed(page)
  const realtyPath = (await page.locator('a[data-org="Demo Realty"]').getAttribute('href')) ?? ''
  const estatesPath = (await page.locator('a[data-org="Demo Estates"]').getAttribute('href')) ?? ''
  expect(realtyPath).toMatch(/^\/admin\/organisations\//)
  const realtyId = decodeURIComponent(realtyPath.split('/').pop() ?? '')
  const estatesId = decodeURIComponent(estatesPath.split('/').pop() ?? '')
  const PARTY_DATA = /Demo Buyer|Demo Seller|Demo Holdings|Marina Gate|Creek Vista|Demo Sample Buyer|Demo Sample Gardens|DEMO-TITLE/
  for (const path of ['/admin', realtyPath, estatesPath, '/admin/approvals', '/admin/plans', '/admin/usage', '/admin/packs', '/admin/lists', '/admin/emergency']) {
    const html = await (await page.request.get(path)).text()
    expect(html, path).not.toMatch(PARTY_DATA)
  }

  /* Agents, viewers and developers: the account pages are closed, in the HTML and the router payload. */
  for (const persona of ['agent', 'viewer', 'developer-owner'] as const) {
    await signOut(page)
    await signInAs(page, persona)
    for (const path of ['/onboarding/officer', '/app/billing', '/admin', '/admin/approvals', '/admin/emergency', realtyPath, '/desk', '/desk/queue', `/desk/clients/${encodeURIComponent(estatesId)}`]) {
      const html = await (await page.request.get(path)).text()
      expect(html, `${persona} ${path}`).not.toMatch(REPORT_WORDS)
      expect(html, `${persona} ${path}`).not.toMatch(/Waiting for the check|Officer approved|DEMO-MOET|Named officer|Demo Harbour Homes|Hand-off notes/)
    }
    expect((await page.request.get(documentPath)).status(), `${persona} document`).toBe(403)
  }

  /* A brokerage owner: their own billing, nothing of the platform's or the desk's. */
  await signOut(page)
  await signInAs(page, 'owner')
  for (const path of ['/admin/approvals', realtyPath, '/desk/queue', `/desk/clients/${encodeURIComponent(estatesId)}`]) {
    const html = await (await page.request.get(path)).text()
    expect(html, `owner ${path}`).not.toMatch(/DEMO-MOET|Named officer|Demo Harbour Homes|Report to prepare|Hand-off notes/)
  }

  /* A managed officer: only their own clients. Another brokerage is not found, and the admin pages are closed. */
  await signOut(page)
  await signInAs(page, 'managed-officer')
  /* Not found: the page is the 404 page, with status 404 (the desk's loading state no longer sits above it). */
  const otherAnswer = await page.request.get(`/desk/clients/${encodeURIComponent(realtyId)}`)
  expect(otherAnswer.status()).toBe(404)
  const other = await otherAnswer.text()
  expect(other).not.toMatch(/data-testid="desk-client"|Hand-off notes|Report to prepare|Demo Realty/)
  const admin = await (await page.request.get('/admin/approvals')).text()
  expect(admin).not.toMatch(/DEMO-MOET|Named officer|Demo Harbour Homes/)
  expect((await page.request.get(documentPath)).status()).toBe(403)
})

test('the desk officer sees the queue and leaves a hand-off note', async ({ page }) => {
  await signInAs(page, 'managed-officer')
  await page.getByRole('link', { name: 'Queue' }).click()
  await page.waitForURL('**/desk/queue')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Queue')
  await page.goto('/desk', { waitUntil: 'networkidle' })
  await streamed(page)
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
    await streamed(page)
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

test('sign-up and the platform pages hold at 1440: no sideways scroll, and the admin pages keep the rail and one shadow', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const path of ['/sign-up', '/sign-in']) {
    await page.goto(path, { waitUntil: 'networkidle' })
    await streamed(page)
    await expect(page.locator('h1').first()).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, `${path} scrolls sideways at 1440`).toBeLessThanOrEqual(0)
  }
  await signInAs(page, 'platform-admin')
  for (const path of ['/admin', '/admin/approvals', '/admin/plans', '/admin/usage', '/admin/packs', '/admin/lists', '/admin/emergency', '/admin/no-such-page']) {
    await page.goto(path, { waitUntil: 'networkidle' })
    await streamed(page)
    await expect(page.locator('#main-content h1').first()).toBeVisible()
    await holdsDesktopLayout(page, path)
  }
})

test('the approval upload refuses a body before reading it from anyone without a workspace session', async ({ page, baseURL }) => {
  /* Signed out: refused by the gate, whatever the body holds. */
  const pdf = { name: 'approval.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% Demo approval letter, synthetic.\n') }
  const signedOut = await page.request.post('/onboarding/upload', { multipart: { officer: 'current', document: pdf }, headers: { origin: baseURL ?? '' } })
  expect(await signedOut.json()).toMatchObject({ ok: false, code: 'not_permitted' })
  /* A developer has no workspace: refused the same way. */
  await signInAs(page, 'developer-owner')
  const developer = await page.request.post('/onboarding/upload', { multipart: { officer: 'current', document: pdf }, headers: { origin: baseURL ?? '' } })
  expect(await developer.json()).toMatchObject({ ok: false, code: 'not_permitted' })
  /* A body declared larger than an approval letter can be is refused before it is read. */
  const large = await page.request.post('/onboarding/upload', { data: Buffer.alloc(11 * 1024 * 1024), headers: { origin: baseURL ?? '', 'content-type': 'application/octet-stream' } })
  expect(large.status()).toBe(413)
})
