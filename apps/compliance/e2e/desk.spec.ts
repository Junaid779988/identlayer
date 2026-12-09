/**
 * The managed service desk (M9), through the running app.
 *
 * It runs on its own server, port and data directory, with the desk demo
 * seed (the managed officer is named for Demo Estates and only assists at
 * Demo Realty):
 *
 *   NEXT_DIST_DIR=.next-desk node_modules/.bin/next build
 *   E2E_PORT=3113 E2E_DATA_NAME=desk-e2e NEXT_DIST_DIR=.next-desk \
 *   E2E_SERVER_COMMAND='IDENTLAYER_SEED_DESK_DEMO=1 node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3113' \
 *   node_modules/.bin/playwright test --project=desk
 *
 * Acceptance (M9):
 *  - A managed officer who is the named officer for one demo client and not
 *    for another sees and opens items only for the first.
 *  - Decisions recorded through the desk carry the managed officer's name.
 *  - A desk staff member who is not an officer for a client cannot open its
 *    console, even with the session cookie written by hand.
 */
import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { signInAs } from './helpers'

const ESTATES = 'org-demo-estates'
const REALTY = 'org-demo-realty'
const OFFICER = 'Fatima Demo'
/* Demo Realty's deals and parties. None of it may reach the managed officer, who only assists there. */
const REALTY_DATA = /Marina Gate|Creek Vista|Palm Court|Harbour Row|Demo Holdings|Demo Buyer (Haddad|Volkov|Lin|Okafor)|Demo Gardens/

function seed(): { deals: Record<string, string> } {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'desk-e2e', 'seed.json')
  return JSON.parse(fs.readFileSync(file, 'utf8')) as ReturnType<typeof seed>
}

/** Signs the person out and keeps every other cookie, so a desk cookie left behind is still sent. */
async function signOut(page: Page) {
  await page.context().clearCookies({ name: 'il_persona' })
}

async function fitsPhone(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'networkidle' })
  await expect(page.locator('#main-content h1').first()).toBeVisible()
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width, `${url} is ${width}px wide`).toBeLessThanOrEqual(390)
}

test('the managed officer sees and opens items only at the client they are named for', async ({ page }) => {
  await signInAs(page, 'managed-officer')

  /* Clients: both are listed, only the named one has a way into its console. */
  const estates = page.locator('[data-testid="clients"] li[data-client="Demo Estates"]')
  const realty = page.locator('[data-testid="clients"] li[data-client="Demo Realty"]')
  await expect(estates).toContainText('Named officer')
  await expect(realty).toContainText('Assisting')
  await expect(estates.getByTestId('open-console')).toHaveCount(1)
  await expect(realty.getByTestId('open-console')).toHaveCount(0)
  await expect(realty).toContainText('Opens to the named officer')
  await expect(estates.getByTestId('service-target')).toHaveText(/Not set/)

  /* The cross-client queue: items from Demo Estates only, ordered by deadline, Demo Realty counted and never listed. */
  await page.goto('/desk/queue', { waitUntil: 'networkidle' })
  const rows = page.locator('[data-testid="desk-queue"] > li')
  await expect(rows.first()).toBeVisible()
  const clients = await rows.evaluateAll((items) => items.map((item) => item.getAttribute('data-client')))
  expect(clients.length).toBeGreaterThan(0)
  expect(new Set(clients)).toEqual(new Set(['Demo Estates']))
  const rank = { without_delay: 0, due: 1, not_confirmed: 2, none: 3 } as Record<string, number>
  const kinds = await rows.evaluateAll((items) => items.map((item) => item.getAttribute('data-deadline-kind') ?? ''))
  const ranks = kinds.map((kind) => rank[kind] ?? 9)
  expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
  await expect(page.getByTestId('assisted-count')).toContainText('one more client')
  const html = await (await page.request.get('/desk/queue')).text()
  expect(html).not.toMatch(REALTY_DATA)

  /* Opening an item takes the officer into Demo Estates' console, named in the banner, with the way back. */
  await rows.first().getByTestId('open-item').getByRole('button').click()
  await page.waitForURL(/\/desk\/console(\/|$)/)
  const banner = page.getByTestId('client-banner')
  await expect(banner).toContainText('You are working in Demo Estates')
  await expect(banner).toContainText(OFFICER)
  expect(page.url()).not.toContain(ESTATES)

  await banner.getByRole('button', { name: 'Back to the desk' }).click()
  await page.waitForURL('**/desk/queue')
  await page.goto('/desk/console', { waitUntil: 'networkidle' })
  await expect(page.getByTestId('console-none')).toBeVisible()
  await expect(page.getByTestId('client-banner')).toHaveCount(0)
})

test('a decision recorded through the desk carries the managed officer name', async ({ page }) => {
  await signInAs(page, 'managed-officer')
  await page.locator('[data-testid="clients"] li[data-client="Demo Estates"]').getByTestId('open-console').getByRole('button').click()
  await page.waitForURL('**/desk/console')
  await expect(page.getByTestId('desk-console')).toBeVisible()
  await expect(page.getByTestId('console-target')).toContainText('Not set')

  /* From the queue item (the cash payment report) to its deal, and a decision on it. */
  await page.locator('[data-testid="console-queue"] [data-kind="report"]').first().getByRole('link').click()
  await page.waitForURL('**/desk/console/reports/**')
  await expect(page.getByTestId('client-banner')).toContainText('Demo Estates')
  await page.getByRole('link', { name: 'Open the deal' }).click()
  await page.waitForURL('**/desk/console/decisions/**')
  const form = page.getByTestId('decision-form')
  await form.getByLabel('Put on hold').check()
  await form.getByLabel('Reason').fill('Demo reason: waiting for the buyer to finish their checks.')
  await page.getByRole('button', { name: 'Record decision' }).click()
  await expect(page.getByText('Decision recorded').first()).toBeVisible()
  await expect(page.getByTestId('decision-history')).toContainText(OFFICER)
  await expect(page.getByTestId('decision-history')).toContainText('Put on hold')

  /* The desk's own record names the officer and the client. */
  await page.goto('/desk/console', { waitUntil: 'networkidle' })
  const activity = page.getByTestId('desk-activity')
  await expect(activity).toContainText('Recorded a decision')
  await expect(activity).toContainText(OFFICER)
  await page.goto(`/desk/clients/${ESTATES}`, { waitUntil: 'networkidle' })
  await expect(page.getByTestId('desk-activity')).toContainText('Recorded a decision')
  await expect(page.getByTestId('desk-activity')).toContainText(OFFICER)
})

test('a desk officer who is not the named officer for a client cannot open its console', async ({ page, context }) => {
  await signInAs(page, 'managed-officer')
  await page.goto(`/desk/clients/${REALTY}`, { waitUntil: 'networkidle' })
  await expect(page.getByTestId('console-entry-closed')).toBeVisible()
  await expect(page.getByTestId('open-console')).toHaveCount(0)
  await expect(page.getByTestId('desk-client-queue-closed')).toBeVisible()

  /* The session cookie written by hand names Demo Realty. It opens nothing. */
  const deal = seed().deals['highRisk'] ?? ''
  expect(deal).not.toBe('')
  await context.addCookies([{ name: 'il_desk_client', value: `user-demo-managed-officer|${REALTY}`, domain: 'localhost', path: '/desk' }])
  for (const url of ['/desk/console', '/desk/console/reused', `/desk/console/decisions/${deal}`]) {
    await page.goto(url, { waitUntil: 'networkidle' })
    await expect(page.getByTestId('console-closed')).toBeVisible()
    await expect(page.getByTestId('client-banner')).toHaveCount(0)
    expect(await (await page.request.get(url)).text(), url).not.toMatch(REALTY_DATA)
  }

  /* A cookie made for someone else is ignored. */
  await context.addCookies([{ name: 'il_desk_client', value: `user-demo-someone-else|${ESTATES}`, domain: 'localhost', path: '/desk' }])
  await page.goto('/desk/console', { waitUntil: 'networkidle' })
  await expect(page.getByTestId('console-none')).toBeVisible()

  /* People outside the desk get nothing from the client console, whatever the cookie says. */
  await context.addCookies([{ name: 'il_desk_client', value: `user-demo-managed-officer|${ESTATES}`, domain: 'localhost', path: '/desk' }])
  for (const persona of ['officer', 'deputy', 'owner', 'agent', 'viewer', 'developer-owner', 'platform-admin'] as const) {
    await signOut(page)
    await signInAs(page, persona)
    for (const url of ['/desk', '/desk/console', '/desk/console/reused', `/desk/console/decisions/${seed().deals['estates'] ?? ''}`, '/desk/queue', `/desk/clients/${ESTATES}`]) {
      const body = await (await page.request.get(url)).text()
      expect(body, `${persona} ${url}`).not.toMatch(/data-testid="client-banner"|Demo Bay|Demo Buyer Estates|Report to prepare|Recorded through the desk/)
    }
  }
})

test('the desk fits a 390px phone and the queue is reachable by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signInAs(page, 'managed-officer')
  await fitsPhone(page, '/desk')
  await fitsPhone(page, '/desk/queue')
  await fitsPhone(page, `/desk/clients/${ESTATES}`)

  /* Keyboard only: Tab to the first "Open" and press Enter. Focus is visible on the way. */
  await page.goto('/desk/queue', { waitUntil: 'networkidle' })
  const target = page.locator('[data-testid="desk-queue"] [data-testid="open-item"] button').first()
  let reached = false
  for (let step = 0; step < 60 && !reached; step += 1) {
    await page.keyboard.press('Tab')
    reached = await target.evaluate((element) => element === document.activeElement)
  }
  expect(reached).toBe(true)
  const outline = await target.evaluate((element) => getComputedStyle(element).outlineStyle)
  expect(outline).not.toBe('none')
  await page.keyboard.press('Enter')
  await page.waitForURL(/\/desk\/console(\/|$)/)
  await expect(page.getByTestId('client-banner')).toBeVisible()
  await fitsPhone(page, page.url().replace(/^https?:\/\/[^/]+/, ''))
  await fitsPhone(page, '/desk/console')
})
