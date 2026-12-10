/**
 * Sumsub pass (10 December 2026): the dealer officer's supplier file lists
 * the supplier's possible screening matches, as the customer file does, so a
 * risk reason resting on one match links to it (brief 6.7: "each linking to
 * its evidence"). Officer only: the sales desk is refused the file. It runs
 * on its own server, with the fixture on top of the seed:
 *
 *   NEXT_DIST_DIR=.next-supplier node_modules/.bin/next build
 *   E2E_PORT=3381 E2E_DATA_NAME=supplier-e2e NEXT_DIST_DIR=.next-supplier \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/supplier-match-fixtures.ts && node_modules/.bin/next start -p 3381' \
 *   node_modules/.bin/playwright test --project=supplier-matches
 *
 * With SUPPLIER_SHOTS=1 it saves the screening section and the meter to
 * docs/screens/dpms at 390 and 1440, device scale factor 2, each under 1.5 MB:
 * the supplier file as a key screen with each in view, and each alone as
 * `-detail` (polish pass).
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Locator, type Page } from '@playwright/test'
import { signInAs, streamed } from './helpers'
import { keyScreenWithDetail } from './key-screen'

const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env['SUPPLIER_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const

function fixtures(): { supplierId: string; listEntryReference: string } {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e', 'supplier-match-fixtures.json')
  return JSON.parse(fs.readFileSync(file, 'utf8')) as { supplierId: string; listEntryReference: string }
}

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

async function signedIn(browser: Browser, persona: Parameters<typeof signInAs>[1], width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, persona)
  return { context, page }
}

/** The supplier file as a key screen with the section in view, and the section alone as `<name>-detail` (polish pass; e2e/key-screen.ts). */
async function shot(_page: Page, name: string, width: number, target: Locator): Promise<void> {
  if (!SHOTS) return
  await keyScreenWithDetail(target, 'dpms', name, width)
}

test('the supplier file lists its match, and the risk reason resting on it opens it', async ({ browser }) => {
  const { supplierId, listEntryReference } = fixtures()
  const address = `/dealer/officer/suppliers/${supplierId}`
  for (const [index, width] of WIDTHS.entries()) {
    const { context, page } = await signedIn(browser, 'dealer-officer', width)
    await open(page, address)
    const matches = page.getByTestId('supplier-matches')
    await expect(matches.getByTestId('supplier-match')).toHaveCount(1)
    await expect(matches).toContainText(listEntryReference)
    await expect(matches).toContainText('Waiting for review')
    if (index === 0) {
      /* Assess once: the sanctions factor rests on the one open match. */
      await page.locator('#risk summary').filter({ hasText: 'Assess risk' }).click()
      await page.locator('#risk').getByRole('button', { name: 'Record assessment', exact: true }).click()
      await expect(page.getByTestId('risk-meter')).toBeVisible({ timeout: 30_000 })
      await page.reload()
      await streamed(page)
    }
    const reason = page.getByTestId('risk').locator('li[data-evidence="screening"]')
    await expect(reason).toHaveCount(1)
    const link = reason.getByRole('link')
    baseExpect(await link.getAttribute('href')).toBe(`#match-${encodeURIComponent(listEntryReference)}`)
    await shot(page, 'supplier-matches', width, page.locator('#screening'))
    await shot(page, 'supplier-risk-meter', width, page.getByTestId('risk'))
    await link.click()
    await expect(page.locator(`[id="match-${encodeURIComponent(listEntryReference)}"]`)).toBeInViewport()
    await context.close()
  }
})

test('the sales desk does not get the supplier file or its matches', async ({ browser }) => {
  const { supplierId, listEntryReference } = fixtures()
  const { context, page } = await signedIn(browser, 'dealer-sales', 1440)
  await open(page, `/dealer/officer/suppliers/${supplierId}`)
  await expect(page.getByTestId('supplier-matches')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText(listEntryReference)
  await context.close()
})
