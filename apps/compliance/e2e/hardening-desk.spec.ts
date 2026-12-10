/**
 * Legal holds through the desk (hardening pass, 10 December 2026): the named
 * managed officer places and releases a legal hold on a client party from
 * the desk's client console, with the same form as the console. Runs on the
 * desk demo seed (the managed officer is named for Demo Estates).
 *
 *   E2E_PORT=3383 E2E_DATA_NAME=hardening-desk-e2e NEXT_DIST_DIR=.next-hardening-e2e \
 *   E2E_SERVER_COMMAND='IDENTLAYER_SEED_DESK_DEMO=1 node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3383' \
 *   node_modules/.bin/playwright test --project=hardening-desk
 *
 * With HARDENING_SHOTS=1 it saves the panel to docs/screens/hardening at 390
 * and 1440, device scale factor 2, each under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { signInAs, streamed } from './helpers'

const ESTATES = 'org-demo-estates'
const SHOTS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'hardening')
const MAX_BYTES = 1.5 * 1024 * 1024

function estatesParty(): string {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'hardening-desk-e2e', 'local.json')
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { collections: { parties?: { id: string; orgId: string }[] } }
  const party = (data.collections.parties ?? []).find((row) => row.orgId === ESTATES)
  if (party === undefined) throw new Error('The desk demo seed has no party at Demo Estates')
  return party.id
}

async function openEstates(page: Page): Promise<void> {
  await page.goto('/desk', { waitUntil: 'networkidle' })
  await streamed(page)
  await page.locator('[data-testid="clients"] li[data-client="Demo Estates"]').getByTestId('open-console').getByRole('button').click()
  await page.waitForURL('**/desk/console')
}

async function panelShot(page: Page, width: number): Promise<void> {
  if (process.env['HARDENING_SHOTS'] !== '1') return
  fs.mkdirSync(SHOTS, { recursive: true })
  const target = path.join(SHOTS, `desk-legal-hold-${String(width)}.png`)
  /* A full-page shot clipped to the panel: an element shot scrolls the panel under the sticky header at 390, which then covers its top (review). */
  const box = await page.getByTestId('retention-panel').boundingBox()
  if (box === null) throw new Error('The retention panel is not on the page')
  const scrollY = await page.evaluate(() => window.scrollY)
  await page.screenshot({ path: target, fullPage: true, clip: { x: box.x, y: box.y + scrollY, width: box.width, height: box.height } })
  expect(fs.statSync(target).size, `${target} is over 1.5 MB`).toBeLessThan(MAX_BYTES)
}

test('the named desk officer places and releases a legal hold from the client console', async ({ browser }) => {
  const partyId = estatesParty()
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
  const page = await context.newPage()
  await signInAs(page, 'managed-officer')
  await openEstates(page)
  await page.goto(`/desk/console/parties/${partyId}#retention`)
  await streamed(page)
  await expect(page.getByTestId('retention-panel')).toBeVisible()
  await page.getByTestId('place-legal-hold').getByLabel('Reason', { exact: true }).fill('Demo court order DEMO-CO-0001')
  await page.getByRole('button', { name: 'Place legal hold' }).click()
  await expect(page.getByTestId('legal-holds')).toContainText('Demo court order DEMO-CO-0001')
  await panelShot(page, 1440)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await streamed(page)
  await expect(page.getByTestId('legal-holds')).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
  await panelShot(page, 390)

  await page.getByLabel('Reason for the release').fill('Demo order lifted')
  await page.getByRole('button', { name: 'Release legal hold' }).click()
  await expect(page.getByTestId('legal-holds')).toContainText('Demo order lifted')
  await context.close()
})
