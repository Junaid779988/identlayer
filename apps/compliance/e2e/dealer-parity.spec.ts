/**
 * Dealer pass (10 December 2026): console parity for the dealer officer.
 *
 * 1. Every console page a dealer officer can reach (each page.tsx under
 *    src/app/console, read from the file tree, with the fixture's records or a
 *    made-up id for the dynamic parts) is drawn with the dealer officer rail,
 *    and its rail holds no brokerage-only link (config/nav.ts
 *    BROKERAGE_ONLY_HREFS), at 390 (menu sheet) and 1440 (rail).
 * 2. The match review's back link returns to the file the officer came from,
 *    and a foreign or external `from` is ignored (config/return-paths.ts).
 * 3. At 390 and 1440: open a match from the dealer customer file, record a
 *    call, come back to the customer file by the back link; the rail stays the
 *    dealer rail throughout.
 *
 * It runs on its own server, with the matches pass fixture on top of the seed:
 *
 *   NEXT_DIST_DIR=.next-dealer node_modules/.bin/next build
 *   E2E_PORT=3382 E2E_DATA_NAME=dealer-e2e NEXT_DIST_DIR=.next-dealer \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/dealer-match-fixtures.ts && node_modules/.bin/next start -p 3382' \
 *   node_modules/.bin/playwright test --project=dealer-parity
 *
 * With MATCH_REVIEW_SHOTS=1 it saves the match review opened from the customer
 * file to docs/screens/dpms/match-review at 390 and 1440, device scale factor
 * 2, each under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test'
import { CONSOLE_ROUTES, type ConsoleRoute } from '../src/config/console-sector'
import { BROKERAGE_ONLY_HREFS, DEALER_NAV } from '../src/config/nav'
import { signInAs, streamed } from './helpers'
import { SCREENS } from './key-screen'

const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env['MATCH_REVIEW_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const
const MAX_BYTES = 1.5 * 1024 * 1024

interface Fixtures {
  listEntryReference: string
  customer: { customerId: string; customerName: string; ownerId: string; ownerName: string }
  supplier: { supplierId: string; supplierName: string; ownerId: string; ownerName: string }
}

function fixtures(): Fixtures {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e', 'dealer-match-fixtures.json')
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Fixtures
}

const DEALER_HREFS = DEALER_NAV.officer.flatMap((group) => group.items.map((item) => item.href as string))
const reviewPath = (partyId: string, reference: string): string => `/console/matches/${encodeURIComponent(partyId)}/${encodeURIComponent(reference)}`

async function signedIn(browser: Browser, width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, 'dealer-officer')
  return { context, page }
}

/** Whether a console address sends a dealer officer to their own page (config/console-sector.ts CONSOLE_ROUTES, sector pass). */
function sendsAway(address: string): boolean {
  const pathname = address.split('?')[0] ?? address
  return (Object.keys(CONSOLE_ROUTES) as ConsoleRoute[]).some(
    (route) => CONSOLE_ROUTES[route].dealer !== 'shared' && new RegExp(`^${route.replace(/\[\.\.\.[A-Za-z]+\]/g, '.+').replace(/\[[A-Za-z]+\]/g, '[^/]+')}$`).test(pathname),
  )
}

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
  /* A page closed to dealers answers inside the stream (after the loading skeleton), so the move to the dealer page is the client's: wait for it (sector pass). */
  if (sendsAway(address)) await page.waitForURL((url) => url.pathname.startsWith('/dealer/officer'))
  await streamed(page)
}

/** The rail on this page is the dealer officer's: its links are the dealer officer rail's, with "Queue" and "Match review", and none is brokerage-only. At 390 the rail is read from the menu sheet as well. */
async function expectDealerRail(page: Page, where: string): Promise<void> {
  const read = async (selector: string): Promise<string[]> => page.locator(selector).evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))
  const rail = await read('nav[data-rail-nav] a')
  baseExpect(rail, where).toContain('/dealer/officer')
  baseExpect(rail, where).toContain('/console/matches')
  for (const href of rail) {
    baseExpect(DEALER_HREFS, `${where}: ${href}`).toContain(href)
    baseExpect(BROKERAGE_ONLY_HREFS, `${where}: ${href}`).not.toContain(href)
  }
  if ((page.viewportSize()?.width ?? 1440) < 600) {
    await page.getByRole('button', { name: 'Open menu' }).click()
    const sheet = page.getByRole('dialog')
    await expect(sheet.getByRole('link', { name: 'Match review' })).toBeVisible()
    const inSheet = await read('[role="dialog"] nav a')
    baseExpect(inSheet.sort(), where).toEqual([...rail].sort())
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
  } else {
    await expect(page.locator('nav[data-rail-nav]').getByRole('link', { name: 'Match review' })).toBeVisible()
  }
}

/** Every console page, from the file tree, with its dynamic parts filled in. */
function consoleRoutes(f: Fixtures): string[] {
  const root = path.resolve(import.meta.dirname, '..', 'src', 'app', 'console')
  const fill: Record<string, string> = {
    '[partyId]': f.customer.ownerId,
    '[reference]': f.listEntryReference,
    '[id]': f.customer.customerId,
    '[dealId]': 'demo-not-a-sale',
    '[topic]': 'demo-not-a-topic',
    '[version]': '1',
    '[courseId]': 'demo-not-a-course',
    '[...rest]': 'demo-not-a-page',
  }
  const walk = (dir: string, segments: string[]): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      if (entry.isDirectory()) {
        const name = entry.name
        /* Route handlers (documents, PDFs) draw no rail: only folders that hold a page somewhere beneath are walked. */
        const holdsPage = (dir: string): boolean => fs.readdirSync(dir, { withFileTypes: true }).some((child) => (child.isDirectory() ? holdsPage(path.join(dir, child.name)) : child.name === 'page.tsx'))
        if (!holdsPage(path.join(dir, name))) return []
        const next = /^\(.*\)$/.test(name) ? segments : [...segments, fill[name] ?? name]
        if (/^\[/.test(name) && fill[name] === undefined) throw new Error(`No value for ${name}`)
        return walk(path.join(dir, name), next)
      }
      return entry.name === 'page.tsx' ? [`/console${segments.map((segment) => `/${encodeURIComponent(segment)}`).join('')}`] : []
    })
  return walk(root, [])
}

test('every console page a dealer officer reaches has the dealer officer rail and no brokerage-only link', async ({ browser }) => {
  const f = fixtures()
  const routes = consoleRoutes(f)
  baseExpect(routes.length).toBeGreaterThanOrEqual(22)
  baseExpect(routes).toContain('/console/matches')
  baseExpect(routes).toContain(reviewPath(f.customer.ownerId, f.listEntryReference))
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)
    for (const route of [...routes, `${reviewPath(f.customer.customerId, f.listEntryReference)}?from=${encodeURIComponent(`/dealer/officer/customers/${f.customer.customerId}`)}`]) {
      await open(page, route)
      await expectDealerRail(page, `${route} at ${width}`)
    }
    await context.close()
  }
})

test('the match review goes back to the file it was opened from, and ignores a foreign or external return path', async ({ browser }) => {
  const f = fixtures()
  const { context, page } = await signedIn(browser, 1440)
  const review = reviewPath(f.supplier.ownerId, f.listEntryReference)
  const back = page.locator('#main-content a').filter({ hasText: /^Back to / }).first()

  /* From the supplier file: back to that file. */
  await open(page, `/dealer/officer/suppliers/${f.supplier.supplierId}`)
  const link = page.getByTestId('supplier-matches').locator(`[data-testid="dealer-match"][data-party="${f.supplier.ownerId}"]`).getByRole('link')
  await expect(link).toHaveAttribute('href', `${review}?from=${encodeURIComponent(`/dealer/officer/suppliers/${f.supplier.supplierId}`)}`)
  await link.click()
  await page.waitForURL((url) => url.pathname === review)
  await streamed(page)
  await expect(back).toHaveText('Back to the supplier file')
  await expect(back).toHaveAttribute('href', `/dealer/officer/suppliers/${f.supplier.supplierId}`)

  /* Without `from`, and with anything off the list: back to the match list, and the address given is nowhere in the page. */
  for (const from of [
    null,
    'https://example.com/dealer/officer/customers/x',
    '//example.com/dealer/officer/customers/x',
    '/\\example.com',
    'javascript:alert(1)',
    '/admin',
    '/app/parties/x',
    '/console/parties/x',
    '/dealer/officer/customers/../../admin',
    `/dealer/officer/customers/${f.customer.customerId}?next=https://example.com`,
  ]) {
    await open(page, from === null ? review : `${review}?from=${encodeURIComponent(from)}`)
    await expect(back, String(from)).toHaveText('Back to match review')
    await expect(back, String(from)).toHaveAttribute('href', '/console/matches')
    if (from !== null) await expect(page.locator(`#main-content a[href*="example.com"], #main-content a[href^="javascript"], #main-content a[href="${from}"]`)).toHaveCount(0)
    await expectDealerRail(page, `${String(from)}`)
  }
  await context.close()
})

test('the dealer officer opens a match from the customer file, records a call and comes back, on the dealer rail throughout', async ({ browser }) => {
  const f = fixtures()
  const file = `/dealer/officer/customers/${f.customer.customerId}`
  const review = reviewPath(f.customer.customerId, f.listEntryReference)
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)
    await open(page, file)
    await expectDealerRail(page, `customer file at ${width}`)

    const row = page.getByTestId('customer-matches').locator(`[data-testid="dealer-match"][data-party="${f.customer.customerId}"]`).filter({ hasText: f.listEntryReference })
    await row.getByRole('link').click()
    await page.waitForURL((url) => url.pathname === review && url.searchParams.get('from') === file)
    await streamed(page)
    await expect(page.locator('#main-content h1')).toHaveText(`Match for ${f.customer.customerName}`)
    await expectDealerRail(page, `match review at ${width}`)
    const back = page.locator('#main-content a').filter({ hasText: /^Back to / }).first()
    await expect(back).toHaveText('Back to the customer file')
    await expect(back).toHaveAttribute('href', file)

    if (SHOTS) {
      /* The rail check closed the menu sheet with Escape, which leaves focus on the menu button; the shot is taken without the focus ring. */
      await page.evaluate(() => {
        ;(document.activeElement as HTMLElement | null)?.blur()
        window.scrollTo({ top: 0, behavior: 'instant' })
      })
      await page.waitForTimeout(300)
      const shot = path.join(SCREENS, 'dpms', `match-review-${width}.png`)
      fs.mkdirSync(path.dirname(shot), { recursive: true })
      await page.screenshot({ path: shot })
      baseExpect(fs.statSync(shot).size, shot).toBeLessThan(MAX_BYTES)
    }

    const form = page.getByTestId('match-decision-form')
    await form.getByRole('radio', { name: 'Not the same person' }).click()
    await form.getByLabel('Reason').fill(`Demo reason at ${width}: a different date of birth on the trade licence holder's passport.`)
    await page.getByRole('button', { name: 'Record call' }).click()
    await expect(page.getByText('Call recorded').first()).toBeVisible()
    await streamed(page)
    /* After the call the page is still the review opened from the file, with the same way back. */
    baseExpect(new URL(page.url()).searchParams.get('from')).toBe(file)
    await expect(page.getByTestId('match-history')).toContainText(`Demo reason at ${width}`)
    await expectDealerRail(page, `match review after the call at ${width}`)
    await expect(back).toHaveAttribute('href', file)

    await back.click()
    await page.waitForURL((url) => url.pathname === file)
    await streamed(page)
    await expectDealerRail(page, `customer file after the call at ${width}`)
    await expect(row.locator('[data-match-state="false_positive"]')).toContainText('Not the same person')
    await context.close()
  }
})

/*
 * Review of the dealer pass (10 December 2026). A return path to a dealer file
 * is only a way back for an organisation that works in the dealer workspace:
 * a brokerage officer handed `?from=/dealer/officer/customers/...` keeps the
 * way back to the match list, since no brokerage officer came from a dealer
 * file. And the dealer's review draws "Our record" in the dealer colour
 * (saffron, as on the dealer files), not the real estate one.
 */
test('a brokerage officer ignores a dealer return path, and only the dealer review wears the dealer colour', async ({ browser }) => {
  const f = fixtures()
  const dealerFile = `/dealer/officer/customers/${f.customer.customerId}`
  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
    const page = await context.newPage()
    await signInAs(page, 'officer')
    await open(page, '/console/matches')
    const href = await page.locator('#main-content a[href^="/console/matches/"]').first().getAttribute('href')
    baseExpect(href, 'a brokerage match to open').not.toBeNull()
    const review = (href as string).split('?')[0] as string
    await open(page, `${review}?from=${encodeURIComponent(dealerFile)}`)
    const back = page.locator('#main-content a').filter({ hasText: /^Back to / }).first()
    await expect(back).toHaveText('Back to match review')
    await expect(back).toHaveAttribute('href', '/console/matches')
    await expect(page.locator(`#main-content a[href^="/dealer/"]`)).toHaveCount(0)
    await expect(page.getByTestId('party-record').locator('xpath=..').locator('.bg-lagoon-100')).toHaveCount(1)
    await context.close()

    const dealer = await signedIn(browser, width)
    await open(dealer.page, `${reviewPath(f.customer.customerId, f.listEntryReference)}?from=${encodeURIComponent(dealerFile)}`)
    await expect(dealer.page.getByTestId('party-record').locator('xpath=..').locator('.bg-saffron-100')).toHaveCount(1)
    await expect(dealer.page.getByTestId('party-record').locator('xpath=..').locator('.bg-lagoon-100')).toHaveCount(0)
    await dealer.context.close()
  }
})
