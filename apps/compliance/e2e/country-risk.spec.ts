/**
 * Country pass (11 December 2026): a buyer who lives in a country MoET
 * circular MoET/AML/002/2026 lists is rated with the country reason, shown on
 * the risk meter at 390 and 1440 on the console party page and the deal page,
 * and the reason links to the buyer's answers. It runs on its own server:
 *
 *   NEXT_DIST_DIR=.next-country node_modules/.bin/next build
 *   E2E_PORT=3381 E2E_DATA_NAME=country-e2e NEXT_DIST_DIR=.next-country \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/country-risk-fixtures.ts && node_modules/.bin/next start -p 3381' \
 *   node_modules/.bin/playwright test --project=country-risk
 *
 * With COUNTRY_SHOTS=1 it saves the screens to docs/screens/console at 390 and
 * 1440, device scale factor 2, each under 1.5 MB (e2e/key-screen.ts).
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser } from '@playwright/test'
import { signInAs, streamed } from './helpers'
import { keyScreenWithDetail } from './key-screen'

const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env['COUNTRY_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const
/* The pack's own words for re.high_risk_jurisdiction (core ae-real-estate.ts, RE-058). */
const REASON = 'lives in, is a national of, or is registered in a country on the high-risk country list supplied'

function fixtures(): { dealId: string; partyId: string } {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e', 'country-risk-fixtures.json')
  return JSON.parse(fs.readFileSync(file, 'utf8')) as { dealId: string; partyId: string }
}

async function signedIn(browser: Browser, width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, 'officer')
  return { context, page }
}

test.describe.configure({ mode: 'serial' })

test('the party page: rated high, the country reason on the meter, linked to the buyer\'s answers', async ({ browser }) => {
  const { partyId } = fixtures()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)
    await page.goto(`/console/parties/${partyId}`)
    await streamed(page)
    const card = page.getByTestId('risk-card')
    await expect(card.locator('[role="img"][aria-label^="Rating: "]')).toHaveAttribute('aria-label', /high/i)
    const reason = card.locator('li[data-evidence]').filter({ hasText: REASON })
    await expect(reason).toHaveCount(1)
    await expect(reason).toHaveAttribute('data-evidence', 'answer')
    await expect(reason.locator('a')).toHaveAttribute('href', '#identity')
    if (SHOTS) await keyScreenWithDetail(card, 'console', 'party-country-risk', width)
    await reason.locator('a').click()
    await expect(page).toHaveURL(/#identity$/)
    await context.close()
  }
})

test('the deal page: the buyer\'s card carries the same reason, linked to the party page', async ({ browser }) => {
  const { dealId, partyId } = fixtures()
  for (const width of WIDTHS) {
    const { context, page } = await signedIn(browser, width)
    await page.goto(`/console/decisions/${dealId}`)
    await streamed(page)
    const risk = page.getByTestId('decision-party-risk').first()
    const reason = risk.locator('li[data-evidence]').filter({ hasText: REASON })
    await expect(reason).toHaveCount(1)
    await expect(reason.locator('a')).toHaveAttribute('href', `/console/parties/${partyId}#identity`)
    if (SHOTS) await keyScreenWithDetail(page.getByTestId('decision-party-card').first(), 'console', 'decision-country-risk', width)
    await context.close()
  }
})
