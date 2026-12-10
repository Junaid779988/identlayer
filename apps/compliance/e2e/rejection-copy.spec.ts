/**
 * What an agent sees when Sumsub rejects a party (webhook pass, critic
 * finding 7), through the running app: a FINAL rejection and a RED one with
 * a label the app does not hold for the officer (`HIGH_RISK`), on the deal
 * and the party page, at 390 and 1440. Sumsub's FINAL "indicates a final
 * rejection" and only RETRY lets applicants "resubmit their documents"
 * (https://docs.sumsub.com/docs/receive-and-interpret-results-via-api, read
 * 10 December 2026), so neither may tell the agent the person was asked to
 * try again; both read the same, and name nothing of Sumsub's answer.
 * src/server/agent-rejection-copy.integration.test.ts pins the same words
 * from the use cases. Whether agents should see even this is question 229.
 *
 * It runs on its own server, with the fixture on top of the seed:
 *
 *   NEXT_DIST_DIR=.next-webhook node_modules/.bin/next build
 *   E2E_PORT=3382 E2E_DATA_NAME=webhook-e2e NEXT_DIST_DIR=.next-webhook \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/rejection-copy-fixtures.ts && node_modules/.bin/next start -p 3382' \
 *   node_modules/.bin/playwright test --project=rejection-copy
 *
 * With REJECTION_SHOTS=1 it saves the party page to docs/screens/workspace
 * (`party-identity-not-confirmed-{390,1440}.png`), device scale factor 2,
 * each under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test'
import { signInAs, streamed } from './helpers'

const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env['REJECTION_SHOTS'] === '1'
const SCREENS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'workspace')
const MAX_BYTES = 1.5 * 1024 * 1024
const WIDTHS = [390, 1440] as const

const WORDS = {
  stage: 'Identity not confirmed',
  hint: 'Their identity check did not confirm who they are. Their link still works and shows them what to do next.',
  ring: 'Identity: Not confirmed',
}
/* Sumsub's answer, its kind and its labels, and the words the old copy used. */
const NEVER = [/\bRED\b/, /FINAL/, /RETRY/, /FORGERY/, /HIGH_RISK/, /SANCTIONS/, /reject/i, /asked to try again/i, /try again/i]

type Fixtures = { final: { dealId: string; partyId: string }; highRisk: { dealId: string; partyId: string } }

function fixtures(): Fixtures {
  const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'e2e', 'rejection-copy-fixtures.json')
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Fixtures
}

async function signedIn(browser: Browser, width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await signInAs(page, 'agent')
  return { context, page }
}

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

async function nothingOfTheAnswer(page: Page): Promise<void> {
  const text = await page.locator('#main-content').innerText()
  for (const word of NEVER) expect(text, String(word)).not.toMatch(word)
}

async function noSidewaysScroll(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0)
}

for (const kind of ['final', 'highRisk'] as const) {
  test(`the agent reads the same true words for a ${kind === 'final' ? 'FINAL rejection' : 'RED rejection labelled HIGH_RISK'}, on the deal and the party page`, async ({ browser }) => {
    const { dealId, partyId } = fixtures()[kind]
    for (const width of WIDTHS) {
      const { context, page } = await signedIn(browser, width)
      await open(page, `/app/deals/${dealId}`)
      const card = page.getByTestId('deal-party')
      await expect(card).toHaveCount(1)
      await expect(card.getByTestId('stage')).toHaveText(WORDS.stage)
      await expect(card.getByText(WORDS.hint, { exact: true })).toBeVisible()
      await expect(card.getByText(WORDS.ring, { exact: true }).first()).toBeAttached()
      await nothingOfTheAnswer(page)
      await noSidewaysScroll(page, `deal at ${width}`)

      await open(page, `/app/parties/${partyId}`)
      const main = page.getByTestId('party-page')
      await expect(main.getByTestId('stage')).toHaveText(WORDS.stage)
      await expect(main.getByText(WORDS.hint, { exact: true })).toBeVisible()
      await expect(main.getByTestId('outstanding')).toContainText('Identity')
      await expect(main.getByTestId('outstanding')).toContainText('Not confirmed')
      await nothingOfTheAnswer(page)
      await noSidewaysScroll(page, `party page at ${width}`)

      if (SHOTS && kind === 'final') {
        fs.mkdirSync(SCREENS, { recursive: true })
        const file = path.join(SCREENS, `party-identity-not-confirmed-${width}.png`)
        await page.screenshot({ path: file, fullPage: false })
        expect(fs.statSync(file).size).toBeLessThan(MAX_BYTES)
      }
      await context.close()
    }
  })
}
