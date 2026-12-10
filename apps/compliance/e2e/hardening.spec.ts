/**
 * The developer checks screen (hardening pass, 10 December 2026), through the
 * running app: a developer signs itself up and waits, the platform admin
 * confirms it with a written reason at /admin/developers, and nobody outside
 * the platform team opens the screen. That a waiting developer is not offered
 * for a buyer file is tested in src/server/usecases/platformDevelopers.test.ts
 * and in the database (packages/db developer-confirmation.test.ts).
 *
 *   E2E_PORT=3383 E2E_DATA_NAME=hardening-e2e NEXT_DIST_DIR=.next-hardening-e2e \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3383' \
 *   node_modules/.bin/playwright test --project=hardening
 *
 * With HARDENING_SHOTS=1 it also saves the screen to docs/screens/hardening
 * at 390 and 1440, device scale factor 2, each under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { holdsDesktopLayout, signInAs, streamed } from './helpers'

const SHOTS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'hardening')
const MAX_BYTES = 1.5 * 1024 * 1024
const NAME = 'Demo Harbour Developments'

async function noSidewaysScroll(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0)
}

async function shoot(browser: Browser, file: string, prepare: (page: Page) => Promise<void>): Promise<void> {
  if (process.env['HARDENING_SHOTS'] !== '1') return
  fs.mkdirSync(SHOTS, { recursive: true })
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    await signInAs(page, 'platform-admin')
    await prepare(page)
    const target = path.join(SHOTS, `${file}-${String(width)}.png`)
    await page.screenshot({ path: target, fullPage: true })
    expect(fs.statSync(target).size, `${target} is over 1.5 MB`).toBeLessThan(MAX_BYTES)
    await context.close()
  }
}

async function openChecks(page: Page): Promise<void> {
  await page.goto('/admin/developers')
  await streamed(page)
  await expect(page.locator('#main-content h1')).toHaveText('Developer checks')
}

test.describe.configure({ mode: 'serial' })

test('a developer that signed itself up waits for the platform team', async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto('/sign-up')
  await streamed(page)
  const form = page.getByTestId('sign-up-form')
  await form.getByLabel('Your name').fill('Demo Developer Noura')
  await form.getByLabel('Work email').fill('noura@harbour.demo')
  await form.getByLabel('Brokerage name').fill(NAME)
  await form.getByRole('radio', { name: /A property developer/ }).click()
  await form.getByRole('button', { name: 'Create organisation' }).click()
  await page.waitForURL('**/developer/settings')
  await context.close()

  const admin = await browser.newContext()
  const adminPage = await admin.newPage()
  await adminPage.setViewportSize({ width: 1440, height: 900 })
  await signInAs(adminPage, 'platform-admin')
  await openChecks(adminPage)
  const waiting = adminPage.getByTestId('developers-waiting')
  await expect(waiting).toContainText(NAME)
  await expect(waiting).toContainText('Brokerages cannot share buyer files with it yet.')
  await holdsDesktopLayout(adminPage, 'developer checks')
  await admin.close()
  await shoot(browser, 'developer-checks-waiting', openChecks)
})

test('nobody outside the platform team opens the screen', async ({ page }) => {
  for (const persona of ['officer', 'owner', 'agent'] as const) {
    await page.context().clearCookies()
    await signInAs(page, persona)
    await page.goto('/admin/developers')
    await streamed(page)
    await expect(page.getByTestId('not-for-you'), persona).toBeVisible()
    await expect(page.locator('body')).not.toContainText(NAME)
  }
})

test('the platform admin confirms it with what they checked, once', async ({ browser, page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signInAs(page, 'platform-admin')
  await openChecks(page)
  await noSidewaysScroll(page, 'developer checks at 390')
  const card = page.locator('[data-developer]').filter({ hasText: NAME })
  await card.getByTestId('developer-confirm').locator('summary').click()
  const form = card.getByTestId('developer-confirm-form')
  await form.getByLabel('What you checked').fill('short')
  await card.getByRole('button', { name: 'Confirm developer' }).click()
  await expect(card.getByTestId('form-error')).toContainText('Something is missing')
  await form.getByLabel('What you checked').fill('Demo check: trade licence DEMO-TL-0001 read against the demo register.')
  await card.getByRole('button', { name: 'Confirm developer' }).click()
  await expect(page.getByTestId('developers-confirmed')).toContainText(NAME, { timeout: 15_000 })
  await expect(page.getByTestId('developers-confirmed').locator('[data-developer]').filter({ hasText: NAME }).getByTestId('developer-confirmed')).toBeVisible()
  await expect(page.locator('[data-developer]').filter({ hasText: NAME }).getByTestId('developer-confirm')).toHaveCount(0)
  await noSidewaysScroll(page, 'developer checks at 390 after confirming')
  await shoot(browser, 'developer-checks-confirmed', openChecks)
})
