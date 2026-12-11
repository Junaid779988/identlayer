/**
 * The error pages of the public routes (claims pass, 11 December 2026),
 * reached by a real failed request through the test-only
 * IDENTLAYER_TEST_ERROR_PAGES switch (`src/server/test-failure.ts`):
 *
 * - An address on the marketing site that fails shows `(marketing)/error.tsx`
 *   inside the site's nav and footer, not the root error page's "tell your
 *   administrator". `test-fail-site` makes the site's catch-all throw.
 * - The public file check `/f/[fileNumber]` that fails shows its own
 *   `error.tsx`: the check gave no answer, which says nothing against the
 *   file. `test-fail-file` makes the page throw.
 * - A failure in the marketing layout itself passes `(marketing)/error.tsx`
 *   by (an error.tsx does not wrap the layout above it in the same segment:
 *   node_modules/next/dist/docs/app/api-reference/file-conventions/error.md)
 *   and reaches the root `app/error.tsx`, whose words fit a visitor since the
 *   claims gate pass: no administrator, a way home. `test-fail-site-layout`
 *   makes the layout throw on the catch-all's request.
 *
 * Neither shows the error's message, the demo record it names or a stack
 * line, on screen or in the markup, and "Try again" calls `retry`: once the
 * failure is cleared the same address renders (the site's 404, the check).
 *
 * - A setup step that fails (film pass) shows setup's own `error.tsx` inside
 *   setup's frame, in words for the new firm's owner, who has no
 *   administrator to tell. `test-fail-onboarding` makes `/onboarding/[step]`
 *   throw; the owner is a new brokerage signed up in the test.
 *
 * With PUBLIC_ERRORS_SHOTS=1 it saves docs/screens/site-v2/site-error,
 * site-v2/site-layout-error, docs/screens/files/f-error and
 * docs/screens/account/onboarding-error at 390 and 1440, scale 2.
 *
 *   NEXT_DIST_DIR=.next-public-errors node_modules/.bin/next build
 *   CMD='node_modules/.bin/jiti scripts/seed-reset.ts && IDENTLAYER_TEST_ERROR_PAGES=1 node_modules/.bin/next start -p 3381'
 *   E2E_PORT=3381 E2E_DATA_NAME=public-errors-e2e NEXT_DIST_DIR=.next-public-errors E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=public-errors
 */
import { expect, test, type Browser, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { streamed } from './helpers'

test.describe.configure({ mode: 'serial' })
test.setTimeout(120_000)

const SHOTS = process.env['PUBLIC_ERRORS_SHOTS'] === '1'
const SCREENS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens')
const MAX_BYTES = 1_500_000
const WIDTHS = [390, 1440] as const
const ARMED = (kind: 'site' | 'site-layout' | 'file' | 'onboarding') => path.join(E2E_DATA_DIR, `test-fail-${kind}`)

async function contextAt(browser: Browser, width: number) {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
  return { context, page: await context.newPage() }
}

async function noDetail(page: Page, where: string): Promise<void> {
  const shown = await page.locator('body').innerText()
  const markup = await page.content()
  for (const text of [shown, markup]) {
    expect(text, where).not.toContain('DEMO-FAIL-0001')
    expect(text, where).not.toContain('Demo Failing Buyer')
    expect(text, where).not.toContain('Test failure')
    expect(text, where).not.toMatch(/\n\s+at \S+ \(/)
    expect(text, where).not.toMatch(/\.(ts|tsx|js):\d+:\d+/)
  }
  expect(shown, where).not.toMatch(/administrator/i)
}

async function shot(page: Page, dir: string, name: string, width: number): Promise<void> {
  if (!SHOTS) return
  fs.mkdirSync(path.join(SCREENS, dir), { recursive: true })
  const file = path.join(SCREENS, dir, `${name}-${String(width)}.png`)
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }' })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: file, fullPage: true })
  if (fs.statSync(file).size >= MAX_BYTES) await page.screenshot({ path: file })
  expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
  expect(fs.readFileSync(file).readUInt32BE(16), file).toBe(width * 2)
}

test.afterEach(() => {
  fs.rmSync(ARMED('site'), { force: true })
  fs.rmSync(ARMED('file'), { force: true })
  fs.rmSync(ARMED('site-layout'), { force: true })
  fs.rmSync(ARMED('onboarding'), { force: true })
})

test('a site address that fails shows the site error page inside the site, and "Try again" renders the address once it works', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await contextAt(browser, width)
    fs.writeFileSync(ARMED('site'), '')
    await page.goto('/demo-no-such-page')
    await streamed(page)
    await expect(page.getByTestId('site-error')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page could not load')
    await expect(page.getByTestId('error-page')).toHaveCount(0)
    /* The site's own nav and footer stay around it. */
    await expect(page.locator('.ed-site footer')).toBeVisible()
    await expect(page.locator('#main a[href="/"]').filter({ hasText: 'Go to the home page' })).toBeVisible()
    await noDetail(page, `(marketing)/error.tsx at ${String(width)}`)
    await shot(page, 'site-v2', 'site-error', width)
    fs.rmSync(ARMED('site'))
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByTestId('not-found')).toBeVisible()
    await expect(page.getByTestId('site-error')).toHaveCount(0)
    await context.close()
  }
})

test('a failure in the site\'s own layout reaches the root error page, in words that fit a visitor, and "Try again" renders the address once it works', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await contextAt(browser, width)
    fs.writeFileSync(ARMED('site-layout'), '')
    await page.goto('/demo-no-such-page')
    await streamed(page)
    await expect(page.getByTestId('error-page')).toBeVisible()
    await expect(page.getByTestId('site-error')).toHaveCount(0)
    /* The site's layout is what failed, so its nav and footer are gone. */
    await expect(page.locator('.ed-site')).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Something went wrong on our side')
    await expect(page.getByTestId('error-page')).toContainText('This page could not load.')
    await expect(page.getByTestId('error-page').locator('a[href="/"]')).toHaveText('Go to the home page')
    await noDetail(page, `app/error.tsx from the marketing layout at ${String(width)}`)
    await shot(page, 'site-v2', 'site-layout-error', width)
    fs.rmSync(ARMED('site-layout'))
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByTestId('not-found')).toBeVisible()
    await expect(page.locator('.ed-site footer')).toBeVisible()
    await expect(page.getByTestId('error-page')).toHaveCount(0)
    await context.close()
  }
})

test('a public file check that fails says the check gave no answer, not that the file is wrong, and "Try again" runs the check once it works', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await contextAt(browser, width)
    fs.writeFileSync(ARMED('file'), '')
    await page.goto('/f/IL-0000-0000-0000')
    await streamed(page)
    await expect(page.getByTestId('file-check-error')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This check could not finish')
    await expect(page.getByTestId('file-check-error')).toContainText('It does not mean the file is wrong.')
    await expect(page.getByTestId('error-page')).toHaveCount(0)
    await noDetail(page, `f/[fileNumber]/error.tsx at ${String(width)}`)
    await shot(page, 'files', 'f-error', width)
    fs.rmSync(ARMED('file'))
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByTestId('public-check')).toBeVisible()
    await expect(page.getByTestId('file-check-error')).toHaveCount(0)
    await context.close()
  }
})

test('a setup step that fails shows setup\'s own error page to the new firm\'s owner, with no administrator, and "Try again" renders the step once it works', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await contextAt(browser, width)
    /* A new brokerage, signed up here: its owner is the only person who runs setup. */
    await page.goto('/sign-up', { waitUntil: 'networkidle' })
    await streamed(page)
    const signUp = page.getByTestId('sign-up-form')
    await signUp.getByLabel('Your name').fill(`Demo Setup Owner ${String(width)}`)
    await signUp.getByLabel('Work email').fill(`setup-owner-${String(width)}@errors.demo`)
    await signUp.getByLabel('Brokerage name').fill(`Demo Setup Realty ${String(width)}`)
    await signUp.getByRole('button', { name: 'Create organisation' }).click()
    await page.waitForURL('**/onboarding/organisation')
    await streamed(page)
    fs.writeFileSync(ARMED('onboarding'), '')
    await page.reload()
    await streamed(page)
    const error = page.getByTestId('onboarding-error')
    await expect(error).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This setup step could not load')
    await expect(error).toContainText('The steps you finished are saved.')
    await expect(error).toContainText('it starts again at the first step you have not finished')
    await expect(page.getByTestId('error-page')).toHaveCount(0)
    /* Setup's own frame stays around it, with the way out the words point to. */
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
    await noDetail(page, `onboarding/error.tsx at ${String(width)}`)
    await shot(page, 'account', 'onboarding-error', width)
    fs.rmSync(ARMED('onboarding'))
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByTestId('organisation-form')).toBeVisible()
    await expect(error).toHaveCount(0)
    await context.close()
  }
})

test('with nothing armed, the site answers 404 and the file check answers', async ({ page }) => {
  const missing = await page.goto('/demo-no-such-page')
  await streamed(page)
  expect(missing?.status()).toBe(404)
  await page.goto('/f/IL-0000-0000-0000')
  await streamed(page)
  await expect(page.getByTestId('public-check')).toBeVisible()
})
