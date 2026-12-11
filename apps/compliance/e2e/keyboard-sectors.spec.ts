/**
 * Checks pass (11 December 2026): the keyboard walk of brief 6.11 ("Full
 * keyboard paths through the console", "Visible focus rings (2px
 * cobalt-500, 2px offset)") beyond the brokerage console, at 1440 and 390.
 * Before, e2e/motion.spec.ts walked the brokerage console only, and at each
 * stop looked at the centre of the focused control alone.
 *
 * Each walk starts at the surface's home, goes by keyboard alone (Tab, Enter)
 * to a record, and then Tabs through every stop on the record to the end of
 * the page. At every stop (e2e/focus-walk.ts): the ring is 2px solid
 * cobalt-500 with a 2px offset; no scrolling ancestor clips it; the whole
 * ring box is inside the window; no fixed or sticky layer (the top bar, a
 * toast) is drawn over any corner, edge or the centre of it; the stops follow
 * the document order; no element sets a positive tabindex.
 *
 *  - Dealer officer: the home, the customers list, the customer file of Demo
 *    Gold and Gems' company customer (with its screening match); then the
 *    suppliers list and the supplier file.
 *  - Provider officer: the officer's list and the corporate services
 *    engagement file (with its client's match).
 *  - Managed desk: the desk home, the client console of Demo Estates opened
 *    from its client card, and a decision on its queue.
 *
 * It runs on its own server, with the desk demo seed and the dealer and
 * sector fixtures:
 *
 *   NEXT_DIST_DIR=.next-checks node_modules/.bin/next build
 *   E2E_PORT=3384 E2E_DATA_NAME=checks-keyboard-e2e NEXT_DIST_DIR=.next-checks \
 *   E2E_SERVER_COMMAND='IDENTLAYER_SEED_DESK_DEMO=1 node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/dealer-match-fixtures.ts && node_modules/.bin/jiti scripts/sector-console-fixtures.ts && node_modules/.bin/next start -p 3384' \
 *   node_modules/.bin/playwright test --project=keyboard-sectors
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { E2E_DATA_DIR } from '../playwright.config'
import { signInAs, streamed, type PersonaId } from './helpers'
import { named, noPositiveTabindex, press, recordShown, tabTo } from './focus-walk'

interface DealerFixtures {
  customer: { customerId: string; customerName: string }
  supplier: { supplierId: string; supplierName: string }
}
interface SectorFixtures {
  csp: { engagementId: string; clientName: string }
}
const read = <T>(name: string): T => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, name), 'utf8')) as T

test.describe.configure({ mode: 'serial' })
test.setTimeout(180_000)

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Signs in, opens the surface's start, and steps past the skip link into the content. */
async function startAt(page: Page, persona: PersonaId, address: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
  await signInAs(page, persona)
  if (new URL(page.url()).pathname !== address) {
    await page.goto(address)
    await streamed(page)
  }
  await noPositiveTabindex(page)
  const skip = await press(page, 'Tab', null)
  expect(skip.name).toBe('Skip to content')
  expect(skip.problems).toEqual([])
  await page.keyboard.press('Enter')
  await forget(page)
}

async function forget(page: Page): Promise<void> {
  await page.evaluate(() => delete (window as unknown as { __lastStop?: Element }).__lastStop)
}

/** Tabs to the opener, presses Enter, and waits for the record. */
async function open(page: Page, what: string, name: RegExp, address: RegExp, limit = 120): Promise<void> {
  await tabTo(page, what, named(name), limit)
  await page.keyboard.press('Enter')
  await page.waitForURL(address)
  await recordShown(page)
  await noPositiveTabindex(page)
  await forget(page)
}

/** Every stop from the top of the content to the end of the page has its whole ring in view. Returns how many stops. */
async function everyStop(page: Page, where: string): Promise<number> {
  let stops = 0
  for (let presses = 0; presses < 200; presses += 1) {
    const stop = await press(page, 'Tab', null)
    if (stop.tag === 'BODY' || stop.tag === 'NEXTJS-PORTAL') break
    expect(stop.after, `tab order goes back up the page at "${stop.name}" on ${where}`).toBe(true)
    expect(stop.problems, `focus ring on "${stop.tag} ${stop.name}" on ${where}`).toEqual([])
    stops += 1
  }
  /*
   * Review of the checks pass: and back up the page by Shift+Tab, as far as
   * the walk went down. Shift+Tab scrolls a control to the top edge, where
   * the sticky top bar sits below md; Tab alone never puts a ring there.
   */
  await forget(page)
  for (let presses = 0; presses < stops; presses += 1) {
    const stop = await press(page, 'Shift+Tab', { handle: null })
    if (stop.tag === 'BODY') break
    expect(stop.after, `Shift+Tab order goes down the page at "${stop.name}" on ${where}`).toBe(true)
    expect(stop.problems, `focus ring on "${stop.tag} ${stop.name}" going back up ${where}`).toEqual([])
  }
  return stops
}

for (const width of [1440, 390] as const) {
  test(`dealer officer: a keyboard alone reaches the customer and supplier files, and every ring there is whole, at ${width}`, async ({ page }) => {
    const { customer, supplier } = read<DealerFixtures>('dealer-match-fixtures.json')
    await startAt(page, 'dealer-officer', '/dealer/officer/customers', width)
    await open(page, 'the customer in the officer list', new RegExp(escape(customer.customerName)), new RegExp(`/dealer/officer/customers/${customer.customerId}`))
    await expect(page.getByRole('heading', { level: 1 })).toContainText(customer.customerName)
    expect(await everyStop(page, 'the dealer customer file')).toBeGreaterThan(3)

    await page.goto('/dealer/officer/suppliers')
    await streamed(page)
    await forget(page)
    await open(page, 'the supplier in the officer list', new RegExp(escape(supplier.supplierName)), new RegExp(`/dealer/officer/suppliers/${supplier.supplierId}`))
    await expect(page.getByRole('heading', { level: 1 })).toContainText(supplier.supplierName)
    expect(await everyStop(page, 'the dealer supplier file')).toBeGreaterThan(3)
  })

  test(`provider officer: a keyboard alone reaches the engagement file, and every ring there is whole, at ${width}`, async ({ page }) => {
    const { csp } = read<SectorFixtures>('sector-console-fixtures.json')
    await startAt(page, 'csp-officer', '/provider/officer', width)
    await open(page, 'the engagement in the officer list', new RegExp(escape(csp.clientName)), new RegExp(`/provider/officer/${csp.engagementId}`))
    expect(await everyStop(page, 'the provider officer file')).toBeGreaterThan(3)
  })

  test(`managed desk: a keyboard alone opens a client console and a decision on it, and every ring there is whole, at ${width}`, async ({ page }) => {
    await startAt(page, 'managed-officer', '/desk', width)
    await tabTo(page, "Demo Estates' client console", (stop) => stop.tag === 'BUTTON' && /console/i.test(stop.name), 120)
    await page.keyboard.press('Enter')
    await page.waitForURL((url) => url.pathname === '/desk/console')
    await recordShown(page)
    await noPositiveTabindex(page)
    await forget(page)
    await open(page, 'a decision on the client queue', /waiting for your decision|on hold/i, /\/desk\/console\/decisions\//, 160)
    expect(await everyStop(page, 'the desk client deal page')).toBeGreaterThan(3)
  })
}
