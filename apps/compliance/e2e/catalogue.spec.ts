/**
 * Catalogue pass (10 December 2026): /design as the living catalogue of brief
 * 6.7 and 6.12. In a browser at 390 and 1440: the logo (lockup and mark, in
 * the brand, ink and white tones, the mark switching to its 16 px drawing),
 * the index tab alone in every sector, the developer portal row (brief 7.4),
 * the console home's three summary cards in the shell (7.1), the new deal
 * wizard's stepper, an upload tile with an image preview, the spine with one
 * entry of each kind (6.7) and one deal as the officer and the agent read it
 * (7.2), the spine and both readers at the same moment of that deal, and a
 * card held in its hover state beside it at rest and selected (cleanup pass). Which components /design must draw is held by
 * `src/design-demo/catalogue.test.tsx`. It runs on its own server:
 *
 *   NEXT_DIST_DIR=.next-catalogue node_modules/.bin/next build
 *   E2E_PORT=3384 E2E_DATA_NAME=catalogue-e2e NEXT_DIST_DIR=.next-catalogue \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3384' \
 *   node_modules/.bin/playwright test --project=catalogue
 *
 * The root error page (`app/global-error.tsx`) shows only when the root
 * layout itself fails, which no request can cause on demand. The last test
 * renders its body (`GlobalErrorBody`, the same element the page renders,
 * printed by `scripts/global-error-markup.tsx`) on a page of this build, so it draws with the build's own fonts and styles, and
 * with CATALOGUE_SHOTS=1 saves it as docs/screens/site-sectors/global-error.
 *
 * With CATALOGUE_SHOTS=1 it saves each new specimen to docs/screens/m1 as
 * `design-<name>-<width>.png`, device scale factor 2, each under 1.5 MB. Like
 * the other /design shots (risk pass), these are sections of the style guide,
 * not key screens.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Locator, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { streamed } from './helpers'

const expect = baseExpect.configure({ timeout: 20_000 })
const SCREENS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens', 'm1')
const MAX_BYTES = 1_500_000
const SHOTS = process.env['CATALOGUE_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const

async function shot(page: Page, name: string, width: number, target: Locator): Promise<void> {
  if (!SHOTS) return
  fs.mkdirSync(SCREENS, { recursive: true })
  const file = path.join(SCREENS, `design-${name}-${width}.png`)
  await target.scrollIntoViewIfNeeded()
  await target.screenshot({ path: file })
  baseExpect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

test('/design catalogues the logo and the states the brief names', async ({ browser }) => {
  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
    const page = await context.newPage()
    await page.goto('/design')
    await streamed(page)

    /* The contents list leads with the logo, and the header draws the lockup. */
    await expect(page.getByRole('navigation', { name: 'On this page' }).getByRole('link').first()).toHaveText('Logo')
    await expect(page.locator('header svg[role="img"]').first()).toHaveAccessibleName('identlayer')

    const logo = page.locator('#logo')
    const lockups = logo.getByTestId('logo-lockup')
    await expect(lockups).toHaveCount(4)
    for (const tone of ['brand', 'ink', 'white']) await expect(logo.locator(`[data-testid="logo-lockup"][data-tone="${tone}"] svg[role="img"]`).first()).toHaveAccessibleName('identlayer')
    await expect(logo.locator('[data-tone="white"] path[fill="#ffffff"]')).toHaveCount(2 * 2 + 2 * 3)
    const marks = logo.getByTestId('logo-mark')
    await expect(marks).toHaveCount(4)
    await expect(marks.locator('svg[viewBox="0 0 16 16"]')).toHaveCount(4)
    await expect(marks.locator('svg[viewBox="0 0 64 64"]')).toHaveCount(8)
    /* Each tone is drawn on a surface it is made for: the white logo only on ink or cobalt. */
    for (const box of await logo.locator('[data-tone="white"]').all()) {
      const background = await box.evaluate((el) => getComputedStyle(el).backgroundColor)
      expect(['rgb(21, 32, 58)', 'rgb(46, 72, 214)']).toContain(background)
    }
    await shot(page, 'logo', width, logo)

    const tabs = page.getByTestId('index-tabs')
    for (const sector of ['Real estate', 'Precious metals and stones', 'Corporate services', 'Auditors and accountants', 'No sector']) await expect(tabs).toContainText(sector)
    await shot(page, 'index-tabs', width, tabs.locator('..'))

    const developer = page.getByTestId('developer-row')
    for (const words of ['Creek Vista', '12 files this month', 'Marina Gate 2', '7 files this month', 'Brokers compliant', '41', '3 need attention']) await expect(developer).toContainText(words)
    await shot(page, 'developer-portal', width, developer.locator('..'))

    const summary = page.getByTestId('shell-summary')
    for (const words of ['Due today', 'Cleared this week', 'Reports ready', 'One draft to review']) await expect(summary).toContainText(words)
    if (width === 1440) {
      /* 8 + 2 + 2 on a wide screen, never identical tiles (brief 6.5 and 7.1). */
      const widths = await summary.locator(':scope > *').evaluateAll((cards) => cards.map((card) => Math.round(card.getBoundingClientRect().width)))
      expect(widths).toHaveLength(3)
      expect(widths[0] ?? 0).toBeGreaterThan(2 * (widths[1] ?? 0))
    }
    await shot(page, 'shell-summary', width, summary)

    const wizard = page.getByTestId('wizard-steppers')
    for (const words of ['Property', 'Payment', 'Parties', 'Check and create', 'Step 1 of 4', 'Step 4 of 4']) await expect(wizard).toContainText(words)
    await shot(page, 'wizard-stepper', width, wizard.locator('..'))

    const upload = page.getByTestId('upload-image')
    await expect(upload.locator('img')).toHaveCount(1)
    await expect(upload).toContainText('Demo-passport-page.svg')
    await shot(page, 'upload-image', width, upload)

    /* A card held in its hover state (cleanup pass): its border is the colour a real interactive card takes under the pointer, and the resting card's is not. */
    const states = page.getByTestId('card-states')
    const border = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).borderTopColor)
    const live = page.locator('#cards [data-testid="card-states"]').locator('xpath=preceding::div[contains(@class,"rounded-index") and contains(@class,"hover:border-ink-3")][1]')
    const frozen = states.locator('[data-hover-specimen]')
    await expect(frozen).toHaveCount(1)
    const resting = await border(states.getByTestId('card-state-rest').locator('.rounded-index'))
    expect(await border(live)).toBe(resting)
    /* The border eases over 150 ms, so wait for the hover colour to settle. */
    await live.hover()
    await expect.poll(() => border(live)).toBe(await border(frozen))
    expect(await border(frozen)).not.toBe(resting)
    await page.mouse.move(0, 0)
    await expect.poll(() => border(live)).toBe(resting)
    for (const words of ['At rest', 'Hover, held still', 'Selected']) await expect(states).toContainText(words)
    await shot(page, 'card-states', width, states.locator('..'))

    const spine = page.getByTestId('spine-kinds')
    for (const words of ['Identity checked', 'Match decision', 'Source of funds uploaded', 'Decision on the buyer, Demo Holdings Ltd: cleared', 'REAR draft prepared', 'Buyer file shared with Demo Developments']) await expect(spine).toContainText(words)
    const officer = page.getByTestId('view-officer')
    const agent = page.getByTestId('view-agent')
    await expect(officer.getByTestId('design-report-marker')).toHaveCount(1)
    /* One deal in one state (cleanup pass): the buyer is cleared, the deal is not decided yet. */
    await expect(officer).toContainText('In progress')
    await expect(officer).not.toContainText('On hold')
    await expect(agent).toContainText('With compliance')
    await expect(agent.getByTestId('design-report-marker')).toHaveCount(0)
    await expect(agent).not.toContainText('REAR')
    await shot(page, 'record-kinds', width, spine.locator('xpath=../..'))

    /* Copy pass (11 December 2026): the buyer flow sample draws the link's own footer, not "Verified with identlayer" (366). */
    const buyer = page.locator('#buyer')
    const footers = buyer.getByTestId('design-link-footer')
    await expect(footers).toHaveCount(2)
    for (const footer of await footers.all()) {
      await expect(footer.locator('span').first()).toHaveText('Runs on')
      await expect(footer.locator('svg[role="img"]')).toHaveAccessibleName('identlayer')
    }
    await expect(buyer).not.toContainText('Verified with')
    await shot(page, 'buyer-footer', width, buyer)
    await context.close()
  }
})

test('the root error page draws in the same visual language', async ({ browser }) => {
  /* Playwright rewrites the JSX of modules a spec imports, so the body is rendered by jiti in its own process. */
  const app = path.resolve(import.meta.dirname, '..')
  const body = execFileSync(path.join(app, 'node_modules', '.bin', 'jiti'), ['scripts/global-error-markup.tsx'], { cwd: app, env: { ...process.env, JITI_JSX: '1' }, encoding: 'utf8' })
  expect(body).toContain('data-testid="global-error"')
  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
    const page = await context.newPage()
    /* Any page of the build carries globals.css and the fonts, as global-error.tsx imports them. */
    await page.goto('/status')
    await streamed(page)
    await page.evaluate((html) => {
      document.title = 'Something went wrong | identlayer'
      document.body.innerHTML = html
    }, body)
    await page.evaluate(() => document.fonts.ready)
    const main = page.getByTestId('global-error')
    await expect(main.getByRole('heading', { level: 1 })).toHaveText('This page could not load')
    await expect(main.getByRole('button', { name: 'Try again' })).toBeVisible()
    await expect(main.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/')
    await expect(main.locator('svg[role="img"]').first()).toHaveAccessibleName('identlayer')
    /* No detail of what failed reaches the screen. */
    await expect(main).not.toContainText(/error|stack|digest/i)
    if (SHOTS) {
      const dir = path.resolve(SCREENS, '..', 'site-sectors')
      const file = path.join(dir, `global-error-${width}.png`)
      await page.screenshot({ path: file })
      baseExpect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
    }
    await context.close()
  }
})
