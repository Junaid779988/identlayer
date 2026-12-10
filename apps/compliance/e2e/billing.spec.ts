/**
 * Billing shows what is on record, through the running app: the plan and its
 * status, seats taken of seats bought, the managed service flag, and seats
 * enforced when the owner invites someone. Local mode has no Stripe, so the
 * records are written into the run's own `billing.json` as the Stripe webhook
 * would write them (createFileBillingRecords reads the file on each request).
 * The webhook itself, checkout, the portal, invoices and overage are tested
 * against the real SDK with a fake HTTP client in the unit tests
 * (src/server/usecases/billingAccount.test.ts, src/server/gateways/billing-stripe.test.ts).
 *
 *   E2E_PORT=3332 E2E_DATA_NAME=stripe-billing-e2e NEXT_DIST_DIR=.next-stripe-billing \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3332' \
 *   node_modules/.bin/playwright test --project=billing
 *
 * With E2E_SHOTS=1 the hardening tests save docs/screens/billing-hardening at
 * 390 by 844 and 1440 by 900, device scale factor 2, each under 1.5 MB; the
 * pricing plans as a key screen with the plans alone as `pricing-plans-detail`
 * (polish pass, e2e/key-screen.ts).
 */
import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { keyScreenWithDetail } from './key-screen'
import { signInAs, streamed } from './helpers'

const ORG = 'org-demo-realty'
const FILE = path.join(E2E_DATA_DIR, 'billing.json')

function subscription(sourceId: string, over: { status: string; quantity: number; planId: string; managedService: boolean }) {
  return {
    kind: 'subscription',
    id: `DEMO-${sourceId}`,
    orgId: ORG,
    sourceId,
    customerId: 'cus_DEMO_realty',
    subscriptionId: 'sub_DEMO_realty',
    periodStart: '2026-12-01T00:00:00.000Z',
    periodEnd: '2027-01-01T00:00:00.000Z',
    observedAt: new Date().toISOString(),
    recordedAt: new Date().toISOString(),
    ...over,
  }
}

const records: unknown[] = []
function record(row: unknown) {
  records.push(row)
  fs.writeFileSync(FILE, JSON.stringify(records, null, 2), 'utf8')
}

async function openBilling(page: Page) {
  await page.goto('/app/billing')
  await streamed(page)
}

async function invite(page: Page, email: string) {
  await page.goto('/app/team')
  await streamed(page)
  const form = page.getByTestId('invite').filter({ visible: true })
  await form.getByLabel('Email address').fill(email)
  await page.getByRole('button', { name: 'Send invitation' }).click()
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(() => {
  fs.rmSync(FILE, { force: true })
})

test.afterAll(() => {
  fs.rmSync(FILE, { force: true })
})

test('with nothing on record, billing reads as before and invitations are not limited', async ({ page }) => {
  await signInAs(page, 'owner')
  await openBilling(page)
  await expect(page.getByTestId('billing-demo')).toBeVisible()
  await expect(page.getByTestId('subscription')).toHaveCount(0)
  await expect(page.getByTestId('checkout-brokerage')).toBeVisible()
  expect(await page.locator('#main-content').innerText()).not.toMatch(/AED\s*\d/)
  await invite(page, 'demo.first@example.test')
  await expect(page.getByText('Invitation sent').first()).toBeVisible()
})

test('a live subscription shows its plan, status, seats and the managed service', async ({ page }) => {
  record(subscription('evt_demo_e2e_1', { status: 'active', quantity: 40, planId: 'brokerage_managed', managedService: true }))
  await signInAs(page, 'owner')
  await openBilling(page)
  const card = page.getByTestId('current-plan')
  await expect(card).toContainText('Brokerage with managed service')
  await expect(page.getByTestId('subscription')).toContainText('Active')
  await expect(page.getByTestId('seats')).toHaveText(/^Seats taken: \d+ of 40$/)
  await expect(page.getByTestId('managed-service')).toBeVisible()
  await expect(card).toContainText('This period ends on')
  /* A live plan changes in the portal, not by a second checkout. */
  await expect(page.getByTestId('checkout-brokerage')).toHaveCount(0)
  await expect(page.getByText('To change your plan or seats, open the payment portal.').first()).toBeVisible()
  expect(await page.locator('#main-content').innerText()).not.toMatch(/AED\s*\d/)
})

test('once every seat is taken, the owner cannot invite and is told why', async ({ page }) => {
  await signInAs(page, 'owner')
  await openBilling(page)
  const used = Number(/Seats taken: (\d+) of/.exec(await page.getByTestId('seats').innerText())?.[1])
  expect(used).toBeGreaterThan(0)
  record(subscription('evt_demo_e2e_2', { status: 'active', quantity: used, planId: 'brokerage', managedService: false }))
  await openBilling(page)
  await expect(page.getByTestId('seats')).toHaveText(`Seats taken: ${String(used)} of ${String(used)}`)
  await expect(page.getByTestId('managed-service')).toHaveCount(0)

  await invite(page, 'demo.second@example.test')
  await expect(page.getByTestId('form-error').first()).toContainText('Every seat on your plan is taken')
})

test('an ended plan says so, and nobody new can join', async ({ page }) => {
  record(subscription('evt_demo_e2e_3', { status: 'canceled', quantity: 40, planId: 'brokerage', managedService: false }))
  await signInAs(page, 'owner')
  await openBilling(page)
  await expect(page.getByTestId('subscription')).toContainText('Ended')
  await expect(page.getByTestId('subscription')).toHaveAttribute('data-status', 'canceled')
  await expect(page.getByTestId('checkout-brokerage')).toBeVisible()
  await invite(page, 'demo.third@example.test')
  await expect(page.getByTestId('form-error').first()).toContainText('Your plan has ended')
})

test('billing with a live plan fits a 390px phone and a 1440px screen without sideways scrolling', async ({ page }) => {
  record(subscription('evt_demo_e2e_4', { status: 'active', quantity: 40, planId: 'brokerage_managed', managedService: true }))
  await signInAs(page, 'owner')
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await openBilling(page)
    await expect(page.getByTestId('subscription')).toContainText('Active')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, `billing at ${String(width)}px`).toBeLessThanOrEqual(0)
    /* The status pill sits at its own width, not stretched across the card. */
    const status = page.getByTestId('subscription')
    const card = await status.boundingBox()
    const pill = await status.locator(':scope > *').first().boundingBox()
    expect(pill?.width ?? 0).toBeLessThan((card?.width ?? 0) / 2)
    if (process.env['E2E_SHOTS_DIR']) await page.screenshot({ path: path.join(process.env['E2E_SHOTS_DIR'], `billing-${String(width)}.png`), fullPage: true })
  }
})

/* Billing hardening pass (10 December 2026). */

const SHOTS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'billing-hardening')

async function shoot(page: Page, name: string, width: number) {
  if (process.env['E2E_SHOTS'] !== '1') return
  fs.mkdirSync(SHOTS, { recursive: true })
  const file = path.join(SHOTS, `${name}-${String(width)}.png`)
  await page.screenshot({ path: file, fullPage: true })
  expect(fs.statSync(file).size, file).toBeLessThan(1.5 * 1024 * 1024)
}

test.describe('hardening', () => {
  test.use({ deviceScaleFactor: 2 })

  test('with payments not connected there is no portal button, a sentence instead', async ({ page }) => {
    fs.rmSync(FILE, { force: true })
    records.length = 0
    await signInAs(page, 'owner')
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 })
      await openBilling(page)
      await expect(page.getByTestId('open-portal')).toHaveCount(0)
      await expect(page.getByTestId('portal-closed')).toHaveText('The payment portal opens once payments are connected.')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `billing at ${String(width)}px`).toBeLessThanOrEqual(0)
      await shoot(page, 'billing-portal-closed', width)
    }
  })

  test('the sign-up name field follows the kind of organisation chosen', async ({ page }) => {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 })
      await page.goto('/sign-up')
      await streamed(page)
      const form = page.getByTestId('sign-up-form')
      await expect(form.getByLabel('Brokerage name')).toBeVisible()
      await form.getByRole('radio', { name: /A property developer/ }).click()
      await expect(form.getByLabel('Developer name')).toBeVisible()
      await expect(form.getByLabel('Brokerage name')).toHaveCount(0)
      await expect(form).toContainText('The name buyers and brokerages know you by')
      await form.getByRole('button', { name: 'Create organisation' }).click()
      await expect(form).toContainText('Enter the developer name.')
      await shoot(page, 'sign-up-developer', width)
      await form.getByRole('radio', { name: /A real estate brokerage/ }).click()
      await expect(form.getByLabel('Brokerage name')).toBeVisible()
      await expect(form).toContainText('Enter the brokerage name.')
    }
  })

  test('the pricing page shows each plan with its amount, "Price not set" while none is set', async ({ page }) => {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 })
      await page.goto('/pricing')
      await streamed(page)
      const prices = page.locator('.ed-pr-price')
      await expect(prices).toHaveCount(3)
      await expect(prices.first()).toHaveText(/Price not set/)
      expect(await page.locator('.ed-pr-plans').innerText()).not.toMatch(/AED\s*\d/)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `pricing at ${String(width)}px`).toBeLessThanOrEqual(0)
      await page.locator('#pr-plans').scrollIntoViewIfNeeded()
      /* A key screen with the plans in view, the site header included, and the plans alone as `pricing-plans-detail` (polish pass; e2e/key-screen.ts). */
      if (process.env['E2E_SHOTS'] === '1') await keyScreenWithDetail(page.locator('.ed-pr-plans'), 'billing-hardening', 'pricing-plans', width)
    }
  })
})
