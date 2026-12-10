/**
 * The identity provider screens (sumsub screens pass), through the running
 * app: the provider panel on a console party page, the provider's monitoring
 * alerts on the monitoring page, both at 390 and 1440, and nothing of either
 * reaching an agent. Locally the provider is the simulator, so the panel says
 * so; the Sumsub path itself is tested against the fake Sumsub server in
 * src/server/sumsub-screens.integration.test.ts.
 *
 *   E2E_PORT=3381 E2E_DATA_NAME=sumsub-screens-e2e NEXT_DIST_DIR=.next-sumsub-screens-e2e \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3381' \
 *   node_modules/.bin/playwright test --project=sumsub-screens
 *
 * With SUMSUB_SCREENS_SHOTS=1 it also saves the screens to docs/screens/sumsub
 * at 390 and 1440, device scale factor 2, each under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { E2E_DATA_DIR } from '../playwright.config'
import { holdsDesktopLayout, REPORT_WORDS, signInAs, streamed } from './helpers'

const SHOTS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'sumsub')
const MAX_BYTES = 1.5 * 1024 * 1024

function palmCourtBuyer(): string {
  const seed = JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'seed.json'), 'utf8')) as { parties: Record<string, string> }
  const id = seed.parties['palmCourtBuyer']
  if (id === undefined) throw new Error('The seed has no Palm Court buyer')
  return id
}

async function noSidewaysScroll(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0)
}

/** The whole section, however tall: an element screenshot stops at the window. */
async function shoot(page: Page, selector: string, file: string): Promise<void> {
  const box = await page.locator(selector).evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return { x: Math.max(0, rect.left + window.scrollX - 16), y: Math.max(0, rect.top + window.scrollY - 16), width: rect.width + 32, height: rect.height + 32 }
  })
  await page.screenshot({ path: file, fullPage: true, clip: box })
}

test.describe.configure({ mode: 'serial' })

test('the officer reads what the identity provider holds about a party, and the provider alerts', async ({ page }) => {
  const partyId = palmCourtBuyer()
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'officer')
  await page.goto(`/console/parties/${partyId}#provider`)
  await streamed(page)
  const panel = page.getByTestId('provider-panel')
  await expect(panel).toBeVisible()
  await expect(panel).toContainText('This is the simulator, not a real provider.')
  await expect(page.getByTestId('provider-checks')).toBeVisible()
  await expect(page.getByTestId('provider-screenings')).toBeVisible()
  await holdsDesktopLayout(page, 'party page')

  await page.goto('/console/monitoring')
  await streamed(page)
  await expect(page.getByRole('heading', { name: 'Provider monitoring alerts' })).toBeVisible()
  await expect(page.getByTestId('provider-alerts-none')).toContainText('simulator')
  await holdsDesktopLayout(page, 'monitoring page')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/console/parties/${partyId}#provider`)
  await streamed(page)
  await expect(page.getByTestId('provider-panel')).toBeVisible()
  await noSidewaysScroll(page, 'party page at 390')
  /* The simulator note is a sentence the officer must read whole: never cut short with an ellipsis. */
  const note = page.getByTestId('provider-panel').getByText('Nothing here came from one.')
  await expect(note).toBeVisible()
  const cut = await note.evaluate((element) => {
    for (let node: HTMLElement | null = element as HTMLElement; node !== null && node.dataset['testid'] !== 'provider-panel'; node = node.parentElement) {
      if (node.scrollWidth > node.clientWidth + 1) return true
    }
    return false
  })
  expect(cut, 'the simulator note is cut short at 390').toBe(false)
  await page.goto('/console/monitoring')
  await streamed(page)
  await noSidewaysScroll(page, 'monitoring page at 390')
})

test('an agent gets none of it: not the panel, not the alerts, not a copied document', async ({ page }) => {
  const partyId = palmCourtBuyer()
  await signInAs(page, 'agent')
  for (const address of [`/console/parties/${partyId}`, '/console/monitoring']) {
    const response = await page.request.get(address, { maxRedirects: 0 })
    const body = await response.text()
    expect(body, address).not.toContain('Identity provider')
    expect(body, address).not.toContain('Provider monitoring alerts')
    expect(body, address).not.toContain('provider-panel')
  }
  const document = await page.request.get(`/console/parties/${partyId}/provider-documents/${'a'.repeat(64)}`, { maxRedirects: 0 })
  expect(document.status()).toBe(404)
  expect(await document.text()).toBe('')
  /* The agent's own party page says nothing of the provider's screening. */
  await page.goto(`/app/parties/${partyId}`)
  await streamed(page)
  const text = (await page.locator('main').innerText()).toString()
  expect(text).not.toMatch(/Identity provider|monitoring alert|copied from the provider/i)
  expect(text).not.toMatch(REPORT_WORDS)
})

test('screenshots at 390 and 1440', async ({ browser }) => {
  test.skip(process.env['SUMSUB_SCREENS_SHOTS'] !== '1', 'Set SUMSUB_SCREENS_SHOTS=1 to save the screens')
  fs.mkdirSync(SHOTS, { recursive: true })
  const partyId = palmCourtBuyer()
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    await signInAs(page, 'officer')
    await page.goto(`/console/parties/${partyId}#provider`)
    await streamed(page)
    const panel = page.getByTestId('provider-panel')
    await expect(panel).toBeVisible()
    const panelShot = path.join(SHOTS, `provider-panel-${String(width)}.png`)
    await shoot(page, 'section#provider', panelShot)
    await page.goto('/console/monitoring')
    await streamed(page)
    const alertsShot = path.join(SHOTS, `monitoring-alerts-${String(width)}.png`)
    await shoot(page, 'section#provider-alerts', alertsShot)
    for (const file of [panelShot, alertsShot]) expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
    await context.close()
  }
})
