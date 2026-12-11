/**
 * The shared /l/<token> flow in the sector of the organisation that sent it,
 * and the desk's client cards in each client's sector colour (sector pass,
 * 11 December 2026), through the running app.
 *
 * It runs on its own server, port and data directory:
 *
 *   E2E_PORT=3382 E2E_DATA_NAME=sector-e2e NEXT_DIST_DIR=.next-sector \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/sector-link-fixtures.ts && node_modules/.bin/next start -p 3382' \
 *   node_modules/.bin/playwright test --project=sector-words
 *
 * With SECTOR_SHOTS=1 it saves the dealer customer's welcome, consent,
 * identity and money screens to docs/screens/link (`dealer-*`) and the desk
 * home with a card per sector to docs/screens/desk (`desk-home-sectors`), at
 * 390 and 1440, device scale factor 2.
 */
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { REPORT_WORDS, signInAs, streamed } from './helpers'

interface Party {
  partyId: string
  name: string
  token: string
}
interface Fixtures {
  dealer: Record<'person390' | 'person1440' | 'company', Party>
  csp: Party
  auditors: Party
}
const fixtures = (): Fixtures => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'sector-link-fixtures.json'), 'utf8')) as Fixtures

const SHOTS = process.env['SECTOR_SHOTS'] === '1'
const SCREENS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens')
const MAX_BYTES = 1_500_000
const expect = baseExpect.configure({ timeout: 20_000 })

/** Real estate's words (src/components/link/sector-copy.test.tsx holds the same list for the copy). "Sale of a property" is a source of money and the one exception. */
const REAL_ESTATE_WORDS = /\b(brokers?|brokerages?|propert(y|ies)|real estate|developers?|buyers?|sellers?|off-plan|realty)\b/i
const SALE_WORDS = /\b(sales?|purchases?)\b/i
/** In the page's own payload (HTML and the flow's props): the base sentences that must not travel to another sector. */
const REAL_ESTATE_PAYLOAD = /your broker|property sale|property developer|with a developer|the property sold|a sale contract|real estate brokers|send a buyer link/i

test.describe.configure({ mode: 'serial' })
test.setTimeout(180_000)

let address = 40
async function context(browser: Browser, width: number) {
  address += 1
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2, hasTouch: width < 600, extraHTTPHeaders: { 'x-real-ip': `198.51.100.${address}` } })
  return { ctx, page: await ctx.newPage() }
}

const flow = (page: Page) => page.getByTestId('link-flow')
const onScreen = (page: Page, screen: string) => expect(flow(page)).toHaveAttribute('data-screen', screen)

async function open(page: Page, token: string) {
  await page.goto(`/l/${token}`)
  await streamed(page)
  await expect(flow(page)).toHaveAttribute('data-ready', 'true')
  await onScreen(page, 'welcome')
}

/** No real estate word on the screen, nothing of the officer's side, and no sideways scroll. */
async function sectorTrue(page: Page, label: string, sale: boolean) {
  const text = (await page.locator('body').innerText()).replace('Sale of a property', '')
  baseExpect(text, `${label}: ${REAL_ESTATE_WORDS.exec(text)?.[0]}`).not.toMatch(REAL_ESTATE_WORDS)
  if (!sale) baseExpect(text, `${label}: ${SALE_WORDS.exec(text)?.[0]}`).not.toMatch(SALE_WORDS)
  baseExpect(text).not.toMatch(REPORT_WORDS)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  baseExpect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0)
}

async function shot(page: Page, folder: string, name: string, width: number) {
  await page.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    window.scrollTo({ top: 0, behavior: 'instant' })
  })
  await page.waitForTimeout(300)
  const file = path.join(SCREENS, folder, `${name}-${width}.png`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await page.screenshot({ path: file, fullPage: true })
  if (fs.statSync(file).size >= MAX_BYTES) await page.screenshot({ path: file })
  baseExpect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

test("a dealer's customer walks the link in the dealer's words and colour, at 390 and 1440", async ({ browser, request }) => {
  const f = fixtures()
  for (const [width, party] of [
    [390, f.dealer.person390],
    [1440, f.dealer.person1440],
  ] as const) {
    /* The page's own payload carries none of real estate's sentences: the flow is handed the dealer's copy only. */
    const raw = await (await request.get(`/l/${party.token}`, { headers: { 'x-real-ip': `198.51.100.${width === 390 ? 201 : 202}` } })).text()
    baseExpect(raw, REAL_ESTATE_PAYLOAD.exec(raw)?.[0]).not.toMatch(REAL_ESTATE_PAYLOAD)

    const { ctx, page } = await context(browser, width)
    await open(page, party.token)
    /* The page's description (and so a messaging app's link preview) is the link's own, not the root layout's real estate one (sector pass review). */
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', 'Your private link to complete your checks.')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Hello ${party.name}`)
    await expect(flow(page)).toContainText('Demo Gold and Gems asks you to complete a few steps before they do business with you.')
    await expect(flow(page)).toContainText('UAE law requires a dealer in precious metals and stones to confirm who it deals with in a cash deal, or linked deals, of AED 55,000 or more.')
    /* The steps card's tab in the dealer's saffron, not real estate's lagoon. */
    const tab = flow(page).locator('[data-card="index"]').locator('xpath=..').locator('span.rounded-t-tab')
    await expect(tab).toHaveClass(/bg-saffron-100/)
    await expect(tab).toHaveClass(/text-saffron-700/)
    await sectorTrue(page, `welcome ${width}`, true)
    if (SHOTS) await shot(page, 'link', 'dealer-welcome', width)

    await page.getByRole('button', { name: 'Start' }).click()
    await onScreen(page, 'consent')
    await expect(page.getByTestId('consent-text')).toHaveAttribute('data-version', 'en-dpms-2026-12-11')
    await expect(page.getByRole('checkbox')).toHaveCount(1)
    await sectorTrue(page, `consent ${width}`, true)
    if (SHOTS) await shot(page, 'link', 'dealer-consent', width)
    await page.getByRole('checkbox', { name: 'I have read this and I agree to these checks' }).click()
    await page.getByRole('button', { name: 'Agree and continue' }).click()

    await onScreen(page, 'identity')
    await expect(flow(page)).toContainText('Why we ask: UAE law requires a dealer in precious metals and stones')
    await sectorTrue(page, `identity ${width}`, true)
    if (SHOTS) await shot(page, 'link', 'dealer-identity', width)
    await page.getByRole('button', { name: 'Pass', exact: true }).click()
    await expect(page.getByTestId('identity-state')).toContainText('Identity check complete')
    await page.getByRole('button', { name: 'Continue' }).click()

    await onScreen(page, 'funds')
    await expect(flow(page)).toContainText('Tell us each source of the money you will use')
    await expect(flow(page)).toContainText('Why we ask: dealers in precious metals and stones are told to check where money comes from, in line with the risk.')
    await sectorTrue(page, `funds ${width}`, true)
    if (SHOTS) await shot(page, 'link', 'dealer-funds', width)
    await page.getByRole('button', { name: 'Add a source' }).click()
    await onScreen(page, 'fundsForm')
    await sectorTrue(page, `funds form ${width}`, true)
    await ctx.close()
  }
})

test("a dealer's company customer, a corporate services client and an accounting client each read their own sector", async ({ browser }) => {
  const f = fixtures()
  for (const [party, colour, sale, words] of [
    [f.dealer.company, 'saffron', true, 'before they do business with you'],
    [f.csp, 'iris', false, 'UAE law requires a company or trust service provider to confirm who its customers are'],
    [f.auditors, 'rose', false, 'UAE law requires an accountant who handles money or transactions for a customer'],
  ] as const) {
    const { ctx, page } = await context(browser, 390)
    await open(page, party.token)
    await expect(flow(page)).toContainText(words)
    await expect(flow(page).locator('span.rounded-t-tab').first()).toHaveClass(new RegExp(`bg-${colour}-100`))
    await sectorTrue(page, `${party.name} welcome`, sale)
    await page.getByRole('button', { name: 'Start' }).click()
    await onScreen(page, 'consent')
    await expect(page.getByRole('checkbox')).toHaveCount(1)
    await sectorTrue(page, `${party.name} consent`, sale)
    await ctx.close()
  }
})

test("the desk's client cards take each client's sector colour and name", async ({ browser }) => {
  for (const width of [390, 1440]) {
    const { ctx, page } = await context(browser, width)
    await signInAs(page, 'managed-officer')
    const expected = [
      ['Demo Estates', 'lagoon', 'Real estate'],
      ['Demo Gold and Gems', 'saffron', 'Precious metals and stones'],
      ['Demo Corporate Services', 'iris', 'Corporate services'],
      ['Demo Audit and Accounting', 'rose', 'Auditors and accountants'],
    ] as const
    for (const [client, colour, tab] of expected) {
      const card = page.locator(`[data-testid="clients"] li[data-client="${client}"]`)
      await expect(card).toHaveAttribute('data-sector', colour)
      const label = card.locator('span.rounded-t-tab')
      await expect(label).toHaveText(tab)
      await expect(label).toHaveClass(new RegExp(`bg-${colour}-100`))
    }
    if (SHOTS) await shot(page, 'desk', 'desk-home-sectors', width)
    await ctx.close()
  }
})
