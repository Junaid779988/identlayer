/**
 * Party countries on every screen (countries pass, 11 December 2026), at 390
 * and 1440:
 *
 * 1. The workspace's "Add a party" asks the country of residence and, for a
 *    person, the nationality.
 * 2. The new-deal wizard's parties step asks the same, and the check step
 *    names the countries chosen.
 * 3. The dealer's "Record a sale" asks the customer's country of residence
 *    and nationality.
 * 4. On a company's link, the identity step asks where the company is based
 *    and says only "Saved"; the owner form asks where an owner lives and a
 *    person's nationality.
 * 5. The officer corrects a recorded country on the console party page; the
 *    owner, who decides nothing, is not offered it.
 *
 * It runs on its own server, with scripts/countries-fixtures.ts on top of the
 * seed:
 *
 *   NEXT_DIST_DIR=.next-countries node_modules/.bin/next build
 *   E2E_PORT=3381 E2E_DATA_NAME=countries-e2e NEXT_DIST_DIR=.next-countries \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/countries-fixtures.ts && node_modules/.bin/next start -p 3381' \
 *   node_modules/.bin/playwright test --project=countries
 *
 * With COUNTRY_SHOTS=1 it saves workspace/add-party-countries,
 * workspace/new-deal-parties-countries, dpms/record-sale-countries,
 * each with its detail (e2e/key-screen.ts), and the whole link screens
 * link/link-identity-countries and link/link-owner-form-countries, at 390 and
 * 1440, device scale factor 2, under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Locator, type Page } from '@playwright/test'
import { signInAs, streamed, type PersonaId } from './helpers'
import { keyScreenWithDetail, SCREENS } from './key-screen'

const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env['COUNTRY_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const

interface Fixtures {
  dealId: string
  companies: Record<'w390' | 'w1440', { partyId: string; name: string; token: string }>
  person: { partyId: string; name: string }
}
const dataDir = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e')
const fixtures = (): Fixtures => JSON.parse(fs.readFileSync(path.join(dataDir, 'countries-fixtures.json'), 'utf8')) as Fixtures

const shown = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true })

async function newContext(browser: Browser, width: number, ip?: string) {
  const context = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 900 },
    deviceScaleFactor: 2,
    hasTouch: width < 600,
    locale: 'en-AE',
    timezoneId: 'Asia/Dubai',
    ...(ip === undefined ? {} : { extraHTTPHeaders: { 'x-real-ip': ip } }),
  })
  return { context, page: await context.newPage() }
}

async function signedIn(browser: Browser, persona: PersonaId, width: number) {
  const opened = await newContext(browser, width)
  await signInAs(opened.page, persona)
  return opened
}

async function open(page: Page, address: string) {
  await page.goto(address)
  await streamed(page)
}

/** Picks a country in a Radix select, found by its label. */
async function choose(scope: Locator, label: string, country: string) {
  /* An optional field's label ends with "Optional", read into the name. */
  const box = scope.getByRole('combobox', { name: new RegExp(`^${label}(optional)?$`, 'i') })
  await box.click()
  await scope.page().getByRole('option', { name: country, exact: true }).click()
  await expect(box).toContainText(country)
}

/**
 * A link screen has no shell to keep in the window, so it is saved whole, as
 * e2e/link.spec.ts saves the other link screens.
 */
async function linkShot(page: Page, name: string, width: number) {
  const file = path.join(SCREENS, 'link', `${name}-${width}.png`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: file, fullPage: true, animations: 'disabled', caret: 'hide' })
  expect(fs.statSync(file).size, file).toBeLessThan(1_500_000)
}

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${page.url()} scrolls sideways`).toBeLessThanOrEqual(0)
}

test.describe.configure({ mode: 'serial' })
test.setTimeout(180_000)

test('the workspace asks a party\'s country of residence and a person\'s nationality', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'agent', width)
    await open(page, `/app/deals/${encodeURIComponent(fixtures().dealId)}`)
    await page.locator('summary').filter({ hasText: 'Add a party', visible: true }).click()
    const form = shown(page, 'add-party')
    await expect(form).toBeVisible()
    await form.getByLabel('Full name or company name').fill(`Demo Buyer Country ${width}`)
    await choose(form, 'Country of residence', 'United Arab Emirates')
    await choose(form, 'Nationality', 'India')
    await noSidewaysScroll(page)
    if (SHOTS) await keyScreenWithDetail(form, 'workspace', 'add-party-countries', width)
    await page.getByRole('button', { name: 'Add party' }).click()
    await expect(page.getByText('Party added').first()).toBeVisible()
    await context.close()
  }
})

test('the new-deal wizard asks the countries and names them on the check step', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'agent', width)
    await open(page, '/app/deals/new')
    await page.getByRole('combobox', { name: 'Emirate' }).click()
    await page.getByRole('option', { name: 'Dubai' }).click()
    await page.getByLabel('Community or building').fill('Demo Country Gardens')
    await page.getByLabel('Unit', { exact: true }).fill(`C-${width}`)
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByLabel('Price in AED').fill('1,950,000')
    await page.getByRole('checkbox', { name: 'Bank transfer' }).check()
    await page.getByRole('button', { name: 'Continue' }).click()

    await expect(page.getByTestId('new-deal-step-title')).toHaveText('Parties')
    await page.getByLabel('Full name or company name').fill(`Demo Wizard Country ${width}`)
    const parties = shown(page, 'new-deal-form')
    await choose(parties, 'Country of residence', 'United Kingdom')
    await choose(parties, 'Nationality', 'Egypt')
    await noSidewaysScroll(page)
    if (SHOTS) await keyScreenWithDetail(parties, 'workspace', 'new-deal-parties-countries', width)
    await page.getByRole('button', { name: 'Continue' }).click()

    await expect(page.getByTestId('new-deal-step-title')).toHaveText('Check and create')
    await expect(page.getByTestId('review-parties')).toContainText('United Kingdom')
    await expect(page.getByTestId('review-parties')).toContainText('Egypt')
    await page.getByRole('button', { name: 'Create deal' }).click()
    await page.waitForURL((url) => /^\/app\/deals\/[^/]+$/.test(url.pathname) && url.pathname !== '/app/deals/new')
    await streamed(page)
    await expect(page.locator('#main-content h1')).toHaveText(`Demo Country Gardens, unit C-${width}`)
    await context.close()
  }
})

test('the dealer\'s sale asks the customer\'s country of residence and nationality', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'dealer-sales', width)
    await open(page, '/dealer/sales/new')
    const form = shown(page, 'record-sale')
    await expect(form).toBeVisible()
    await form.getByLabel('Name').fill(`Demo Customer Country ${width}`)
    await choose(form, 'Country of residence', 'Pakistan')
    await choose(form, 'Nationality', 'Pakistan')
    await form.getByLabel('What was sold').fill('Demo gold chain, 22 carat')
    await form.getByLabel('Amount in AED').fill('12,000')
    await form.getByRole('radio', { name: 'Cash' }).check()
    await noSidewaysScroll(page)
    if (SHOTS) await keyScreenWithDetail(form, 'dpms', 'record-sale-countries', width)
    await form.getByRole('button', { name: 'Record sale' }).click()
    await page.waitForURL(/\/dealer\/sales\/[^/]+$/, { timeout: 60_000 })
    await expect(shown(page, 'dealer-sale')).toBeVisible()
    await context.close()
  }
})

test('a company\'s link asks where it is based, and where each owner lives', async ({ browser }) => {
  const { companies } = fixtures()
  for (const [width, company, ip] of [[390, companies.w390, '198.51.100.140'], [1440, companies.w1440, '198.51.100.141']] as const) {
    const { context, page } = await newContext(browser, width, ip)
    const flow = page.getByTestId('link-flow')
    await open(page, `/l/${company.token}`)
    await expect(flow).toHaveAttribute('data-ready', 'true')
    await page.getByRole('button', { name: 'Start' }).click()
    await page.getByRole('checkbox', { name: 'I have read this and I agree to these checks' }).click()
    await page.getByRole('button', { name: 'Agree and continue' }).click()
    await expect(flow).toHaveAttribute('data-screen', 'identity')

    const countries = page.getByTestId('link-countries')
    await expect(countries).toContainText('Where the company is based')
    await expect(countries.getByRole('combobox', { name: /nationality/i })).toHaveCount(0)
    await countries.getByRole('button', { name: 'Save' }).click()
    await expect(countries).toContainText('Choose a country first.')
    await choose(countries, 'Country where the company is based', 'United Arab Emirates')
    await countries.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByTestId('link-countries-saved')).toHaveText('Saved')
    await noSidewaysScroll(page)
    if (SHOTS) await linkShot(page, 'link-identity-countries', width)

    await page.getByRole('button', { name: 'Pass', exact: true }).click()
    await expect(page.getByTestId('identity-state')).toContainText('Identity check complete')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(flow).toHaveAttribute('data-screen', 'owners')
    await page.getByRole('button', { name: 'Add an owner', exact: true }).click()
    await expect(flow).toHaveAttribute('data-screen', 'ownerForm')
    await page.getByLabel('Full name').fill(`Demo Owner Country ${width}`)
    await page.getByLabel('Share they own, in percent').fill('100')
    await choose(flow, 'Country where they live', 'United Kingdom')
    await choose(flow, 'Their nationality', 'India')
    await noSidewaysScroll(page)
    if (SHOTS) await linkShot(page, 'link-owner-form-countries', width)
    await page.getByRole('button', { name: 'Add owner' }).click()
    await expect(flow).toHaveAttribute('data-screen', 'owners')
    await expect(page.getByTestId('owner-row')).toContainText(`Demo Owner Country ${width}`)
    /* The holder is told nothing of risk or ratings, whatever country is chosen. */
    expect(await page.locator('body').innerText()).not.toMatch(/risk|rating|officer|assessment/i)
    await context.close()
  }
})

test('the officer corrects a recorded country, and the owner is not offered it', async ({ browser }) => {
  const { person } = fixtures()
  const address = `/console/parties/${encodeURIComponent(person.partyId)}`

  const owner = await signedIn(browser, 'owner', 1440)
  await open(owner.page, address)
  await expect(owner.page.locator('#main-content h1')).toBeVisible()
  await expect(owner.page.getByTestId('party-countries')).toHaveCount(0)
  await owner.context.close()

  const { context, page } = await signedIn(browser, 'officer', 1440)
  await open(page, address)
  const recorded = (country: string) => page.locator('#main-content dd').filter({ hasText: new RegExp(`^${country}$`) })
  await expect(recorded('United Kingdom')).toHaveCount(1)
  await page.locator('summary').filter({ hasText: 'Set or correct countries', visible: true }).click()
  const form = shown(page, 'party-countries-form')
  await choose(form, 'Country of residence', 'India')
  await choose(form, 'Nationality', 'India')
  await shown(page, 'party-countries').getByRole('button', { name: 'Save countries' }).click()
  await expect(page.getByText('Countries saved').first()).toBeVisible()
  await open(page, address)
  await expect(recorded('United Kingdom')).toHaveCount(0)
  await expect(recorded('India')).toHaveCount(2)
  /* The change and the earlier value are on the file record. */
  await expect(page.getByText('Country of residence changed from GB to IN; Nationality recorded as IN')).toBeVisible()
  await context.close()
})
