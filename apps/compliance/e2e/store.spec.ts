/**
 * The `supabase` data mode, end to end, on a production build:
 *
 *  - with no Supabase Auth keys, sign-in says it is not set up, and every
 *    signed-in surface fails closed: no page renders any record, and the
 *    sign-in callback refuses;
 *  - with SUPABASE_DB_URL set, the app's store is the Postgres store
 *    (packages/db): the status page reads it, and a buyer link that does not
 *    exist is looked up in Postgres and answered with the calm "not
 *    available" page.
 *
 * It needs a Postgres server with a migrated, empty database. With the
 * throwaway server of scripts/db-test.sh (DB_TEST_KEEP=1, port 54418),
 * scripts/store-e2e-setup.ts makes one from the migrations:
 *
 *   STORE_E2E_ADMIN_URL=postgres://supabase_admin@127.0.0.1:54418/postgres STORE_E2E_DATABASE=identlayer_store_e2e node_modules/.bin/jiti scripts/store-e2e-setup.ts
 *   NEXT_DIST_DIR=.next-store node_modules/.bin/next build
 *   E2E_PORT=3118 E2E_DATA_NAME=store-e2e \
 *   E2E_SERVER_COMMAND='IDENTLAYER_DATA_MODE=supabase SUPABASE_DB_URL=postgres://supabase_admin@127.0.0.1:54418/identlayer_store_e2e NEXT_DIST_DIR=.next-store node_modules/.bin/next start -p 3118' \
 *   node_modules/.bin/playwright test --project=store
 */
import { expect, test, type Page } from '@playwright/test'
import { REPORT_WORDS, streamed } from './helpers'

const SURFACES = ['/app', '/app/deals', '/console', '/console/reports', '/console/queue', '/developer', '/desk', '/admin', '/onboarding'] as const

async function noSideScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
}

test.describe('supabase mode without auth keys', () => {
  for (const width of [390, 1440] as const) {
    test(`sign-in says it is not set up and offers no demo people, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/sign-in')
      await streamed(page)
      await expect(page.getByRole('heading', { level: 1, name: 'Sign-in is not set up here yet' })).toBeVisible()
      await expect(page.locator('button[data-persona]')).toHaveCount(0)
      await expect(page.getByTestId('accounts')).toHaveCount(0)
      await noSideScroll(page)
      /* Keyboard: the first thing to tab to is focusable and shows its focus. */
      await page.keyboard.press('Tab')
      const focused = page.locator(':focus')
      await expect(focused).toHaveCount(1)
    })
  }

  test('every signed-in surface fails closed and shows no record', async ({ page }) => {
    for (const path of SURFACES) {
      const response = await page.goto(path)
      await streamed(page)
      const html = (await response?.text()) ?? ''
      const body = await page.locator('body').innerText()
      expect(body, path).not.toMatch(REPORT_WORDS)
      expect(html, path).not.toMatch(/Demo Realty|DEMO-/)
      /* Either the sign-in page or the plain error page: nothing from inside the surface. */
      const signIn = await page.getByRole('heading', { name: 'Sign-in is not set up here yet' }).count()
      const error = await page.getByTestId('error-page').count()
      expect(signIn + error, path).toBeGreaterThan(0)
    }
  })

  test('the sign-in link callback refuses without a session and never follows an address from the request', async ({ page }) => {
    await page.goto('/auth/callback?code=demo-code-123456&next=https://example.com')
    await streamed(page)
    await expect(page).toHaveURL(/\/sign-in\?link=failed$/)
    await page.goto('/auth/callback')
    await streamed(page)
    await expect(page).toHaveURL(/\/sign-in\?link=failed$/)
  })
})

test.describe('the store on Postgres', () => {
  test('the status page reads the database and finds the event chains whole', async ({ page }) => {
    await page.goto('/status')
    await streamed(page)
    const rows = page.getByTestId('status-rows')
    await expect(rows).toBeVisible()
    await expect(rows).not.toContainText('Needs attention')
    /* It names the store it really runs on (it said "Local demo store" in this mode once). */
    await expect(rows).toContainText('Supabase database with')
    await expect(rows).not.toContainText('Local demo store')
    /* Nor anywhere in the document: the status words are no longer in the messages sent to the browser. */
    expect(await page.content()).not.toContain('Local demo store')
  })

  test('a buyer link that does not exist is looked up and answered calmly', async ({ page }) => {
    for (const width of [390, 1440] as const) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/l/DEMO-not-a-real-token-0000000000000000000000')
      await streamed(page)
      await expect(page.getByRole('heading', { level: 1, name: 'This link is not available' })).toBeVisible()
      await expect(page.getByTestId('error-page')).toHaveCount(0)
      await noSideScroll(page)
    }
  })
})
