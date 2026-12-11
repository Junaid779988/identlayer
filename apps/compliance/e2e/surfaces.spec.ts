/**
 * The surfaces pass, through the running app (11 December 2026):
 *
 * - Brief 6.5, "Spacing rules: 64 between page sections (96 on marketing
 *   pages); 24 between cards", on the surfaces round 17 left: the admin home,
 *   sign-in and the marketing home, at 390 and 1440 (`src/test/spacing.test.ts`
 *   holds every page root and card list in the source; this checks drawn pages).
 * - Brief 6.6, "Selected adds a 2px cobalt-500 outline": on the console queue,
 *   the match list and the desk queue, the card whose record was opened last
 *   from the list carries the outline when the officer comes back, by the back
 *   link or the browser's back button (`components/shell/OpenedCard.tsx`); no
 *   other card does. None of these lists moves between cards with the arrow
 *   keys, so there is no keyboard selection to check.
 * - The error pages: a real failed request reaches `app/error.tsx` (a page
 *   that throws) and `app/global-error.tsx` (the root layout throws), through
 *   the test-only IDENTLAYER_TEST_ERROR_PAGES switch
 *   (`src/server/test-failure.ts`). Neither shows the error's message, the demo
 *   record it names or a stack line, on screen or in the markup, and "Try
 *   again" calls `retry`: once the failure is cleared the same address renders.
 *
 * With SURFACES_SHOTS=1 it also saves docs/screens/surfaces at 390 and 1440.
 *
 * It runs on its own server, port and data directory:
 *
 *   NEXT_DIST_DIR=.next-surfaces node_modules/.bin/next build
 *   CMD='node_modules/.bin/jiti scripts/seed-reset.ts && IDENTLAYER_TEST_ERROR_PAGES=1 node_modules/.bin/next start -p 3383'
 *   E2E_PORT=3383 E2E_DATA_NAME=surfaces-e2e NEXT_DIST_DIR=.next-surfaces E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=surfaces
 */
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { signInAs, streamed, type PersonaId } from './helpers'

test.describe.configure({ mode: 'serial' })
test.setTimeout(120_000)

const SHOTS = process.env['SURFACES_SHOTS'] === '1'
const ROOT = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'surfaces')
const MAX_BYTES = 1_500_000
const DATA = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e')
const WIDTHS = [390, 1440] as const
/* --cobalt-500 in packages/ui/tokens.css, as the browser computes it. */
const COBALT_500 = 'rgb(59, 91, 253)'

async function open(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: 'networkidle' })
  await streamed(page)
}

async function contextAt(browser: Browser, width: 390 | 1440) {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
  return { context, page: await context.newPage() }
}

async function signedIn(browser: Browser, persona: PersonaId, width: 390 | 1440) {
  const made = await contextAt(browser, width)
  await signInAs(made.page, persona)
  return made
}

async function shot(page: Page, name: string, width: number): Promise<void> {
  if (!SHOTS) return
  fs.mkdirSync(ROOT, { recursive: true })
  const file = path.join(ROOT, `${name}-${String(width)}.png`)
  await page.screenshot({ path: file, fullPage: true, animations: 'disabled', caret: 'hide' })
  expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

/** A page root: the element that holds the page header (the h1) as one of its sections. */
const rootOf = (page: Page): Locator => page.locator('#main-content header:has(h1)').first().locator('xpath=..')

const gapOf = (locator: Locator): Promise<string> => locator.evaluate((element) => getComputedStyle(element).rowGap)

/** The outline a card draws: width, style and colour. */
const outlineOf = (locator: Locator): Promise<string> =>
  locator.evaluate((element) => {
    const style = getComputedStyle(element)
    return `${style.outlineWidth} ${style.outlineStyle} ${style.outlineColor}`
  })

async function onlySelected(cards: Locator, key: string, where: string): Promise<void> {
  const selected = cards.and(cards.page().locator(`[data-open-key="${key}"]`))
  await expect(selected, where).toHaveAttribute('data-selected', '')
  /* An interactive card eases its colours over 150 ms (`transition-colors`), the outline's included. */
  await expect.poll(() => outlineOf(selected), { message: where }).toBe(`2px solid ${COBALT_500}`)
  await expect(cards.and(cards.page().locator('[data-selected]')), where).toHaveCount(1)
  const other = cards.and(cards.page().locator(`:not([data-open-key="${key}"])`)).first()
  if ((await other.count()) > 0) expect(await other.evaluate((element) => getComputedStyle(element).outlineStyle), where).toBe('none')
}

test('brief 6.5: 64 between sections and 24 between cards on the admin home and sign-in, 96 on the marketing home', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await contextAt(browser, width)
    await open(page, '/sign-in')
    expect(await gapOf(rootOf(page)), `sign-in root at ${String(width)}`).toBe('64px')
    expect(await gapOf(page.getByTestId('personas')), `sign-in personas at ${String(width)}`).toBe('24px')
    await shot(page, 'sign-in', width)

    await open(page, '/')
    const sections = page.locator('section.ed-sec')
    expect(await sections.count()).toBeGreaterThan(2)
    /* Every section, the closing (`.ed-talk`) included, and the footer after it (surfaces review: they were 200 and 168). */
    expect(await sections.evaluateAll((all) => all.map((element) => `${element.id} ${getComputedStyle(element).paddingBlockStart}`)), `marketing sections at ${String(width)}`).toEqual(
      await sections.evaluateAll((all) => all.map((element) => `${element.id} 96px`)),
    )
    expect(await page.locator('section.ed-talk').count()).toBe(1)
    expect(await page.locator('.ed-footer').evaluate((element) => getComputedStyle(element).marginBlockStart), `marketing footer at ${String(width)}`).toBe('96px')
    await context.close()

    const admin = await signedIn(browser, 'platform-admin', width)
    await open(admin.page, '/admin')
    const list = admin.page.getByTestId('organisations')
    expect(await gapOf(list), `admin organisations at ${String(width)}`).toBe('24px')
    expect(await gapOf(rootOf(admin.page)), `admin root at ${String(width)}`).toBe('64px')
    await shot(admin.page, 'admin-home', width)
    await admin.context.close()
  }
})

test('brief 6.6: the console queue marks the card of the match review the officer comes back from', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await open(page, '/console/queue')
    const cards = page.getByTestId('queue').locator('[data-open-key]')
    await expect(cards.first()).toBeVisible()
    await expect(page.getByTestId('queue').locator('[data-selected]')).toHaveCount(0)
    const card = page.getByTestId('queue').locator('[data-open-key][data-kind="match_review"]').first()
    const key = (await card.getAttribute('data-open-key')) ?? ''
    expect(key).not.toBe('')
    await card.getByRole('link').click()
    await page.waitForURL((url) => url.pathname.startsWith('/console/matches/') && url.searchParams.get('from') === '/console/queue')
    await streamed(page)
    const back = page.locator('#main-content a').filter({ hasText: 'Back to the queue' }).first()
    await expect(back).toHaveAttribute('href', '/console/queue')
    await back.click()
    await page.waitForURL((url) => url.pathname === '/console/queue')
    await streamed(page)
    await onlySelected(page.getByTestId('queue').locator('[data-open-key]'), key, `queue by the back link at ${String(width)}`)
    await shot(page, 'queue-selected', width)

    /* The browser's back button. */
    await card.getByRole('link').click()
    await page.waitForURL((url) => url.pathname.startsWith('/console/matches/'))
    await streamed(page)
    await page.goBack()
    await page.waitForURL((url) => url.pathname === '/console/queue')
    await streamed(page)
    await onlySelected(page.getByTestId('queue').locator('[data-open-key]'), key, `queue by the back button at ${String(width)}`)
    await context.close()
  }
})

test('brief 6.6: the match list marks the card of the review the officer comes back from', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await open(page, '/console/matches')
    const cards = page.locator('[data-testid^="matches-"] [data-open-key]')
    await expect(cards.first()).toBeVisible()
    const card = cards.first()
    const key = (await card.getAttribute('data-open-key')) ?? ''
    await card.getByRole('link').click()
    await page.waitForURL((url) => url.pathname.startsWith('/console/matches/'))
    await streamed(page)
    await page.locator('#main-content a').filter({ hasText: /^Back to / }).first().click()
    await page.waitForURL((url) => url.pathname === '/console/matches')
    await streamed(page)
    await onlySelected(page.locator('[data-testid^="matches-"] [data-open-key]'), key, `matches at ${String(width)}`)
    await shot(page, 'matches-selected', width)
    await context.close()
  }
})

test('brief 6.6: the desk queue marks the card of the item the desk officer comes back from', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, 'managed-officer', width)
    await open(page, '/desk/queue')
    const cards = page.getByTestId('desk-queue').locator('[data-open-key]')
    await expect(cards.first()).toBeVisible()
    const card = cards.first()
    const key = (await card.getAttribute('data-open-key')) ?? ''
    await card.getByTestId('open-item').getByRole('button').click()
    await page.waitForURL((url) => url.pathname.startsWith('/desk/console'))
    await streamed(page)
    await open(page, '/desk/queue')
    await onlySelected(page.getByTestId('desk-queue').locator('[data-open-key]'), key, `desk queue at ${String(width)}`)
    await shot(page, 'desk-queue-selected', width)
    await context.close()
  }
})

const ARMED = (kind: 'page' | 'root') => path.join(DATA, `test-fail-${kind}`)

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
}

test.describe('the error pages, reached by a failed request', () => {
  test.afterEach(() => {
    fs.rmSync(ARMED('page'), { force: true })
    fs.rmSync(ARMED('root'), { force: true })
  })

  test('a page that fails shows error.tsx with no detail, and "Try again" renders it again once it works', async ({ browser }) => {
    for (const width of WIDTHS) {
      const { context, page } = await contextAt(browser, width)
      fs.writeFileSync(ARMED('page'), '')
      await page.goto('/dev/fail')
      await streamed(page)
      await expect(page.getByTestId('error-page')).toBeVisible()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Something went wrong on our side')
      await noDetail(page, `error.tsx at ${String(width)}`)
      await shot(page, 'error-page', width)
      fs.rmSync(ARMED('page'))
      await page.getByRole('button', { name: 'Try again' }).click()
      await expect(page.getByTestId('test-failure-recovered')).toBeVisible()
      await expect(page.getByTestId('error-page')).toHaveCount(0)
      await context.close()
    }
  })

  test('a root layout that fails shows global-error.tsx with no detail, and "Try again" renders the page once it works', async ({ browser }) => {
    for (const width of WIDTHS) {
      const { context, page } = await contextAt(browser, width)
      fs.writeFileSync(ARMED('root'), '')
      await page.goto('/dev/fail')
      await streamed(page)
      await expect(page.getByTestId('global-error')).toBeVisible()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page could not load')
      await noDetail(page, `global-error.tsx at ${String(width)}`)
      await shot(page, 'global-error-page', width)
      fs.rmSync(ARMED('root'))
      await page.getByRole('button', { name: 'Try again' }).click()
      await expect(page.getByTestId('test-failure-recovered')).toBeVisible()
      await expect(page.getByTestId('global-error')).toHaveCount(0)
      await context.close()
    }
  })

  test('with nothing armed the test page says nothing failed', async ({ page }) => {
    await open(page, '/dev/fail')
    await expect(page.getByTestId('test-failure-recovered')).toBeVisible()
  })
})
