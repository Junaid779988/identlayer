/**
 * Retention on a console record (jobs pass), through the running app: the
 * panel at 390 and 1440, a legal hold placed and released by the officer, and
 * nothing of it reaching an agent.
 *
 *   E2E_PORT=3344 E2E_DATA_NAME=jobs-retention-e2e NEXT_DIST_DIR=.next-jobs-retention-e2e \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next dev -p 3344' \
 *   node_modules/.bin/playwright test --project=retention
 */
import { expect, test, type Page } from '@playwright/test'
import { holdsDesktopLayout, seedInfo, signInAs, streamed } from './helpers'

async function noSidewaysScroll(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0)
}

test.describe.configure({ mode: 'serial' })

test('the officer reads retention, places and releases a legal hold; the agent learns nothing', async ({ page, browser }, testInfo) => {
  const dealId = seedInfo().deals['creekVista']!
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'officer')
  await page.goto(`/console/decisions/${dealId}#retention`)
  await streamed(page)
  const panel = page.getByTestId('retention-panel')
  await expect(panel).toBeVisible()
  await expect(page.getByTestId('purge-off')).toBeVisible()
  await holdsDesktopLayout(page, 'deal page')
  await panel.screenshot({ path: testInfo.outputPath('jobs-retention-1440.png') })

  await page.getByTestId('place-legal-hold').getByLabel('Reason', { exact: true }).fill('Demo court order')
  await page.getByRole('button', { name: 'Place legal hold' }).click()
  await expect(page.getByTestId('legal-holds')).toContainText('Demo court order')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await streamed(page)
  await expect(page.getByTestId('legal-holds')).toBeVisible()
  await noSidewaysScroll(page, 'deal page at 390')
  await page.getByTestId('retention-panel').screenshot({ path: testInfo.outputPath('jobs-retention-390.png') })

  /* The agent's deal page and its router payload carry nothing of the hold. */
  const agent = await browser.newPage()
  await signInAs(agent, 'agent')
  const response = await agent.goto(`/app/deals/${dealId}`)
  await streamed(agent)
  const body = (await response?.text()) ?? ''
  /* "retention" alone appears in dev-mode module paths of this run's dist directory, so the words of the panel are checked. */
  expect(body).not.toMatch(/legal hold|court order|keep until|retention events/i)

  await page.getByLabel('Reason for the release').fill('Demo order lifted')
  await page.getByRole('button', { name: 'Release legal hold' }).click()
  await expect(page.getByTestId('legal-holds')).toContainText('Demo order lifted')
  await noSidewaysScroll(page, 'deal page at 390 after release')
})
