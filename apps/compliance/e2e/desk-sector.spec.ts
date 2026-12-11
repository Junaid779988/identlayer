/**
 * Desk pass (11 December 2026): the desk's client console for a dealer client
 * (Demo Gold and Gems, ae.dpms) and a provider client (Demo Corporate
 * Services, ae.csp), at 390 and 1440.
 *
 * 1. Every /desk/console page (read from config/desk-console-sector.ts, which
 *    a unit test holds to the file tree) either stays, for a page the desk
 *    keeps for the client's sector, with no brokerage word in its body, or
 *    sends the desk officer to the client console's home; the rail holds no
 *    link to a page the desk does not keep for the client.
 * 2. The decision page of the dealer's sale and the party page of the
 *    provider's client read in the sector's nouns: no deal, buyer or seller;
 *    the provider party page offers only its pack's observations and shows
 *    its pack's source of funds checks with their sources.
 * 3. /desk/queue opens a match review with `from=/desk/queue`, and the review's
 *    back link returns there.
 * 4. After the list entry changed, the dealer match needs a new call and the
 *    earlier call is shown as made against the earlier list version; the
 *    provider's call on an unchanged entry stands, named as made against the
 *    earlier version.
 *
 * It runs on its own server, with three fixtures on top of the seed:
 *
 *   NEXT_DIST_DIR=.next-desk-sector node_modules/.bin/next build
 *   E2E_PORT=3382 E2E_DATA_NAME=desk-sector-e2e NEXT_DIST_DIR=.next-desk-sector \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/dealer-match-fixtures.ts && node_modules/.bin/jiti scripts/sector-console-fixtures.ts && node_modules/.bin/jiti scripts/desk-sector-fixtures.ts && node_modules/.bin/next start -p 3382' \
 *   node_modules/.bin/playwright test --project=desk-sector
 *
 * With DESK_SECTOR_SHOTS=1 it saves the dealer decision page, the provider
 * party page and the two match reviews to docs/screens/desk/desk-sector-* at
 * 390 and 1440, device scale factor 2, each under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test'
import { engagementObservations, getSectorPack } from '@identlayer/core'
import { DESK_CONSOLE_ROUTES, type DeskConsoleRoute } from '../src/config/desk-console-sector'
import { signInAs, streamed } from './helpers'
import { SCREENS } from './key-screen'

const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env['DESK_SECTOR_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const
const MAX_BYTES = 1_500_000
const BROKERAGE_NOUNS = /\b(deals?|brokers?|brokerage|buyers?|sellers?|property|properties)\b/i

interface Fixtures {
  dealer: { orgName: string; saleId: string; customerId: string; customerName: string; listEntryReference: string; earlierVersion: string; laterVersion: string }
  csp: { orgName: string; engagementId: string; clientPartyId: string; clientName: string; listEntryReference: string; earlierVersion: string; laterVersion: string }
}

const dataDir = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e')
const fixtures = (): Fixtures => JSON.parse(fs.readFileSync(path.join(dataDir, 'desk-sector-fixtures.json'), 'utf8')) as Fixtures
const reviewPath = (partyId: string, reference: string): string => `/desk/console/matches/${encodeURIComponent(partyId)}/${encodeURIComponent(reference)}`

async function signedIn(browser: Browser, width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, 'managed-officer')
  return { context, page }
}

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

/** "Open console" on a client from the desk's clients page. */
async function openClient(page: Page, name: string): Promise<void> {
  await open(page, '/desk')
  await page.locator(`[data-testid="clients"] li[data-client="${name}"]`).getByTestId('open-console').getByRole('button').click()
  await page.waitForURL((url) => url.pathname === '/desk/console')
  await streamed(page)
}

const mainText = (page: Page): Promise<string> => page.locator('#main-content').innerText()

/** The rail (or the menu sheet at 390) links no client console page the desk sends home for this client. */
async function expectDeskRail(page: Page, kind: 'dealer' | 'provider', where: string): Promise<void> {
  const closed = (Object.keys(DESK_CONSOLE_ROUTES) as DeskConsoleRoute[]).filter((route) => !route.includes('[') && DESK_CONSOLE_ROUTES[route][kind] !== 'shared')
  const read = async (selector: string): Promise<string[]> => page.locator(selector).evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))
  if ((page.viewportSize()?.width ?? 1440) < 600) {
    await page.getByRole('button', { name: 'Open menu' }).click()
    const links = await read('[role="dialog"] nav a')
    baseExpect(links, where).toContain('/desk/console/matches')
    for (const route of closed) baseExpect(links, `${where}: ${route}`).not.toContain(route)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  } else {
    const links = await read('nav[data-rail-nav] a')
    baseExpect(links, where).toContain('/desk/console/matches')
    for (const route of closed) baseExpect(links, `${where}: ${route}`).not.toContain(route)
  }
}

async function walk(browser: Browser, kind: 'dealer' | 'provider', client: string, fill: Record<string, string>): Promise<void> {
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)
    await openClient(page, client)
    for (const route of Object.keys(DESK_CONSOLE_ROUTES) as DeskConsoleRoute[]) {
      const address = route.replace(/\[([A-Za-z]+)\]/g, (_, name: string) => encodeURIComponent(fill[name] ?? 'demo-not-a-record'))
      const decision = DESK_CONSOLE_ROUTES[route][kind]
      await page.goto(address)
      await streamed(page)
      if (decision !== 'shared') await page.waitForURL((url) => url.pathname === '/desk/console')
      await streamed(page)
      const where = `${client} ${address} at ${width}`
      const landed = new URL(page.url()).pathname
      baseExpect(landed, where).toBe(decision === 'shared' ? address : '/desk/console')
      if (decision === 'shared') baseExpect(await mainText(page), where).not.toMatch(BROKERAGE_NOUNS)
      await expectDeskRail(page, kind, where)
    }
    await context.close()
  }
}

test('a dealer client: every desk console page stays in the sector words or goes to the client console home, and the rail keeps only those', async ({ browser }) => {
  const f = fixtures()
  await walk(browser, 'dealer', f.dealer.orgName, { partyId: f.dealer.customerId, reference: f.dealer.listEntryReference, id: f.dealer.customerId, dealId: f.dealer.saleId })
})

test('a provider client: the same, in the engagement words', async ({ browser }) => {
  const f = fixtures()
  await walk(browser, 'provider', f.csp.orgName, { partyId: f.csp.clientPartyId, reference: f.csp.listEntryReference, id: f.csp.clientPartyId, dealId: f.csp.engagementId })
})

test("the dealer sale's decision page and the provider client's party page read in the sector's nouns, the party page offers only the pack's own", async ({ browser }) => {
  const f = fixtures()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)

    await openClient(page, f.dealer.orgName)
    await expect(page.getByTestId('header-new-deal')).toHaveCount(0)
    await open(page, `/desk/console/decisions/${encodeURIComponent(f.dealer.saleId)}`)
    const subtitle = await page.locator('#main-content header p, #main-content h1 + p').first().innerText()
    baseExpect(subtitle).toMatch(/^Sale, /)
    await expect(page.getByTestId('decision-party-card').first()).toContainText(f.dealer.customerName)
    await expect(page.getByTestId('decision-parties')).toContainText('Customer')
    /* The sale's cards are in the dealer colour, never the real estate one. */
    await expect(page.getByTestId('decision-party-card').locator('xpath=..').locator('.bg-saffron-100')).not.toHaveCount(0)
    await expect(page.getByTestId('decision-party-card').locator('xpath=..').locator('.bg-lagoon-100')).toHaveCount(0)
    baseExpect(await mainText(page)).not.toMatch(BROKERAGE_NOUNS)
    /* "Back to decisions" would name a brokerage list the desk sends home: the back link is the client console home. */
    await expect(page.locator('#main-content a').filter({ hasText: /^Back to decisions$/ })).toHaveCount(0)
    await expect(page.locator('#main-content a[href="/desk/console"]').filter({ hasText: 'Console home' }).first()).toBeVisible()
    if (SHOTS) await shot(page, 'desk-sector-dealer-decision', width)

    await openClient(page, f.csp.orgName)
    await open(page, `/desk/console/parties/${encodeURIComponent(f.csp.clientPartyId)}`)
    await expect(page.locator('#main-content h1')).toHaveText(f.csp.clientName)
    baseExpect(await mainText(page)).not.toMatch(BROKERAGE_NOUNS)
    const funds = page.getByTestId('funds-pack-checks')
    await expect(funds.locator('[data-check="source_of_funds"]')).toContainText('Verify the source of funds')
    await expect(funds.locator('[data-check="source_of_funds"]')).toContainText('TC-021')
    const assess = page.getByTestId('assess-risk')
    await expect(assess).toHaveAttribute('data-observations', 'pack')
    await assess.locator('summary').click()
    /* Exactly the corporate services pack's observations, each in its factor's own words; never the real estate "unusually high value". */
    const observations = engagementObservations(getSectorPack('ae.csp'))
    await expect(assess.getByRole('checkbox')).toHaveCount(observations.length)
    for (const item of observations) await expect(assess).toContainText(item.reason)
    await expect(assess).not.toContainText('The value is unusually high')
    await expect(assess).not.toContainText('The deal does not fit')
    await assess.locator('summary').click()
    if (SHOTS) await shot(page, 'desk-sector-provider-party', width)
    await context.close()
  }
})

test('the desk queue opens a match review that returns to the desk queue', async ({ browser }) => {
  const f = fixtures()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)
    await open(page, '/desk/queue')
    const row = page.locator(`[data-testid="desk-queue"] li[data-client="${f.dealer.orgName}"][data-kind="match_review"]`).first()
    await row.getByTestId('open-item').getByRole('button').click()
    await page.waitForURL((url) => url.pathname.startsWith('/desk/console/matches/') && url.searchParams.get('from') === '/desk/queue')
    await streamed(page)
    const back = page.locator('#main-content a').filter({ hasText: /^Back to / }).first()
    await expect(back).toHaveText('Back to the desk queue')
    await expect(back).toHaveAttribute('href', '/desk/queue')
    baseExpect(await mainText(page)).not.toMatch(BROKERAGE_NOUNS)
    /* A return path the desk does not keep for a dealer client is not followed. */
    await open(page, `${reviewPath(f.dealer.customerId, f.dealer.listEntryReference)}?from=${encodeURIComponent('/desk/console/monitoring')}`)
    await expect(page.locator('#main-content a').filter({ hasText: /^Back to / }).first()).toHaveAttribute('href', '/desk/console/matches')
    await context.close()
  }
})

test('after the list entry changed the earlier call is shown against the earlier list version and the match needs a new call; an unchanged entry keeps its call', async ({ browser }) => {
  const f = fixtures()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)

    await openClient(page, f.dealer.orgName)
    await open(page, reviewPath(f.dealer.customerId, f.dealer.listEntryReference))
    await expect(page.getByTestId('call-standing')).toHaveAttribute('data-state', 'needs_new_call')
    await expect(page.locator('#main-content')).toContainText('Needs a new call')
    const history = page.getByTestId('match-history-row')
    await expect(history).toHaveCount(1)
    await expect(history.first()).toHaveAttribute('data-earlier-version', 'true')
    await expect(history.first()).toHaveAttribute('data-entry-changed', 'true')
    await expect(history.first()).toContainText('Made against an earlier list version')
    await expect(history.first()).toContainText('Not the same person')
    /* The dealer's officer approval names the dealer's own officer, so here the desk officer reads the review; the call stays the named officer's (rule 1). */
    if (SHOTS) await shot(page, 'desk-sector-dealer-match-new-call', width)
    /* The match list puts it back among the waiting, named as needing a new call. */
    await open(page, '/desk/console/matches')
    await expect(page.getByTestId('matches-waiting').getByTestId('needs-new-call').or(page.getByTestId('matches-waiting-table').getByText('Needs a new call'))).not.toHaveCount(0)
    /* The party page's match row says the same. */
    await open(page, `/desk/console/parties/${encodeURIComponent(f.dealer.customerId)}`)
    await expect(page.getByTestId('party-matches')).toContainText('Needs a new call')

    await openClient(page, f.csp.orgName)
    await open(page, reviewPath(f.csp.clientPartyId, f.csp.listEntryReference))
    await expect(page.getByTestId('call-standing')).toHaveAttribute('data-state', 'earlier_version')
    await expect(page.locator('#main-content')).toContainText('Not the same person')
    await expect(page.getByTestId('match-history-row').first()).toHaveAttribute('data-entry-changed', 'false')
    await expect(page.getByTestId('match-history-row').first()).toContainText('Made against an earlier list version')
    if (SHOTS) await shot(page, 'desk-sector-provider-match-earlier-version', width)
    await context.close()
  }
})

async function shot(page: Page, name: string, width: number): Promise<void> {
  await page.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    window.scrollTo({ top: 0, behavior: 'instant' })
  })
  await page.waitForTimeout(300)
  const file = path.join(SCREENS, 'desk', `${name}-${width}.png`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await page.screenshot({ path: file, fullPage: true })
  if (fs.statSync(file).size >= MAX_BYTES) await page.screenshot({ path: file })
  baseExpect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}
