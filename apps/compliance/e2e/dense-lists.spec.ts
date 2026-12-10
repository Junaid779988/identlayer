/**
 * Lists pass (10 December 2026): dense mode on the programme lists still
 * without it (policies, training team and courses, inspection history, risk
 * assessment versions) on the console and the desk's client console, with
 * the same switch and the same remembered choice as the other lists (brief
 * 6.2, 6.7); the console home's subtitle (brief 7.1); and, in a browser,
 * the three empty states only the register test held before: the training
 * courses' and a policy's versions' jump buttons and the provider staff
 * engagements' "Open an engagement" (brief 6.7). It runs on its own server,
 * on the desk demo seed plus scripts/lists-empty-fixtures.ts:
 *
 *   NEXT_DIST_DIR=.next-lists node_modules/.bin/next build
 *   E2E_PORT=3383 E2E_DATA_NAME=lists-e2e NEXT_DIST_DIR=.next-lists \
 *   E2E_SERVER_COMMAND='IDENTLAYER_SEED_DESK_DEMO=1 node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/lists-empty-fixtures.ts && node_modules/.bin/next start -p 3383' \
 *   node_modules/.bin/playwright test --project=dense-lists
 *
 * With LISTS_SHOTS=1 it saves the dense tables and the empty states to
 * docs/screens/programme, docs/screens/inspection and docs/screens/csp-auditors
 * at 390 and 1440, device scale factor 2, each under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'
import { signInAs, streamed } from './helpers'

const SCREENS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens')
const MAX_BYTES = 1.5 * 1024 * 1024
const SHOTS = process.env['LISTS_SHOTS'] === '1'

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

function denseSwitch(page: Page) {
  return page.getByRole('switch', { name: 'Dense table' })
}

/** Flips the switch and waits for the choice to be saved (a server action) and the list rendered again. */
async function toggle(page: Page, shown: 'table' | 'cards'): Promise<void> {
  const saved = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().startsWith(page.url().split('#')[0] ?? ''))
  await denseSwitch(page).click()
  await saved
  await expect(page.locator(`[data-view-shown="${shown}"]`).first()).toBeVisible()
}

/** Puts the lists in `view` for this person, if they are not already. The choice is a cookie in this browser, so a new context starts on cards. */
async function inView(page: Page, view: 'table' | 'cards'): Promise<void> {
  const checked = (await denseSwitch(page).getAttribute('aria-checked')) === 'true'
  if (checked !== (view === 'table')) await toggle(page, view)
}

async function signedIn(browser: Browser, persona: Parameters<typeof signInAs>[1], width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, persona)
  return { context, page }
}

async function shot(target: Locator, surface: string, name: string, width: number): Promise<void> {
  if (!SHOTS) return
  const dir = path.join(SCREENS, surface)
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${name}-${width}.png`)
  await target.page().evaluate(() => {
    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      const position = getComputedStyle(element).position
      if (position === 'sticky' || position === 'fixed') element.style.position = 'static'
    }
  })
  await target.scrollIntoViewIfNeeded()
  await target.screenshot({ path: file })
  expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

async function noSidewaysScroll(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0)
}

/** What each programme list shows in each view on a fresh seed: the policy register always has a row per topic, the team has its people. */
const PROGRAMME = [
  { path: '/console/policies', cards: 'policy-register', table: 'policy-register-table' },
  { path: '/console/training', cards: 'training-team', table: 'training-team-table' },
] as const

test.describe.configure({ mode: 'serial' })

test('the console home says how many things need the officer today, as brief 7.1 words it', async ({ page }) => {
  await signInAs(page, 'officer')
  await open(page, '/console')
  /* The subtitle counts what the "Due today" card counts (the Today view), and writes up to nine as a word. */
  const figure = Number((await page.getByTestId('summary-urgent').innerText()).match(/\d+/)?.[0] ?? 'NaN')
  expect(Number.isInteger(figure)).toBe(true)
  const words = ['Nothing needs you today', 'One thing needs you today', 'Two things need you today', 'Three things need you today', 'Four things need you today', 'Five things need you today', 'Six things need you today', 'Seven things need you today', 'Eight things need you today', 'Nine things need you today']
  await expect(page.getByText(words[figure] ?? `${figure} things need you today`, { exact: true })).toBeVisible()
})

test('policies, training, inspection history and risk versions switch to the dense table and stay so for the officer', async ({ page, browser }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'officer')

  /* An inspection pack and a risk assessment draft, so those two lists have rows. */
  await open(page, '/console/inspection')
  await page.getByTestId('empty-export-pack').click()
  await page.getByRole('button', { name: 'Export inspection pack' }).click()
  await page.waitForURL(/\/console\/inspection\/[^/]+$/, { timeout: 60_000 })

  await open(page, '/console/policies')
  await expect(page.getByTestId('policy-register')).toBeVisible()
  await expect(denseSwitch(page)).toHaveAttribute('aria-checked', 'false')
  await toggle(page, 'table')
  const register = page.getByTestId('policy-register-table')
  await expect(register.getByRole('table')).toBeVisible()
  await expect(register.getByRole('columnheader', { name: /Topic/ })).toBeVisible()
  await expect(register.getByRole('link', { name: /Write or upload|Open/ }).first()).toHaveAttribute('href', /^\/console\/policies\//)
  await expect(page.getByTestId('policy-register')).toHaveCount(0)

  /* The same choice on every list, as on the other console lists. */
  for (const list of PROGRAMME) {
    await open(page, list.path)
    await expect(denseSwitch(page)).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByTestId(list.table)).toBeVisible()
    await expect(page.getByTestId(list.cards)).toHaveCount(0)
  }
  await open(page, '/console/inspection')
  await expect(page.getByTestId('inspection-packs-table').getByRole('link', { name: /Open/ }).first()).toHaveAttribute('href', /^\/console\/inspection\//)
  await expect(page.getByTestId('inspection-packs-table').getByRole('row')).toHaveCount(2)
  await expect(page.getByTestId('inspection-packs-table')).toContainText('Matches its record')
  await expect(page.getByTestId('inspection-packs')).toHaveCount(0)
  await open(page, '/console/risk')
  await expect(denseSwitch(page)).toHaveAttribute('aria-checked', 'true')

  /* Remembered for this officer only: the deputy still sees cards. */
  const deputy = await browser.newContext()
  const other = await deputy.newPage()
  await signInAs(other, 'deputy')
  await open(other, '/console/policies')
  await expect(other.getByTestId('policy-register')).toBeVisible()
  await expect(other.getByTestId('policy-register-table')).toHaveCount(0)
  await deputy.close()

  /* Sorting works on the register: the topic header sorts. */
  await open(page, '/console/policies')
  await register.getByRole('button', { name: /Topic/ }).first().click()
  await expect(register.getByRole('columnheader', { name: /Topic/ })).toHaveAttribute('aria-sort', /ascending|descending/)
})

test('a saved risk assessment draft is listed as a version in both views', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'officer')
  await open(page, '/console/risk')
  /* Type only once the builder has hydrated, as a person would (programme.spec.ts). */
  await page.waitForLoadState('networkidle')
  const builder = page.getByTestId('bra-builder').filter({ visible: true })
  await builder.locator('textarea[name="methodology"]').fill('Demo method for the lists pass: likelihood and impact, then controls.')
  await builder.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft saved', { exact: true })).toBeVisible()
  await open(page, '/console/risk')
  await inView(page, 'table')
  const table = page.getByTestId('bra-versions-table')
  await expect(table).toBeVisible()
  await expect(table.getByRole('row')).toHaveCount(2)
  await expect(table).toContainText('Draft')
  await expect(table.getByRole('link', { name: /Open/ }).first()).toHaveAttribute('href', /^\/console\/risk\/versions\/\d+$/)
  await toggle(page, 'cards')
  await expect(page.getByTestId('bra-versions')).toBeVisible()
  await toggle(page, 'table')
})

test('the tables fit a 390px phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signInAs(page, 'officer')
  await open(page, '/console/policies')
  await inView(page, 'table')
  for (const [address, table] of [
    ['/console/policies', 'policy-register-table'],
    ['/console/training', 'training-team-table'],
    ['/console/inspection', 'inspection-packs-table'],
    ['/console/risk', 'bra-versions-table'],
  ] as const) {
    await open(page, address)
    await expect(page.getByTestId(table)).toBeVisible()
    await noSidewaysScroll(page, address)
  }
})

test('the managed officer gets the same switch on the client console lists', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'managed-officer')
  await open(page, '/desk')
  await page.locator('[data-testid="clients"] li[data-client="Demo Estates"]').getByTestId('open-console').getByRole('button').click()
  await page.waitForURL('**/desk/console')
  await open(page, '/desk/console/policies')
  {
    await expect(denseSwitch(page)).toBeVisible()
    await inView(page, 'table')
    await expect(page.getByTestId('policy-register-table')).toBeVisible()
    await expect(page.getByTestId('policy-register-table').getByRole('link').first()).toHaveAttribute('href', /^\/desk\/console\/policies\//)
    for (const [address, table] of [
      ['/desk/console/training', 'training-team-table'],
      ['/desk/console/risk', null],
      ['/desk/console/inspection', null],
    ] as const) {
      await open(page, address)
      await expect(denseSwitch(page)).toHaveAttribute('aria-checked', 'true')
      if (table !== null) await expect(page.getByTestId(table)).toBeVisible()
    }
  }
})

test('training with no course: one button that jumps to the course form and focuses its first field', async ({ browser }) => {
  for (const width of [390, 1440]) {
    const { context, page } = await signedIn(browser, 'deputy', width)
    await open(page, '/console/training')
    await inView(page, 'cards')
    const section = page.locator('#courses')
    const jump = section.getByTestId('empty-add-course')
    await expect(jump).toBeVisible()
    await expect(section.getByRole('link', { name: 'Add a course' })).toHaveCount(1)
    await shot(section, 'programme', 'training-courses-empty', width)
    await jump.click()
    await expect(page.getByTestId('course-form').locator('input[name="title"]')).toBeFocused()
    await context.close()
  }
})

test('a policy with no version: one button that jumps to the editor', async ({ browser }) => {
  for (const width of [390, 1440]) {
    const { context, page } = await signedIn(browser, 'deputy', width)
    await open(page, '/console/policies/customer_due_diligence')
    const jump = page.getByTestId('empty-write-policy')
    await expect(jump).toBeVisible()
    await shot(jump.locator('xpath=ancestor::section[1]'), 'programme', 'policy-versions-empty', width)
    await jump.click()
    await expect(page.locator('#editor')).toBeInViewport()
    await expect(page.locator('#editor').locator('input:not([type="hidden"]), select, textarea').first()).toBeFocused()
    await context.close()
  }
})

test('provider staff with no engagement: one button to open one', async ({ browser }) => {
  for (const width of [390, 1440]) {
    const { context, page } = await signedIn(browser, 'auditors-staff', width)
    await open(page, '/provider')
    const empty = page.getByTestId('empty-open-engagement')
    await expect(empty).toBeVisible()
    await expect(page.getByTestId('engagement-list')).toHaveCount(0)
    await shot(empty.locator('xpath=ancestor::*[contains(@class,"flex-col")][1]'), 'csp-auditors', 'staff-engagements-empty', width)
    await empty.click()
    await page.waitForURL('**/provider/engagements/new')
    await context.close()
  }
})

/* Lists review: the courses' dense table had never been seen in a browser, the seed has no course. It runs after the empty states, which need none. */
test('a saved course is listed in the courses dense table, and in cards when switched back', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'officer')
  await open(page, '/console/training')
  await inView(page, 'cards')
  await page.waitForLoadState('networkidle')
  const form = page.getByTestId('course-form').filter({ visible: true })
  await form.locator('input[name="title"]').fill('Demo lists course')
  await form.getByRole('checkbox', { name: 'Red flags and how money laundering happens in your business' }).click()
  await form.getByRole('checkbox', { name: 'Agent', exact: true }).click()
  await page.getByRole('button', { name: 'Save course' }).click()
  await expect(page.getByText('Course saved', { exact: true })).toBeVisible()
  await open(page, '/console/training')
  await toggle(page, 'table')
  const table = page.getByTestId('training-courses-table')
  await expect(table.getByRole('row')).toHaveCount(2)
  const row = table.getByRole('row').nth(1)
  await expect(row).toContainText('Demo lists course')
  await expect(row).toContainText('Agent')
  /* Nobody has completed it yet: outstanding, the same status the card shows. */
  await expect(row).toContainText('Outstanding')
  await expect(row.getByRole('link', { name: /Open/ })).toHaveAttribute('href', /^\/console\/training\/[^/]+$/)
  await expect(page.getByTestId('training-courses')).toHaveCount(0)
  await toggle(page, 'cards')
  await expect(page.getByTestId('training-courses').locator('[data-course]')).toContainText('Outstanding')
  await expect(table).toHaveCount(0)
})

test('screenshots of the dense tables at 390 and 1440', async ({ browser }) => {
  test.skip(!SHOTS, 'LISTS_SHOTS=1 saves the screens')
  for (const width of [390, 1440]) {
    const { context, page } = await signedIn(browser, 'officer', width)
    await open(page, '/console/policies')
    await inView(page, 'table')
    for (const [address, table, surface, name] of [
      ['/console/policies', 'policy-register-table', 'programme', 'policies-dense'],
      ['/console/training', 'training-team-table', 'programme', 'training-dense'],
      ['/console/inspection', 'inspection-packs-table', 'inspection', 'inspection-history-dense'],
      ['/console/risk', 'bra-versions-table', 'programme', 'risk-versions-dense'],
    ] as const) {
      await open(page, address)
      await shot(page.getByTestId(table), surface, name, width)
    }
    await context.close()
  }
})
