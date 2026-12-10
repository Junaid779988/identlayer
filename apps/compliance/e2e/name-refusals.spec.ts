/**
 * Names refused for an address or a refused word (hardening pass, core
 * nameRefusal) say why on the screen (hardening review, 10 December 2026).
 * Before, the new deal wizard said "Enter the community or building name."
 * under a name the agent had typed, and sign-up spoke only of the email.
 * The agent's words name no compliance word (REPORT_WORDS).
 *
 *   E2E_PORT=3393 E2E_DATA_NAME=hardening-review-e2e NEXT_DIST_DIR=.next-hardening-review \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3393' \
 *   node_modules/.bin/playwright test --project=name-refusals
 *
 * With HARDENING_SHOTS=1 it saves both screens to docs/screens/workspace and
 * docs/screens/account at 390 and 1440, device scale factor 2, each under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { REPORT_WORDS, signInAs, streamed } from './helpers'

const SCREENS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens')
const MAX_BYTES = 1.5 * 1024 * 1024

async function shot(page: Page, surface: string, name: string, width: number): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${surface}/${name} at ${width} scrolls sideways`).toBeLessThanOrEqual(0)
  if (process.env['HARDENING_SHOTS'] !== '1') return
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => window.scrollTo(0, 0))
  const file = path.join(SCREENS, surface, `${name}-${width}.png`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await page.screenshot({ path: file, fullPage: true, animations: 'disabled', caret: 'hide' })
  expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

for (const width of [390, 1440]) {
  test(`the new deal wizard says why a community is refused, in an agent's words, at ${width}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    await signInAs(page, 'agent')
    await page.goto('/app/deals/new')
    await streamed(page)
    const form = page.getByTestId('new-deal-form')
    await page.getByRole('combobox', { name: 'Emirate' }).click()
    await page.getByRole('option', { name: 'Dubai' }).click()
    await page.getByLabel('Community or building').fill('Demo Report Court')
    await page.getByLabel('Unit', { exact: true }).fill('demo-unit.ae')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByText('Use the name or number only, without a web address or compliance words.')).toHaveCount(2)
    await expect(page.getByText('Enter the community or building name.')).toHaveCount(0)
    await expect(form).toHaveAttribute('data-step', 'property')
    await expect(page.locator('#main-content')).not.toContainText(REPORT_WORDS)
    await shot(page, 'workspace', 'new-deal-name-refused', width)
    /* An ordinary name moves on. */
    await page.getByLabel('Community or building').fill('Demo Holding Gardens')
    await page.getByLabel('Unit', { exact: true }).fill('12.5')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByTestId('new-deal-step-title')).toHaveText('Payment')
    await context.close()
  })

  test(`sign-up says an organisation name cannot hold a web address or a refused word, at ${width}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    await page.goto('/sign-up')
    await streamed(page)
    const form = page.getByTestId('sign-up-form')
    await form.getByLabel('Your name').fill('Demo Owner Refused')
    await form.getByLabel('Work email').fill(`refused-${width}@demo-realty.test`)
    await form.getByLabel('Brokerage name').fill('Demo Report Realty')
    await form.getByRole('button', { name: 'Create organisation' }).click()
    await expect(page.getByText(/the organisation name cannot hold a web address or words such as report, hold or freeze/)).toBeVisible()
    await expect(page).toHaveURL(/\/sign-up$/)
    await shot(page, 'account', 'sign-up-name-refused', width)
    await context.close()
  })
}
