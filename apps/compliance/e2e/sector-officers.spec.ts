/**
 * Sector pass (10 December 2026): the console for a provider officer (ae.csp,
 * ae.auditors) and a dealer officer (ae.dpms), at 390 and 1440.
 *
 * 1. Every console page (each page.tsx under src/app/console, read from the
 *    file tree) either stays, for a page shared by every sector, or sends the
 *    officer to their sector's own page (config/console-sector.ts
 *    CONSOLE_ROUTES); either way the rail is the sector's own, with no
 *    brokerage-only link (config/nav.ts BROKERAGE_ONLY_HREFS), and a shared
 *    page's body names no brokerage thing (deal, broker, buyer, seller,
 *    property).
 * 2. The provider's match review draws "Our record" in the sector's colour
 *    (iris for corporate services, rose for auditors), and opened from the
 *    console party page it carries the party page as its return path. A
 *    return path to a console page the provider does not stay on is ignored,
 *    and the party page's back link leads to the officer's files (review).
 *
 * It runs on its own server, with the matches pass fixture and this pass's
 * fixture on top of the seed:
 *
 *   NEXT_DIST_DIR=.next-sector node_modules/.bin/next build
 *   E2E_PORT=3381 E2E_DATA_NAME=sector-e2e NEXT_DIST_DIR=.next-sector \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/dealer-match-fixtures.ts && node_modules/.bin/jiti scripts/sector-console-fixtures.ts && node_modules/.bin/next start -p 3381' \
 *   node_modules/.bin/playwright test --project=sector-officers
 *
 * With SECTOR_SHOTS=1 it saves the provider officer's match list, match
 * review and console party page to docs/screens/csp-auditors/console-* at 390
 * and 1440, device scale factor 2, each under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test'
import { CONSOLE_ROUTES, type ConsoleRoute } from '../src/config/console-sector'
import { BROKERAGE_ONLY_HREFS, DEALER_NAV, ENGAGEMENT_NAV } from '../src/config/nav'
import { signInAs, streamed, type PersonaId } from './helpers'
import { SCREENS } from './key-screen'

const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env['SECTOR_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const
const MAX_BYTES = 1.5 * 1024 * 1024
const BROKERAGE_NOUNS = /\b(deals?|brokers?|brokerage|buyers?|sellers?|property|properties)\b/i

interface Fixtures {
  listEntryReference: string
  csp: { engagementId: string; clientPartyId: string; clientName: string }
  auditors: { engagementId: string; clientPartyId: string; clientName: string }
}
interface DealerFixtures {
  listEntryReference: string
  customer: { customerId: string; customerName: string; ownerId: string; ownerName: string }
}

const dataDir = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e')
const fixtures = (): Fixtures => JSON.parse(fs.readFileSync(path.join(dataDir, 'sector-console-fixtures.json'), 'utf8')) as Fixtures
const dealerFixtures = (): DealerFixtures => JSON.parse(fs.readFileSync(path.join(dataDir, 'dealer-match-fixtures.json'), 'utf8')) as DealerFixtures
const reviewPath = (partyId: string, reference: string): string => `/console/matches/${encodeURIComponent(partyId)}/${encodeURIComponent(reference)}`

const RAILS = {
  provider: ENGAGEMENT_NAV.flatMap((group) => group.items.map((item) => item.href as string)),
  dealer: DEALER_NAV.officer.flatMap((group) => group.items.map((item) => item.href as string)),
}
const HOMES = { provider: '/provider/officer', dealer: '/dealer/officer' } as const

async function signedIn(browser: Browser, persona: PersonaId, width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, persona)
  return { context, page }
}

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

/** The rail is the sector's own: its links are that rail's, with "Match review" and the officer's home, and none is brokerage-only. At 390 the menu sheet holds the same links. */
async function expectSectorRail(page: Page, kind: 'provider' | 'dealer', where: string): Promise<void> {
  const read = async (selector: string): Promise<string[]> => page.locator(selector).evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))
  const rail = await read('nav[data-rail-nav] a')
  baseExpect(rail, where).toContain('/console/matches')
  baseExpect(rail, where).toContain(HOMES[kind])
  for (const href of rail) {
    baseExpect(RAILS[kind], `${where}: ${href}`).toContain(href)
    baseExpect(BROKERAGE_ONLY_HREFS, `${where}: ${href}`).not.toContain(href)
  }
  if ((page.viewportSize()?.width ?? 1440) < 600) {
    await page.getByRole('button', { name: 'Open menu' }).click()
    const sheet = page.getByRole('dialog')
    await expect(sheet.getByRole('link', { name: 'Match review' })).toBeVisible()
    baseExpect((await read('[role="dialog"] nav a')).sort(), where).toEqual([...rail].sort())
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
  } else {
    await expect(page.locator('nav[data-rail-nav]').getByRole('link', { name: 'Match review' })).toBeVisible()
  }
}

/** Every console route with its parts filled in. */
function routes(fill: Record<string, string>): { route: ConsoleRoute; address: string }[] {
  return (Object.keys(CONSOLE_ROUTES) as ConsoleRoute[]).map((route) => ({
    route,
    address: route.replace(/\[(\.\.\.)?([A-Za-z]+)\]/g, (_, __, name: string) => encodeURIComponent(fill[name] ?? 'demo-not-a-record')),
  }))
}

async function walk(browser: Browser, persona: PersonaId, kind: 'provider' | 'dealer', fill: Record<string, string>): Promise<void> {
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, persona, width)
    for (const { route, address } of routes(fill)) {
      const decision = CONSOLE_ROUTES[route][kind]
      await page.goto(address)
      await streamed(page)
      /* A page closed to the sector answers inside the stream (after the loading skeleton), so the move to the sector's page is the client's: wait for it. */
      if (decision !== 'shared') await page.waitForURL((url) => url.pathname.startsWith(HOMES[kind]))
      await streamed(page)
      const where = `${persona} ${address} at ${width}`
      const landed = new URL(page.url()).pathname
      if (decision === 'shared') {
        baseExpect(landed, where).toBe(address)
        /* A shared page's body names no brokerage thing. */
        baseExpect(await page.locator('#main-content').innerText(), where).not.toMatch(BROKERAGE_NOUNS)
      } else {
        baseExpect(landed.startsWith(HOMES[kind]), `${where} landed on ${landed}`).toBe(true)
      }
      await expectSectorRail(page, kind, where)
    }
    await context.close()
  }
}

test('a corporate services officer gets the engagement rail on every console page, their own pages for the brokerage ones, and no brokerage word on a shared one', async ({ browser }) => {
  const f = fixtures()
  await walk(browser, 'csp-officer', 'provider', { partyId: f.csp.clientPartyId, reference: f.listEntryReference, id: f.csp.clientPartyId, dealId: f.csp.engagementId, rest: 'demo-not-a-page' })
})

test('an auditors officer gets the same, in their own words', async ({ browser }) => {
  const f = fixtures()
  await walk(browser, 'auditors-officer', 'provider', { partyId: f.auditors.clientPartyId, reference: f.listEntryReference, id: f.auditors.clientPartyId, dealId: f.auditors.engagementId, rest: 'demo-not-a-page' })
})

test('a dealer officer gets the dealer rail on every console page, their own pages for the brokerage ones, and no brokerage word on a shared one', async ({ browser }) => {
  const f = dealerFixtures()
  await walk(browser, 'dealer-officer', 'dealer', { partyId: f.customer.customerId, reference: f.listEntryReference, id: f.customer.customerId, dealId: 'demo-not-a-sale', rest: 'demo-not-a-page' })
})

test('the provider match review draws "Our record" in the sector colour and returns to the party page it was opened from', async ({ browser }) => {
  const f = fixtures()
  for (const width of WIDTHS) {
    for (const [persona, key, colour] of [
      ['csp-officer', 'csp', 'iris'],
      ['auditors-officer', 'auditors', 'rose'],
    ] as const) {
      const { context, page } = await signedIn(browser, persona, width)
      const client = f[key]
      const party = `/console/parties/${encodeURIComponent(client.clientPartyId)}`
      const review = reviewPath(client.clientPartyId, f.listEntryReference)

      /* The provider officer's file opens the console party page for its client. */
      await open(page, `/provider/officer/${encodeURIComponent(client.engagementId)}`)
      await page.locator(`#main-content a[href="${party}"]`).first().click()
      await page.waitForURL((url) => url.pathname === party)
      await streamed(page)
      await expect(page.locator('#main-content h1')).toHaveText(client.clientName)
      /* Review of the sector pass: the party page's back link leads to the officer's own files, not the brokerage's party list through a redirect. */
      const partyBack = page.locator('#main-content a').filter({ hasText: /^Back to / }).first()
      await expect(partyBack).toHaveText("Back to the officer's files")
      await expect(partyBack).toHaveAttribute('href', '/provider/officer')
      await expect(page.getByTestId('identity-card').locator('xpath=..').locator(`.bg-${colour}-100`)).toHaveCount(1)
      if (SHOTS && key === 'csp') await shot(page, 'console-party', width)

      const link = page.getByTestId('party-matches').getByRole('link').first()
      await expect(link).toHaveAttribute('href', `${review}?from=${encodeURIComponent(party)}`)
      await link.click()
      await page.waitForURL((url) => url.pathname === review && url.searchParams.get('from') === party)
      await streamed(page)
      await expectSectorRail(page, 'provider', `${persona} review at ${width}`)
      await expect(page.getByTestId('party-record').locator('xpath=..').locator(`.bg-${colour}-100`)).toHaveCount(1)
      await expect(page.getByTestId('party-record').locator('xpath=..').locator('.bg-lagoon-100')).toHaveCount(0)
      baseExpect(await page.locator('#main-content').innerText()).not.toMatch(BROKERAGE_NOUNS)
      const back = page.locator('#main-content a').filter({ hasText: /^Back to / }).first()
      await expect(back).toHaveText('Back to the party')
      await expect(back).toHaveAttribute('href', party)
      if (SHOTS && key === 'csp') await shot(page, 'console-match-review', width)

      /* A return path to a console page the provider officer does not stay on (a decision page) is not followed: no "Back to the deal". */
      await open(page, `${review}?from=${encodeURIComponent(`/console/decisions/${client.engagementId}`)}`)
      const fallback = page.locator('#main-content a').filter({ hasText: /^Back to / }).first()
      await expect(fallback).toHaveText('Back to match review')
      await expect(fallback).toHaveAttribute('href', '/console/matches')
      baseExpect(await page.locator('#main-content').innerText()).not.toMatch(BROKERAGE_NOUNS)

      /* The match list names the engagement, not a deal. */
      await open(page, '/console/matches')
      await expect(page.locator('#main-content')).toContainText(client.clientName)
      if (SHOTS && key === 'csp') await shot(page, 'console-matches', width)

      await context.close()
    }
  }
})

async function shot(page: Page, name: string, width: number): Promise<void> {
  await page.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    window.scrollTo({ top: 0, behavior: 'instant' })
  })
  await page.waitForTimeout(300)
  const file = path.join(SCREENS, 'csp-auditors', `${name}-${width}.png`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await page.screenshot({ path: file })
  baseExpect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}
