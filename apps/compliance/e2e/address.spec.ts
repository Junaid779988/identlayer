/**
 * The address pass, through the running app (11 December 2026): the
 * workspace deal page's link panel names when a link sent now stops working,
 * under the lifetime the organisation chose, as a Dubai date ("It works
 * until {date}"), and no longer says three days whatever was chosen. Checked
 * with a choice other than the three day default: one week.
 *
 * It runs on its own server, port and data directory:
 *
 *   NEXT_DIST_DIR=.next-address node_modules/.bin/next build
 *   CMD='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3382'
 *   E2E_PORT=3382 E2E_DATA_NAME=address-e2e NEXT_DIST_DIR=.next-address E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=address
 */
import { expect, test, type Page } from '@playwright/test'
import { seedInfo, signInAs, streamed } from './helpers'

test.describe.configure({ mode: 'serial' })
test.setTimeout(120_000)

const shown = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true })

async function open(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'networkidle' })
  await streamed(page)
}

/** The Dubai date as the app writes it (src/i18n/format.ts, formatDate). */
const dubaiDate = (at: Date) => new Intl.DateTimeFormat('en-AE-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dubai' }).format(at)

test('the deal page names the real expiry of a link sent now, under a one week lifetime', async ({ page }) => {
  await signInAs(page, 'owner')
  await open(page, '/app/settings')
  const form = shown(page, 'link-defaults-form')
  await form.getByRole('radio', { name: /One week/ }).click()
  await form.getByRole('button', { name: 'Save link lifetime' }).click()
  await expect(page.getByText('Link lifetime saved').first()).toBeVisible()

  await page.context().clearCookies()
  await signInAs(page, 'agent')
  await open(page, `/app/deals/${seedInfo().deals['marinaGate'] ?? ''}`)
  /* A new party has no link yet, so its panel is open. */
  await page.locator('summary').filter({ hasText: 'Add a party' }).click()
  await page.getByLabel('Full name or company name').fill('Demo Seller Address')
  await page.getByRole('button', { name: 'Add party' }).click()
  await expect(page.getByText('Party added').first()).toBeVisible()
  const before = Date.now()
  await open(page, page.url())
  const after = Date.now()
  const panel = shown(page, 'deal-party').filter({ hasText: 'Demo Seller Address' }).getByTestId('send-link')
  await expect(panel).toBeVisible()
  const week = 168 * 3_600_000
  const possible = new Set([dubaiDate(new Date(before + week)), dubaiDate(new Date(after + week))])
  const text = (await panel.innerText()).replace(/\s+/g, ' ')
  expect([...possible].some((date) => text.includes(`The link opens their own steps. It works until ${date}.`)), text).toBe(true)
  await expect(page.locator('#main-content')).not.toContainText('three days')

  /* Design at both widths (address review): the longer line stays inside its panel and the page does not scroll sideways. */
  for (const width of [390, 1440] as const) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await open(page, page.url())
    const atWidth = shown(page, 'deal-party').filter({ hasText: 'Demo Seller Address' }).getByTestId('send-link')
    await expect(atWidth).toBeVisible()
    const fits = await atWidth.evaluate((panel) => {
      const box = panel.getBoundingClientRect()
      const words = [...panel.querySelectorAll('p')].find((p) => p.textContent?.includes('It works until'))
      const line = words?.getBoundingClientRect()
      return { page: document.documentElement.scrollWidth <= window.innerWidth, inside: line !== undefined && line.left >= box.left - 0.5 && line.right <= box.right + 0.5 }
    })
    expect(fits, String(width)).toEqual({ page: true, inside: true })
    await atWidth.scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath(`send-link-${String(width)}.png`) })
  }
})
