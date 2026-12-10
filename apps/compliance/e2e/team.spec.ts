/**
 * Team invitations, the open checkout and unmatched billing events (team
 * pass), through the running app in local mode:
 *
 *   - the owner invites someone; the invitation is listed as waiting and its
 *     email holds a single-use link (/invite/<token>);
 *   - a new person joins from the link with the invited address and lands in
 *     the workspace as an agent; the link then reads as used;
 *   - a second invitation is withdrawn: its row says so and its link stops;
 *   - joining with another address is refused, in the page's own words;
 *   - the billing page shows an open checkout and offers to cancel it;
 *   - the platform team lists Stripe events that named no organisation;
 *   - team polish pass: "Resend" asks for the address again and sends a new
 *     link, the old one then reads as withdrawn; a deal started with every
 *     payment method ticked shows them on the agent's deal page, and the
 *     officer's decision screen says plainly that no method is excluded.
 *
 * Seats under concurrency, the database locks and Stripe calls are covered by
 * the unit and database tests (packages/core/src/platform/invitations.test.ts,
 * packages/db/src/invitations.test.ts, supabase/tests/99_team_invitations_and_states.sql).
 *
 *   E2E_PORT=3381 E2E_DATA_NAME=team-e2e NEXT_DIST_DIR=.next-team \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3381' \
 *   node_modules/.bin/playwright test --project=team
 *
 * With TEAM_SHOTS=1 it also saves the screens to docs/screens/team at 390 and
 * 1440, device scale factor 2, each under 1.5 MB (the deal page with its
 * expected methods to docs/screens/workspace, the officer's note to
 * docs/screens/console).
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { E2E_DATA_DIR } from '../playwright.config'
import { signInAs, streamed } from './helpers'

const SHOTS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'team')
const MAX_BYTES = 1.5 * 1024 * 1024
const BILLING = path.join(E2E_DATA_DIR, 'billing.json')

/** The invitation link in the newest email to `to`, from the run's outbox. */
function inviteLink(to: string): string {
  const outbox = JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'outbox.json'), 'utf8')) as Array<{ to: string | string[]; text?: string; html?: string }>
  const mail = outbox.filter((item) => (Array.isArray(item.to) ? item.to : [item.to]).includes(to)).at(-1)
  const found = /\/invite\/([A-Za-z0-9_-]{43})/.exec(mail?.text ?? '')
  if (found === null) throw new Error(`No invitation link was sent to ${to}`)
  return `/invite/${found[1]}`
}

async function invite(page: Page, email: string, role: 'Agent' | 'Viewer' = 'Agent') {
  await page.goto('/app/team')
  await streamed(page)
  const form = page.getByTestId('invite').filter({ visible: true })
  await form.getByLabel('Email address').fill(email)
  await form.getByLabel(role, { exact: true }).check()
  await page.getByRole('button', { name: 'Send invitation' }).click()
  await expect(page.getByText('Invitation sent').first()).toBeVisible()
}

async function shot(browser: Browser, route: string, name: string, setUp?: (page: Page) => Promise<void>, options: { folder?: string; open?: (page: Page) => Promise<void> } = {}) {
  if (process.env['TEAM_SHOTS'] !== '1') return
  const folder = options.folder === undefined ? SHOTS : path.resolve(SHOTS, '..', options.folder)
  fs.mkdirSync(folder, { recursive: true })
  for (const width of [390, 1440] as const) {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    if (setUp !== undefined) await setUp(page)
    await page.goto(route)
    await streamed(page)
    await expect(page.locator('h1').first()).toBeVisible()
    if (options.open !== undefined) await options.open(page)
    const file = path.join(folder, `${name}-${width}.png`)
    await page.screenshot({ path: file, fullPage: true })
    expect(fs.statSync(file).size, `${file} is under 1.5 MB`).toBeLessThan(MAX_BYTES)
    await context.close()
  }
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(() => {
  fs.mkdirSync(SHOTS, { recursive: true })
  fs.rmSync(BILLING, { force: true })
})

test.afterAll(() => {
  fs.rmSync(BILLING, { force: true })
})

test('an invitation becomes a membership, once, for the invited address', async ({ page, browser }) => {
  await signInAs(page, 'owner')
  await invite(page, 'demo.joiner@example.test')
  const row = page.getByTestId('invitation').first()
  await expect(row).toHaveAttribute('data-state', 'pending')
  await expect(row).toContainText('Waiting')
  const link = inviteLink('demo.joiner@example.test')

  /* The invitation page, signed out. */
  const visitor = await browser.newContext()
  const guest = await visitor.newPage()
  await guest.goto(link)
  await streamed(guest)
  await expect(guest.getByRole('heading', { name: 'Join Demo Realty' })).toBeVisible()
  await expect(guest.getByTestId('invite-page')).toContainText('as an agent')
  await expect(guest.getByTestId('invite-page')).not.toContainText('demo.joiner@example.test')
  await shot(browser, link, 'invite-join')

  /* Another address is refused, with the reason in words. */
  await guest.getByLabel('Your full name').fill('Demo Wrong Person')
  await guest.getByLabel('Work email').fill('demo.someone.else@example.test')
  await guest.getByRole('button', { name: 'Join the team' }).click()
  await expect(guest.getByText('It was sent to another email address.')).toBeVisible()

  /* The invited address joins and lands in the workspace. */
  await guest.getByLabel('Work email').fill('demo.joiner@example.test')
  await guest.getByLabel('Your full name').fill('Demo Joiner')
  await guest.getByRole('button', { name: 'Join the team' }).click()
  await guest.waitForURL((url) => url.pathname === '/app')
  await streamed(guest)
  await expect(guest.locator('#main-content h1')).toBeVisible()

  /* The link works once. */
  await guest.goto(link)
  await streamed(guest)
  await expect(guest.getByTestId('invite-closed')).toHaveAttribute('data-state', 'accepted')
  await visitor.close()

  await page.goto('/app/team')
  await streamed(page)
  await expect(page.getByTestId('invitation').filter({ hasText: 'Accepted' })).toHaveCount(1)
  await expect(page.locator('#main-content')).toContainText('Demo Joiner')
})

test('a withdrawn invitation stops working and its link says so', async ({ page, browser }) => {
  await signInAs(page, 'owner')
  await invite(page, 'demo.withdrawn@example.test', 'Viewer')
  const link = inviteLink('demo.withdrawn@example.test')
  const waiting = page.getByTestId('invitation').filter({ hasText: 'Waiting' }).first()
  await waiting.getByRole('button', { name: 'Withdraw' }).click()
  await expect(page.getByText('Invitation withdrawn.').first()).toBeVisible()
  await expect(page.getByTestId('invitation').filter({ hasText: 'Withdrawn' })).toHaveCount(1)
  await shot(browser, '/app/team', 'team-invitations', (p) => signInAs(p, 'owner'))

  const visitor = await browser.newContext()
  const guest = await visitor.newPage()
  await guest.goto(link)
  await streamed(guest)
  await expect(guest.getByTestId('invite-closed')).toHaveAttribute('data-state', 'withdrawn')
  await expect(guest.getByRole('heading', { name: 'This invitation was withdrawn' })).toBeVisible()
  await visitor.close()
  await shot(browser, link, 'invite-withdrawn')

  await page.goto('/invite/not-a-token')
  await streamed(page)
  await expect(page.getByTestId('invite-closed')).toHaveAttribute('data-state', 'not_found')
})

test('an open checkout is shown with a way to cancel it', async ({ page, browser }) => {
  const now = Date.now()
  fs.writeFileSync(
    BILLING,
    JSON.stringify(
      [
        {
          kind: 'checkout_started',
          id: 'DEMO-checkout-1',
          orgId: 'org-demo-realty',
          sourceId: 'checkout:org-demo-realty:DEMO-1',
          customerId: null,
          planId: 'brokerage',
          quantity: 3,
          expiresAt: new Date(now + 30 * 60_000).toISOString(),
          recordedAt: new Date(now).toISOString(),
        },
        {
          kind: 'webhook_unmatched',
          id: 'DEMO-unmatched-1',
          orgId: 'org-demo-platform',
          sourceId: 'unmatched:evt_DEMO_unmatched_1',
          eventId: 'evt_DEMO_unmatched_1',
          eventType: 'customer.subscription.updated',
          livemode: false,
          reason: 'unknown_organisation',
          recordedAt: new Date(now).toISOString(),
        },
      ],
      null,
      2,
    ),
    'utf8',
  )
  await signInAs(page, 'owner')
  await page.goto('/app/billing')
  await streamed(page)
  const pending = page.getByTestId('pending-checkout')
  await expect(pending).toContainText('Checkout open')
  await expect(pending.getByRole('button', { name: 'Cancel checkout' })).toBeVisible()
  await shot(browser, '/app/billing', 'billing-open-checkout', (p) => signInAs(p, 'owner'))
})

test('the platform team lists billing events that named no organisation', async ({ page, browser }) => {
  await signInAs(page, 'platform-admin')
  await page.goto('/admin/billing-events')
  await streamed(page)
  await expect(page.getByRole('heading', { name: 'Unmatched billing events' })).toBeVisible()
  const table = page.getByTestId('billing-events')
  await expect(table).toContainText('evt_DEMO_unmatched_1')
  await expect(table).toContainText('Organisation not here')
  await shot(browser, '/admin/billing-events', 'admin-billing-events', (p) => signInAs(p, 'platform-admin'))
})

test('resending an invitation sends a new link and the old one stops working (team polish pass)', async ({ page, browser }) => {
  await signInAs(page, 'owner')
  await invite(page, 'demo.resend@example.test')
  const oldLink = inviteLink('demo.resend@example.test')
  const row = page.getByTestId('invitation').filter({ hasText: 'Waiting' }).first()
  await row.getByText('Resend', { exact: true }).click()
  const form = row.locator('[data-testid^="resend-invitation-"]').first()
  /* The address is kept only as a fingerprint, so it is typed again; another address is refused. */
  await form.getByLabel('Their email address').fill('demo.someone.else@example.test')
  await form.getByRole('button', { name: 'Send a new link' }).click()
  await expect(page.getByText('This is not the address the invitation was sent to.').first()).toBeVisible()
  await form.getByLabel('Their email address').fill('demo.resend@example.test')
  await form.getByRole('button', { name: 'Send a new link' }).click()
  await expect(page.getByText('New link sent. The old link no longer works.').first()).toBeVisible()
  const newLink = inviteLink('demo.resend@example.test')
  expect(newLink).not.toBe(oldLink)

  const visitor = await browser.newContext()
  const guest = await visitor.newPage()
  await guest.goto(oldLink)
  await streamed(guest)
  await expect(guest.getByTestId('invite-closed')).toHaveAttribute('data-state', 'withdrawn')
  await guest.goto(newLink)
  await streamed(guest)
  await expect(guest.getByRole('heading', { name: 'Join Demo Realty' })).toBeVisible()
  await visitor.close()

  await shot(browser, '/app/team', 'team-resend', (p) => signInAs(p, 'owner'), {
    open: async (p) => {
      const waiting = p.getByTestId('invitation').filter({ hasText: 'Waiting' }).first()
      await waiting.getByText('Resend', { exact: true }).click()
      await expect(waiting.getByLabel('Their email address')).toBeVisible()
    },
  })
})

test('every payment method ticked: the agent sees them, the officer is told no method is excluded (team polish pass)', async ({ page, browser }) => {
  await signInAs(page, 'agent')
  await page.goto('/app/deals/new')
  await streamed(page)
  await page.getByRole('combobox', { name: 'Emirate' }).click()
  await page.getByRole('option', { name: 'Dubai' }).click()
  await page.getByLabel('Community or building').fill('Demo Every Method Gardens')
  await page.getByLabel('Unit', { exact: true }).fill('M-6')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByTestId('new-deal-step-title')).toHaveText('Payment')
  await page.getByLabel('Price in AED').fill('1,250,000')
  for (const method of ['Bank transfer', 'Mortgage', 'Cheque', 'Cash', 'Virtual asset', 'Something else']) await page.getByRole('checkbox', { name: method, exact: true }).check()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByTestId('new-deal-step-title')).toHaveText('Parties')
  await page.getByLabel('Full name or company name').fill('Demo Every Method Buyer')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByTestId('new-deal-step-title')).toHaveText('Check and create')
  await page.getByRole('button', { name: 'Create deal' }).click()
  await page.waitForURL((url) => /^\/app\/deals\/[^/]+$/.test(url.pathname) && url.pathname !== '/app/deals/new')
  await streamed(page)
  const dealPath = new URL(page.url()).pathname
  const dealId = dealPath.split('/').at(-1) ?? ''
  await expect(page.getByTestId('expected-methods')).toHaveText('Expected when the deal was started: Bank transfer, Mortgage, Cheque, Cash, Virtual asset, Something else. These cannot be changed.')
  /* The agent never sees the officer's comparison. */
  await expect(page.locator('#main-content')).not.toContainText('no method is excluded')
  await expect(page.locator('#main-content')).not.toContainText('cannot show a change of method')
  await shot(browser, dealPath, 'deal-expected-methods', (p) => signInAs(p, 'agent'), { folder: 'workspace' })

  const officer = await browser.newContext()
  const desk = await officer.newPage()
  await signInAs(desk, 'officer')
  await desk.goto(`/console/decisions/${dealId}`)
  await streamed(desk)
  const methods = desk.getByTestId('payment-methods')
  await expect(methods).toHaveAttribute('data-state', 'no_payments')
  await expect(desk.getByTestId('payment-methods-none-excluded')).toHaveText(
    'Every payment method was ticked as expected when the deal was started, so this comparison cannot show a change of method. Look at the payments themselves.',
  )
  await officer.close()
  await shot(browser, `/console/decisions/${dealId}`, 'decision-methods-none-excluded', (p) => signInAs(p, 'officer'), {
    folder: 'console',
  })
})
