/**
 * Simulator parity (parity pass, 11 December 2026), through the running app
 * in local mode: a company with no country on record cannot start its
 * identity check, as it could not in production (core identityStartPrecheck,
 * which the simulator and the Sumsub gateway both apply;
 * https://docs.sumsub.com/reference/create-applicant asks a company applicant
 * for `fixedInfo.companyInfo` with an alpha-3 `country`). The link holder
 * reads the refusal naming the screen where the business corrects it, and
 * the provider's staff read their own line on "Run checks".
 *
 *   E2E_PORT=3382 E2E_DATA_NAME=parity-e2e NEXT_DIST_DIR=.next-parity-e2e \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/parity-fixtures.ts && node_modules/.bin/next start -p 3382' \
 *   node_modules/.bin/playwright test --project=parity
 *
 * With PARITY_SHOTS=1 it saves the refusal on the link to docs/screens/link
 * at 390 and 1440, device scale factor 2, each under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { E2E_DATA_DIR } from '../playwright.config'
import { REPORT_WORDS, signInAs, streamed } from './helpers'

interface Fixtures {
  name: string
  links: Record<'walk' | 'shot390' | 'shot1440', string>
  csp: { engagementId: string; clientPartyId: string; name: string }
}

const messages = (name: string): Record<string, unknown> => JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '..', 'src', 'messages', 'en', `${name}.json`), 'utf8')) as Record<string, unknown>
const usecases = messages('usecases') as { identity: { companyDetailsMissing: string } }
const linkWords = messages('link') as { identity: { countries: { titleCompany: string; residenceCompany: string } } }
const csp = messages('csp') as { detail: { identityNotStarted: string } }
const fixtures = (): Fixtures => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'parity-fixtures.json'), 'utf8')) as Fixtures
const SHOTS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'link')
const MAX_BYTES = 1_500_000
/** As e2e/link.spec.ts: words a link holder must never be sent. */
const OFFICER_WORDS = /sanction|screening|possible match|partial match|risk rating|high risk|officer|cleared|declined|with compliance/i
/** The words the link holder reads, as company-details-place.ts fills them: they name the countries form on the same screen. */
const REFUSAL = usecases.identity.companyDetailsMissing.replace('{section}', linkWords.identity.countries.titleCompany)

test.describe.configure({ mode: 'serial' })
test.setTimeout(120_000)

let address = 40
test.beforeEach(async ({ context }) => {
  address += 1
  await context.setExtraHTTPHeaders({ 'x-real-ip': `198.51.100.${address}` })
})

const flow = (page: Page) => page.getByTestId('link-flow')

/** Open the link, agree to the checks and try to start the identity check: the simulator's "Pass" starts it. */
async function reachRefusal(page: Page, token: string): Promise<void> {
  await page.goto(`/l/${token}`)
  await streamed(page)
  await expect(flow(page)).toHaveAttribute('data-ready', 'true')
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(flow(page)).toHaveAttribute('data-screen', 'consent')
  await page.getByRole('checkbox', { name: 'I have read this and I agree to these checks' }).click()
  await page.getByRole('button', { name: 'Agree and continue' }).click()
  await expect(flow(page)).toHaveAttribute('data-screen', 'identity')
  await expect(page.getByTestId('identity-demo')).toContainText('Simulated check')
  await page.getByRole('button', { name: 'Pass', exact: true }).click()
  await expect(page.getByTestId('link-problem')).toHaveText(REFUSAL)
}

test('a company with no country cannot start its check on the link, is told where to add it, and starts once it is added', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await reachRefusal(page, fixtures().links.walk)
  /* Nothing started: the identity step is still in front of the person, not passed. */
  await expect(flow(page)).toHaveAttribute('data-screen', 'identity')
  await expect(page.getByTestId('identity-state')).toHaveCount(0)
  const text = await page.locator('body').innerText()
  expect(text).not.toMatch(OFFICER_WORDS)
  expect(text).not.toMatch(REPORT_WORDS)
  expect(text).not.toContain('Too many tries')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)

  /* The place the words name: the countries form on the same screen. Once the country is saved, the check starts. */
  const form = page.getByTestId('link-countries')
  await expect(form).toContainText(linkWords.identity.countries.titleCompany)
  await form.getByRole('combobox', { name: linkWords.identity.countries.residenceCompany }).click()
  await page.getByRole('option', { name: 'United Arab Emirates' }).click()
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('link-countries-saved')).toBeVisible()
  await page.getByRole('button', { name: 'Pass', exact: true }).click()
  await expect(page.getByTestId('identity-state')).toContainText('Identity check complete')
})

test("provider staff read their own line on Run checks, and the officer's file lists why", async ({ page }) => {
  const { csp: engagement } = fixtures()
  await signInAs(page, 'csp-staff')
  await page.goto(`/provider/engagements/${engagement.engagementId}`)
  await streamed(page)
  const client = page.getByTestId('client').filter({ visible: true })
  await client.getByRole('button', { name: 'Run checks' }).click()
  await expect(client).toContainText(csp.detail.identityNotStarted, { timeout: 30_000 })
  await expect(page.locator('#main-content')).not.toContainText(REPORT_WORDS)

  await page.context().clearCookies()
  await signInAs(page, 'csp-officer')
  await page.goto(`/provider/officer/${engagement.engagementId}`)
  await streamed(page)
  await expect(page.locator('#main-content')).toContainText('Identity check not started')
})

test('screenshots at 390 and 1440', async ({ browser }) => {
  test.skip(process.env['PARITY_SHOTS'] !== '1', 'Set PARITY_SHOTS=1 to save the screens')
  fs.mkdirSync(SHOTS, { recursive: true })
  const { links } = fixtures()
  for (const [width, token] of [[390, links.shot390], [1440, links.shot1440]] as const) {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai', extraHTTPHeaders: { 'x-real-ip': `198.51.100.${String(60 + width % 100)}` } })
    const page = await context.newPage()
    await reachRefusal(page, token)
    const file = path.join(SHOTS, `link-identity-country-missing-${String(width)}.png`)
    await page.screenshot({ path: file, fullPage: true })
    expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
    await context.close()
  }
})
