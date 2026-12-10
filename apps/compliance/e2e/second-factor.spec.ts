/**
 * Sign-in and the second factor in `supabase` mode, end to end, on a
 * production build, with the store on a throwaway Postgres and the fake
 * sign-in provider (src/server/auth/fake-provider.ts) behind the same seam
 * as Supabase Auth. No Supabase project is used.
 *
 * With a throwaway server on port 54419 (DB_TEST_PORT=54419 DB_TEST_KEEP=1 scripts/db-test.sh):
 *
 *   NEXT_DIST_DIR=.next-store node_modules/.bin/next build
 *   E2E_PORT=3123 E2E_DATA_NAME=second-factor-e2e \
 *   E2E_SERVER_COMMAND='STORE_E2E_ADMIN_URL=postgres://supabase_admin@127.0.0.1:54419/postgres STORE_E2E_DATABASE=identlayer_second_factor_e2e IDENTLAYER_FAKE_AUTH_FILE=.data/second-factor-e2e/fake-auth.json node_modules/.bin/jiti scripts/store-e2e-setup.ts && IDENTLAYER_DATA_MODE=supabase SUPABASE_DB_URL=postgres://supabase_admin@127.0.0.1:54419/identlayer_second_factor_e2e IDENTLAYER_FAKE_AUTH_FILE=.data/second-factor-e2e/fake-auth.json NEXT_DIST_DIR=.next-store node_modules/.bin/next start -p 3123' \
 *   node_modules/.bin/playwright test --project=second-factor
 *
 * Create `.data/second-factor-e2e` first. The made-up people (an owner whose
 * app is already set up, an officer and an agent) come from
 * scripts/store-e2e-setup.ts.
 *
 * SECOND_FACTOR_SHOTS=<dir> also writes screenshots of sign-up, both second
 * factor steps, the reset request, the framed 404 and 400 before the second
 * step, the reset approval on /app/team and the gate asking to set an app up
 * (second-factor-gate-set-up), at 390 and 1440 and device scale
 * factor 2, as <dir>/<name>-<width>.png (docs/screens/account for the record).
 * The set-up secret and its QR code are masked.
 */
import { expect, test, type Page } from '@playwright/test'
import { STORE_E2E_INVITATION_TOKEN, STORE_E2E_OWNER_TOTP, STORE_E2E_PASSWORD, STORE_E2E_PEOPLE } from '../scripts/store-e2e-setup'
import { totpCode } from '../src/server/auth/totp'
import { holdsDesktopLayout, REPORT_WORDS, streamed } from './helpers'

const SHOTS = process.env['SECOND_FACTOR_SHOTS'] ?? ''
if (SHOTS !== '') test.use({ deviceScaleFactor: 2 })

/** A screenshot for a person to look at, only when SECOND_FACTOR_SHOTS is set. The secret and its QR code never show. */
async function shot(page: Page, name: string, width: number): Promise<void> {
  if (SHOTS === '') return
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }' })
  await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true, mask: [page.getByTestId('second-factor-secret'), page.getByTestId('second-factor-qr')], maskColor: '#E6E9EF' })
}

async function noSideScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
}

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/sign-in')
  await streamed(page)
  const form = page.getByTestId('sign-in-form')
  await form.getByLabel('Work email').fill(email)
  await form.getByLabel('Password').fill(password)
  await form.getByRole('button', { name: 'Sign in' }).click()
}

/** The code for now, and the next one if the step is about to turn. */
function codeFor(secret: string): string {
  const now = Date.now()
  return totpCode(secret, new Date(now % 30_000 > 25_000 ? now + 5_000 : now))
}

test.describe.configure({ mode: 'serial' })

let secret = ''

test('sign-in offers email and password, no demo people, and never says which half was wrong', async ({ page }) => {
  for (const width of [390, 1440] as const) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/sign-in')
    await streamed(page)
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
    await expect(page.getByTestId('sign-in-form')).toBeVisible()
    await expect(page.getByTestId('sign-in-link-form')).toBeVisible()
    await expect(page.locator('button[data-persona]')).toHaveCount(0)
    await noSideScroll(page)
  }
  await signIn(page, STORE_E2E_PEOPLE.officer.email, 'not the password')
  await expect(page.getByTestId('form-error')).toHaveText('These details did not work. Check them and try again.')
  await signIn(page, 'nobody@demo-store.test', STORE_E2E_PASSWORD)
  await expect(page.getByTestId('form-error')).toHaveText('These details did not work. Check them and try again.')
})

test('an officer sets up an authenticator app, then reaches the console with records from Postgres', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await signIn(page, STORE_E2E_PEOPLE.officer.email, STORE_E2E_PASSWORD)
  await expect(page).toHaveURL(/\/auth\/second-factor$/)
  await expect(page.getByTestId('second-factor')).toHaveAttribute('data-step', 'enrol')
  await noSideScroll(page)

  /* Before the second step, the console shows the calm page and nothing from inside it. */
  const response = await page.goto('/console')
  await streamed(page)
  expect(await response?.text()).not.toMatch(REPORT_WORDS)
  await expect(page.getByTestId('not-for-you')).toBeVisible()
  /* No authenticator app yet: the gate asks to set one up, not for a code (common.json notForYou.mfaSetUpAction, screens pass). */
  await expect(page.getByRole('link', { name: 'Enter your code' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Set up your authenticator app' }).click()
  await expect(page).toHaveURL(/\/auth\/second-factor$/)

  await page.getByTestId('second-factor-start').click()
  secret = (await page.getByTestId('second-factor-secret').innerText()).trim()
  expect(secret).toMatch(/^[A-Z2-7]{32}$/)
  /* The QR code is shown as an image that loads (supabase-js returns it as a data address; the review found it wrapped twice). */
  const qr = page.getByTestId('second-factor-qr')
  await expect(qr).toBeVisible()
  expect(await qr.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true)
  for (const width of [390, 1440] as const) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.getByTestId('second-factor-enrolment')).toBeVisible()
    await noSideScroll(page)
    await shot(page, 'second-factor-enrol', width)
  }
  await page.setViewportSize({ width: 390, height: 900 })
  const form = page.getByTestId('second-factor-form')
  await form.getByLabel('Six digit code').fill('000000' === codeFor(secret) ? '111111' : '000000')
  await form.getByRole('button', { name: 'Confirm code' }).click()
  await expect(page.getByTestId('form-error')).toHaveText('This code did not work. Enter the six digits your app shows now.')
  await form.getByLabel('Six digit code').fill(codeFor(secret))
  await form.getByRole('button', { name: 'Confirm code' }).click()
  await expect(page).toHaveURL(/\/console$/)
  await expect(page.getByTestId('not-for-you')).toHaveCount(0)
  await expect(page.locator('body')).toContainText('Demo Store Brokerage')
  await page.goto('/auth/second-factor')
  await streamed(page)
  await expect(page.getByTestId('second-factor')).toHaveAttribute('data-step', 'done')
})

test('a new session asks for the code from the app already set up', async ({ page }) => {
  expect(secret).not.toBe('')
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, STORE_E2E_PEOPLE.officer.email, STORE_E2E_PASSWORD)
  await expect(page).toHaveURL(/\/auth\/second-factor$/)
  await expect(page.getByTestId('second-factor')).toHaveAttribute('data-step', 'verify')
  for (const width of [390, 1440] as const) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.getByTestId('second-factor-form')).toBeVisible()
    await noSideScroll(page)
    await shot(page, 'second-factor-verify', width)
  }
  const form = page.getByTestId('second-factor-form')
  await form.getByLabel('Six digit code').fill(codeFor(secret))
  await form.getByRole('button', { name: 'Confirm code' }).click()
  await expect(page).toHaveURL(/\/console$/)
  await noSideScroll(page)

  /* Sign out ends the session: the console sends the visitor to sign in again. */
  await page.goto('/auth/second-factor')
  await streamed(page)
  await page.getByTestId('second-factor-sign-out').click()
  await expect(page).toHaveURL(/\/sign-in$/)
  await page.goto('/console')
  await streamed(page)
  await expect(page).toHaveURL(/\/sign-in/)
})

test('an agent goes straight to the workspace, and the console stays closed to them', async ({ page }) => {
  await signIn(page, STORE_E2E_PEOPLE.agent.email, STORE_E2E_PASSWORD)
  await expect(page).toHaveURL(/\/app$/)
  const response = await page.goto('/console')
  await streamed(page)
  expect(await response?.text()).not.toMatch(REPORT_WORDS)
  await expect(page.getByRole('heading', { name: 'This area is for compliance officers' })).toBeVisible()
})

test('sign-up asks for name, email, password and brokerage, and creates the organisation', async ({ page }) => {
  for (const width of [390, 1440] as const) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/sign-up')
    await streamed(page)
    await expect(page.getByRole('heading', { level: 1, name: 'Create your organisation' })).toBeVisible()
    const form = page.getByTestId('sign-up-form')
    await expect(form.getByLabel('Password')).toHaveAttribute('type', 'password')
    await noSideScroll(page)
    await shot(page, 'sign-up-password', width)
  }
  const form = page.getByTestId('sign-up-form')
  await form.getByLabel('Your name').fill('Demo Sign Up Owner')
  await form.getByLabel('Work email').fill('owner@demo-signup.test')
  await form.getByLabel('Password').fill('a long demo password')
  await form.getByLabel('Brokerage name').fill('Demo Sign Up Brokerage')
  await form.getByRole('button', { name: 'Create organisation' }).click()
  await expect(page.getByText('Organisation created. Confirm your email if we sent you a link, then sign in.').first()).toBeVisible()
  /* The same email again is refused. */
  await page.goto('/sign-up')
  await streamed(page)
  const again = page.getByTestId('sign-up-form')
  await again.getByLabel('Your name').fill('Demo Sign Up Again')
  await again.getByLabel('Work email').fill('owner@demo-signup.test')
  await again.getByLabel('Password').fill('a long demo password')
  await again.getByLabel('Brokerage name').fill('Demo Sign Up Brokerage Two')
  await again.getByRole('button', { name: 'Create organisation' }).click()
  await expect(page.getByTestId('form-error')).toBeVisible()
})

test('someone who lost their app asks for a reset from the second step, once', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, STORE_E2E_PEOPLE.officer.email, STORE_E2E_PASSWORD)
  await expect(page).toHaveURL(/\/auth\/second-factor$/)
  const lost = page.getByTestId('second-factor-lost')
  for (const width of [390, 1440] as const) {
    await page.setViewportSize({ width, height: 900 })
    await expect(lost.getByRole('heading', { name: 'Lost your authenticator app?' })).toBeVisible()
    await noSideScroll(page)
  }
  /* One main action on the page: confirming the code. Asking for a reset is the quieter one. */
  await expect(page.getByRole('button', { name: 'Confirm code' })).toHaveAttribute('data-variant', 'primary')
  await expect(lost.getByRole('button', { name: 'Ask for a reset' })).toHaveAttribute('data-variant', 'secondary')
  await lost.getByRole('button', { name: 'Ask for a reset' }).click()
  await expect(page.getByText('Request sent. An owner of your organisation needs to approve it.').first()).toBeVisible()
  /* The request alone opens nothing: the console still needs the code. */
  const response = await page.goto('/console')
  await streamed(page)
  expect(await response?.text()).not.toMatch(REPORT_WORDS)
  await expect(page.getByTestId('not-for-you')).toBeVisible()
  /* Asking again does not add a second request. */
  await page.goto('/auth/second-factor')
  await streamed(page)
  await page.getByTestId('second-factor-lost').getByRole('button', { name: 'Ask for a reset' }).click()
  await expect(page.getByTestId('form-error')).toHaveText('A request is already waiting for an owner.')
})

test('before the second step, a 404 names nobody and leads to the code', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, STORE_E2E_PEOPLE.officer.email, STORE_E2E_PASSWORD)
  await expect(page).toHaveURL(/\/auth\/second-factor$/)
  /* /dev/outbox exists only in local mode, so here it is the framed 404 of last resort; a broken escape is the 400 page in the same frame. */
  for (const [path, status, testId] of [['/dev/outbox', 404, 'not-found'], ['/%E0%A4%A', 400, 'bad-address']] as const) {
    for (const width of [390, 1440] as const) {
      await page.setViewportSize({ width, height: 900 })
      const response = await page.goto(path)
      await streamed(page)
      expect(response?.status(), path).toBe(status)
      await expect(page.getByTestId('not-found-frame')).toBeVisible()
      await expect(page.getByTestId(testId)).toBeVisible()
      await expect(page.getByTestId('not-found-home')).toHaveAttribute('href', '/auth/second-factor')
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
      const html = (await response?.text()) ?? ''
      expect(html, path).not.toContain(STORE_E2E_PEOPLE.officer.displayName)
      expect(html, path).not.toContain('Demo Store Brokerage')
      expect(html, path).not.toMatch(REPORT_WORDS)
      await noSideScroll(page)
      await shot(page, `second-factor-${testId}`, width)
    }
  }
  await page.getByTestId('not-found-home').click()
  await expect(page).toHaveURL(/\/auth\/second-factor$/)
})

test('an owner approves the reset on the team page, and the officer sets up a new app', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, STORE_E2E_PEOPLE.owner.email, STORE_E2E_PASSWORD)
  await expect(page).toHaveURL(/\/auth\/second-factor$/)
  await expect(page.getByTestId('second-factor')).toHaveAttribute('data-step', 'verify')
  /* Before the second step the team page shows the calm page, and no request. */
  const early = await page.goto('/app/team')
  await streamed(page)
  expect((await early?.text()) ?? '').not.toContain(STORE_E2E_PEOPLE.officer.displayName)
  await expect(page.getByTestId('second-factor-resets')).toHaveCount(0)
  /* The owner's app is set up, so the gate asks for its code (screens pass). */
  await expect(page.getByTestId('not-for-you').getByRole('link', { name: 'Enter your code' })).toHaveAttribute('href', '/auth/second-factor')
  await expect(page.getByRole('link', { name: 'Set up your authenticator app' })).toHaveCount(0)
  await page.goto('/auth/second-factor')
  await streamed(page)
  const form = page.getByTestId('second-factor-form')
  await form.getByLabel('Six digit code').fill(codeFor(STORE_E2E_OWNER_TOTP))
  await form.getByRole('button', { name: 'Confirm code' }).click()
  await expect(page).toHaveURL(/\/app$/)

  for (const width of [390, 1440] as const) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/app/team')
    await streamed(page)
    /* One officer card (the upload and its acceptance are one officer), and every member by name. */
    const officers = page.getByTestId('named-officers').getByRole('listitem')
    await expect(officers).toHaveCount(1)
    await expect(officers).toContainText(STORE_E2E_PEOPLE.officer.displayName)
    await expect(officers).not.toContainText('Approval not recorded yet')
    for (const person of [STORE_E2E_PEOPLE.owner, STORE_E2E_PEOPLE.officer, STORE_E2E_PEOPLE.agent]) await expect(page.locator('main')).toContainText(person.displayName)
    await expect(page.locator('main')).not.toContainText('Name not on file')
    const request = page.getByTestId('second-factor-reset')
    await expect(request).toHaveCount(1)
    await expect(request).toContainText(STORE_E2E_PEOPLE.officer.displayName)
    await expect(request.getByRole('button', { name: 'Approve reset' })).toBeVisible()
    await noSideScroll(page)
    if (width === 1440) await holdsDesktopLayout(page, '/app/team')
    await shot(page, 'team-reset', width)
  }
  await page.getByTestId('second-factor-reset').getByRole('button', { name: 'Approve reset' }).click()
  await expect(page.getByText('Reset approved. They set up a new app at their next sign-in.').first()).toBeVisible()
  await page.reload()
  await streamed(page)
  await expect(page.getByTestId('second-factor-reset')).toHaveCount(0)

  /* The officer's old app no longer opens anything: the next sign-in asks them to set up a new one. */
  await page.context().clearCookies()
  await signIn(page, STORE_E2E_PEOPLE.officer.email, STORE_E2E_PASSWORD)
  await expect(page).toHaveURL(/\/auth\/second-factor$/)
  await expect(page.getByTestId('second-factor')).toHaveAttribute('data-step', 'enrol')
  await page.getByTestId('second-factor-start').click()
  const fresh = (await page.getByTestId('second-factor-secret').innerText()).trim()
  expect(fresh).toMatch(/^[A-Z2-7]{32}$/)
  expect(fresh).not.toBe(secret)
  const enrol = page.getByTestId('second-factor-form')
  await enrol.getByLabel('Six digit code').fill(codeFor(secret))
  await enrol.getByRole('button', { name: 'Confirm code' }).click()
  await expect(page.getByTestId('form-error')).toHaveText('This code did not work. Enter the six digits your app shows now.')
  await enrol.getByLabel('Six digit code').fill(codeFor(fresh))
  await enrol.getByRole('button', { name: 'Confirm code' }).click()
  await expect(page).toHaveURL(/\/console$/)
})

/*
 * Screens pass: the supabase-mode branch of acceptInvitationAction in a browser. The agent signs in with
 * the fake provider at aal1 (an agent needs no second factor, so the workspace opens), accepts the admin
 * invitation of a second brokerage (written by scripts/store-e2e-setup.ts, as the email would carry it),
 * and is sent to the set-up step, not to a gate asking for a code they never had.
 */
test('an agent at aal1 accepts an admin invitation and lands on the set-up step', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, STORE_E2E_PEOPLE.agent.email, STORE_E2E_PASSWORD)
  await expect(page).toHaveURL(/\/app$/)
  await page.goto(`/invite/${STORE_E2E_INVITATION_TOKEN}`)
  await streamed(page)
  await expect(page.getByRole('heading', { name: 'Accept with the account you are signed in to' })).toBeVisible()
  await noSideScroll(page)
  await page.getByTestId('invite-accept-form').getByRole('button', { name: 'Accept invitation' }).click()
  await page.waitForURL('**/auth/second-factor')
  await streamed(page)
  await expect(page.getByTestId('second-factor')).toHaveAttribute('data-step', 'enrol')
  for (const width of [390, 1440] as const) {
    await page.setViewportSize({ width, height: 900 })
    /* At aal1 the brokerage just joined stays closed, and the gate asks to set an app up, not for a code. */
    const response = await page.goto('/app/team')
    await streamed(page)
    const gate = page.getByTestId('not-for-you')
    await expect(gate).toBeVisible()
    await expect(gate.getByRole('link', { name: 'Set up your authenticator app' })).toHaveAttribute('href', '/auth/second-factor')
    await expect(gate.getByRole('link', { name: 'Enter your code' })).toHaveCount(0)
    const html = (await response?.text()) ?? ''
    expect(html).not.toContain('Demo Store Two Owner')
    expect(html).not.toContain('owner@demo-store-two.test')
    expect(html).not.toMatch(REPORT_WORDS)
    await noSideScroll(page)
    await shot(page, 'second-factor-gate-set-up', width)
    await gate.getByRole('link', { name: 'Set up your authenticator app' }).click()
    await expect(page).toHaveURL(/\/auth\/second-factor$/)
    await expect(page.getByTestId('second-factor')).toHaveAttribute('data-step', 'enrol')
  }
  /* Replay: the link the email carried is spent once accepted; it offers no second acceptance. */
  await page.goto(`/invite/${STORE_E2E_INVITATION_TOKEN}`)
  await streamed(page)
  await expect(page.getByTestId('invite-closed')).toBeVisible()
  await expect(page.getByTestId('invite-accept-form')).toHaveCount(0)
})
