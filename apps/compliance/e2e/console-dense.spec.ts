/**
 * Console and docs pass: dense mode on the console's lists (brief 6.2, 6.7),
 * remembered per person, on the console and the desk's client console; the
 * field-by-field copy view on a report draft (brief 14); the admin usage
 * chart with its table. It runs on its own server with the desk demo seed:
 *
 *   NEXT_DIST_DIR=.next-console-dense node_modules/.bin/next build
 *   E2E_PORT=3384 E2E_DATA_NAME=console-dense-e2e NEXT_DIST_DIR=.next-console-dense \
 *   E2E_SERVER_COMMAND='IDENTLAYER_SEED_DESK_DEMO=1 node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3384' \
 *   node_modules/.bin/playwright test --project=console-dense
 *
 * With CONSOLE_SHOTS=1 it also saves screens to docs/screens/console at 390
 * and 1440, device scale factor 2, each under 1.5 MB: the dense queue and
 * matches, the copy view, the admin usage chart, the retention panel and
 * billing with a live subscription on record.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { E2E_DATA_DIR } from '../playwright.config'
import { holdsDesktopLayout, seedInfo, signInAs, streamed } from './helpers'

const SHOTS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'console')
const MAX_BYTES = 1.5 * 1024 * 1024
const LISTS = [
  { path: '/console/queue', table: 'queue-table' },
  { path: '/console/matches', table: 'matches-waiting-table' },
  { path: '/console/parties', table: 'parties-table' },
  { path: '/console/decisions', table: 'decisions-waiting-table' },
  { path: '/console/reports', table: 'report-drafts-table' },
] as const

async function noSidewaysScroll(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0)
}

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

function denseSwitch(page: Page) {
  return page.getByRole('switch', { name: 'Dense table' })
}

/** Flips the switch and waits for the choice to be saved (a server action), so the next page reads it. */
async function toggle(page: Page): Promise<void> {
  const saved = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().startsWith(page.url().split('#')[0] ?? ''))
  await denseSwitch(page).click()
  await saved
}

/** The whole section, however tall: an element screenshot stops at the window. */
async function shoot(page: Page, selector: string, file: string): Promise<void> {
  const box = await page.locator(selector).first().evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return { x: Math.max(0, rect.left + window.scrollX - 16), y: Math.max(0, rect.top + window.scrollY - 16), width: rect.width + 32, height: rect.height + 32 }
  })
  await page.screenshot({ path: file, fullPage: true, clip: box })
  expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

async function firstReportDraft(page: Page): Promise<string> {
  await open(page, '/console/reports')
  const href = await page.locator('[data-testid="report-drafts"], [data-testid="report-drafts-table"]').locator('a[href^="/console/reports/"]').first().getAttribute('href')
  if (href === null) throw new Error('The seed has no report draft')
  return href
}

test.describe.configure({ mode: 'serial' })

test('the officer switches every console list to the dense table, and it stays for them only', async ({ page, browser }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'officer')
  await open(page, '/console/queue')
  await expect(page.getByTestId('queue')).toBeVisible()
  await expect(denseSwitch(page)).toHaveAttribute('aria-checked', 'false')
  await toggle(page)
  await expect(page.getByTestId('queue-table')).toBeVisible()
  await expect(page.getByTestId('queue')).toHaveCount(0)

  /* Every list opens dense now, after a reload too, without asking again. */
  for (const list of LISTS) {
    await open(page, list.path)
    await expect(denseSwitch(page), list.path).toHaveAttribute('aria-checked', 'true')
    const table = page.getByTestId(list.table)
    await expect(table, list.path).toBeVisible()
    await expect(table.locator('tbody tr').first(), list.path).toBeVisible()
    await holdsDesktopLayout(page, list.path)
  }

  /* Sorting is a real button that reports its state. */
  await open(page, '/console/parties')
  const header = page.getByTestId('parties-table').locator('th', { hasText: 'Name' })
  await header.getByRole('button').click()
  await expect(header).toHaveAttribute('aria-sort', 'ascending')
  const names = await page.getByTestId('parties-table').locator('tbody tr td:first-child').allInnerTexts()
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))

  /* The deputy on the same browser keeps their own choice: cards. */
  const context = page.context()
  const deputy = await context.newPage()
  await signInAs(deputy, 'deputy')
  await open(deputy, '/console/queue')
  await expect(denseSwitch(deputy)).toHaveAttribute('aria-checked', 'false')
  await expect(deputy.getByTestId('queue')).toBeVisible()
  await deputy.close()

  /* A fresh browser for the officer starts on cards: the choice is a cookie on this browser, not a record. */
  const other = await browser.newPage()
  await signInAs(other, 'officer')
  await open(other, '/console/queue')
  await expect(other.getByTestId('queue')).toBeVisible()
  await other.close()
})

test('the dense tables fit a 390px phone without sideways scrolling, and cards come back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signInAs(page, 'officer')
  await open(page, '/console/matches')
  if ((await denseSwitch(page).getAttribute('aria-checked')) !== 'true') await toggle(page)
  for (const list of LISTS) {
    await open(page, list.path)
    await expect(page.getByTestId(list.table)).toBeVisible()
    await noSidewaysScroll(page, `${list.path} at 390`)
  }
  await toggle(page)
  await expect(page.getByTestId('report-drafts')).toBeVisible()
  await open(page, '/console/queue')
  await expect(page.getByTestId('queue')).toBeVisible()
})

test('the managed officer gets the same switch on the client console', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'managed-officer')
  await open(page, '/desk')
  await page.locator('[data-testid="clients"] li[data-client="Demo Estates"]').getByTestId('open-console').getByRole('button').click()
  await page.waitForURL('**/desk/console')
  await open(page, '/desk/console/parties')
  await expect(denseSwitch(page)).toHaveAttribute('aria-checked', 'false')
  await toggle(page)
  await expect(page.getByTestId('parties-table')).toBeVisible()
  /* Links in the table stay inside the desk. */
  const hrefs = await page.getByTestId('parties-table').locator('a').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))
  expect(hrefs.length).toBeGreaterThan(0)
  for (const href of hrefs) expect(href).toMatch(/^\/desk\/console\//)
  for (const address of ['/desk/console/decisions', '/desk/console/matches', '/desk/console/reports']) {
    await open(page, address)
    await expect(denseSwitch(page), address).toHaveAttribute('aria-checked', 'true')
  }
})

test('a report draft has a field-by-field copy view of what we hold, and says the goAML fields are not confirmed', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'officer')
  await open(page, await firstReportDraft(page))
  const view = page.getByTestId('copy-view')
  await expect(view).toBeVisible()
  await expect(page.locator('section#copy')).toContainText('open questions 9 and 10')
  const type = view.locator('[data-copy-field="Report type"]')
  await type.getByRole('button', { name: 'Copy Report type' }).click()
  await expect(type.getByRole('button', { name: 'Copy Report type' })).toContainText('Copied')
  const expected = (await type.locator('[data-copy-value]').innerText()).trim()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected)
  /* Every copy button is a real, labelled button. */
  const count = await view.getByRole('button', { name: /^Copy / }).count()
  expect(count).toBeGreaterThan(3)
})

test('an agent gets neither the dense lists nor the copy view, even with the officer\'s address and a dense cookie', async ({ page, browser }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'officer')
  const draft = await firstReportDraft(page)
  const grounds = (await (async () => {
    await open(page, draft)
    return page.getByTestId('copy-view').locator('[data-copy-field="Your grounds"] [data-copy-value]').innerText()
  })()).trim()
  expect(grounds.length).toBeGreaterThan(10)
  const agent = await browser.newContext()
  const agentPage = await agent.newPage()
  await signInAs(agentPage, 'agent')
  await agent.addCookies([{ name: 'il_console_view', value: 'user-demo-agent~table', url: page.url() }])
  for (const address of [draft, '/console/reports', '/console/queue', '/desk/console/reports']) {
    const response = await agentPage.request.get(address, { maxRedirects: 0 })
    const body = await response.text()
    expect(body, address).not.toContain(grounds)
    expect(body, address).not.toContain('copy-view')
    expect(body, address).not.toMatch(/report-drafts-table|queue-table/)
  }
  await agent.close()
})

test('the platform team sees checks per month as a chart, with the same figures in a table', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'platform-admin')
  await open(page, '/admin/usage')
  const history = page.getByTestId('usage-history')
  await expect(history).toBeVisible()
  const chart = page.getByTestId('usage-chart')
  await expect(chart).toBeVisible()
  await expect(chart.locator(':scope > div[role="img"]')).toHaveAttribute('aria-label', /identity checks and screenings per month/i)
  await expect(chart.locator('.recharts-bar-rectangle').first()).toBeVisible()
  await page.getByTestId('usage-history-table').locator('summary').click()
  await expect(page.getByTestId('usage-history-table').locator('tbody tr')).toHaveCount(6)
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '/admin/usage')
  await expect(page.getByTestId('usage-chart')).toBeVisible()
  await noSidewaysScroll(page, 'admin usage at 390')
})

async function shotContext(browser: Browser, width: number) {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
  return { context, page: await context.newPage() }
}

test('screenshots at 390 and 1440', async ({ browser }) => {
  test.skip(process.env['CONSOLE_SHOTS'] !== '1', 'Set CONSOLE_SHOTS=1 to save the screens')
  test.setTimeout(180_000)
  fs.mkdirSync(SHOTS, { recursive: true })
  const billingFile = path.join(E2E_DATA_DIR, 'billing.json')
  fs.writeFileSync(
    billingFile,
    JSON.stringify([
      {
        kind: 'subscription',
        id: 'DEMO-evt_demo_console_shot',
        orgId: 'org-demo-realty',
        sourceId: 'evt_demo_console_shot',
        customerId: 'cus_DEMO_realty',
        subscriptionId: 'sub_DEMO_realty',
        status: 'active',
        quantity: 40,
        planId: 'brokerage_managed',
        managedService: true,
        periodStart: '2026-12-01T00:00:00.000Z',
        periodEnd: '2027-01-01T00:00:00.000Z',
        observedAt: new Date().toISOString(),
        recordedAt: new Date().toISOString(),
      },
    ]),
    'utf8',
  )
  const dealId = seedInfo().deals['creekVista']!
  try {
    for (const width of [390, 1440]) {
      const { context, page } = await shotContext(browser, width)
      await signInAs(page, 'officer')
      await open(page, '/console/queue')
      if ((await denseSwitch(page).getAttribute('aria-checked')) !== 'true') await toggle(page)
      await expect(page.getByTestId('queue-table')).toBeVisible()
      await page.screenshot({ path: path.join(SHOTS, `queue-dense-${String(width)}.png`), fullPage: true })
      await open(page, '/console/matches')
      await expect(page.getByTestId('matches-waiting-table')).toBeVisible()
      await page.screenshot({ path: path.join(SHOTS, `matches-dense-${String(width)}.png`), fullPage: true })
      await open(page, '/console/reports')
      await page.screenshot({ path: path.join(SHOTS, `reports-dense-${String(width)}.png`), fullPage: true })
      await open(page, await firstReportDraft(page))
      await shoot(page, 'section#copy', path.join(SHOTS, `report-copy-view-${String(width)}.png`))
      await open(page, `/console/decisions/${dealId}#retention`)
      await expect(page.getByTestId('retention-panel')).toBeVisible()
      await shoot(page, '[data-testid="retention-panel"]', path.join(SHOTS, `retention-panel-${String(width)}.png`))
      await context.close()

      const admin = await shotContext(browser, width)
      await signInAs(admin.page, 'platform-admin')
      await open(admin.page, '/admin/usage')
      await expect(admin.page.getByTestId('usage-chart')).toBeVisible()
      await admin.page.getByTestId('usage-history-table').locator('summary').click()
      await shoot(admin.page, '[data-testid="usage-history"]', path.join(SHOTS, `admin-usage-chart-${String(width)}.png`))
      await admin.context.close()

      const owner = await shotContext(browser, width)
      await signInAs(owner.page, 'owner')
      await open(owner.page, '/app/billing')
      await expect(owner.page.getByTestId('subscription')).toContainText('Active')
      await owner.page.screenshot({ path: path.join(SHOTS, `billing-subscription-on-record-${String(width)}.png`), fullPage: true })
      await owner.context.close()
    }
    for (const file of fs.readdirSync(SHOTS)) expect(fs.statSync(path.join(SHOTS, file)).size, file).toBeLessThan(MAX_BYTES)
  } finally {
    fs.rmSync(billingFile, { force: true })
  }
})
