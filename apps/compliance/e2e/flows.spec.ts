/**
 * Flows pass: the new deal wizard (brief 6.7, 7.6), the buyer's status page
 * after sending (brief 7.3, 7.6, open question 164), the file spine on a
 * shared buyer file (brief 6.7) and dense mode on the desk's queues. It runs
 * on its own server with the desk demo seed:
 *
 *   NEXT_DIST_DIR=.next-flows-e2e node_modules/.bin/next build
 *   E2E_PORT=3382 E2E_DATA_NAME=flows-e2e NEXT_DIST_DIR=.next-flows-e2e \
 *   E2E_SERVER_COMMAND='IDENTLAYER_SEED_DESK_DEMO=1 node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3382' \
 *   node_modules/.bin/playwright test --project=flows
 *
 * With FLOWS_SHOTS=1 it also saves the new screens to docs/screens/<surface>
 * at 390 and 1440, device scale factor 2, each under 1.5 MB.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test'
import { REPORT_WORDS, seedInfo, signInAs, streamed } from './helpers'

const expect = baseExpect.configure({ timeout: 20_000 })
const SCREENS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens')
const MAX_BYTES = 1.5 * 1024 * 1024
const SHOTS = process.env['FLOWS_SHOTS'] === '1'
const WIDTHS = [390, 1440] as const

test.describe.configure({ mode: 'serial' })
test.setTimeout(180_000)

async function as(browser: Browser, width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2 })
  return { context, page: await context.newPage() }
}

async function open(page: Page, address: string): Promise<void> {
  await page.goto(address)
  await streamed(page)
}

async function noSidewaysScroll(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0)
}

async function shot(page: Page, surface: string, name: string, width: number): Promise<void> {
  await noSidewaysScroll(page, `${surface}/${name} at ${width}`)
  if (!SHOTS) return
  await page.evaluate(() => document.fonts.ready)
  /* The dev server's own badge is not part of the product. */
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  /* From the top, so a sticky header sits where it belongs in a full-page shot. */
  await page.evaluate(() => window.scrollTo(0, 0))
  const file = path.join(SCREENS, surface, `${name}-${width}.png`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await page.screenshot({ path: file, fullPage: true, animations: 'disabled', caret: 'hide' })
  expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

const stepTitle = (page: Page) => page.getByTestId('new-deal-step-title')

test('an agent starts a deal step by step, with the keyboard, and nothing typed is lost', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await as(browser, width)
    await signInAs(page, 'agent')
    await open(page, '/app/deals/new')
    const form = page.getByTestId('new-deal-form')
    await expect(form).toHaveAttribute('data-step', 'property')
    await expect(page.getByText('Step 1 of 4')).toBeVisible()
    await expect(page.locator('ol[aria-label="Steps for a new deal"] li[aria-current="step"]')).toHaveCount(1)
    await shot(page, 'workspace', 'new-deal-property', width)

    /* An empty step says what is missing and does not move on. */
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByText('Enter the community or building name.')).toBeVisible()
    await expect(form).toHaveAttribute('data-step', 'property')

    await page.getByRole('combobox', { name: 'Emirate' }).click()
    await page.getByRole('option', { name: 'Dubai' }).click()
    await page.getByLabel('Community or building').fill('Demo Wizard Gardens')
    await page.getByLabel('Unit', { exact: true }).fill(`W-${width}`)
    /* Enter continues, as on any form. */
    await page.getByLabel('Unit', { exact: true }).press('Enter')
    await expect(stepTitle(page)).toHaveText('Payment')
    await expect(stepTitle(page)).toBeFocused()
    await page.getByLabel('Price in AED').fill('not a price')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByText('Enter the price in digits, for example 1,850,000.')).toBeVisible()
    await page.getByLabel('Price in AED').fill('2,150,000')
    /* The expected methods: checkboxes, reached and ticked with the keyboard. */
    await page.getByRole('checkbox', { name: 'Bank transfer' }).focus()
    await page.keyboard.press('Space')
    await expect(page.getByRole('checkbox', { name: 'Bank transfer' })).toBeChecked()
    await page.getByRole('checkbox', { name: 'Mortgage' }).check()
    await shot(page, 'workspace', 'new-deal-payment', width)

    /* Back keeps what was typed. */
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(stepTitle(page)).toHaveText('Property')
    await expect(page.getByLabel('Community or building')).toHaveValue('Demo Wizard Gardens')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByLabel('Price in AED')).toHaveValue('2,150,000')
    await expect(page.getByRole('checkbox', { name: 'Mortgage' })).toBeChecked()
    await page.getByRole('button', { name: 'Continue' }).click()

    await expect(stepTitle(page)).toHaveText('Parties')
    await page.getByLabel('Full name or company name').fill(`Demo Wizard Buyer ${width}`)
    await shot(page, 'workspace', 'new-deal-parties', width)
    await page.getByRole('button', { name: 'Continue' }).click()

    await expect(stepTitle(page)).toHaveText('Check and create')
    await expect(page.getByTestId('review-property')).toContainText('Demo Wizard Gardens')
    await expect(page.getByTestId('review-payment')).toContainText('Bank transfer, Mortgage')
    await expect(page.getByTestId('review-parties')).toContainText(`Demo Wizard Buyer ${width}`)
    /* Sentence case (brief 17): never "Change Property". */
    for (const [section, label] of [['property', 'Change property'], ['payment', 'Change payment'], ['parties', 'Change parties']] as const) {
      await expect(page.getByTestId(`review-${section}`).getByRole('button')).toHaveText(label)
    }
    await shot(page, 'workspace', 'new-deal-review', width)
    await page.getByRole('button', { name: 'Create deal' }).click()
    await page.waitForURL((url) => /^\/app\/deals\/[^/]+$/.test(url.pathname) && url.pathname !== '/app/deals/new')
    await streamed(page)
    await expect(page.locator('#main-content h1')).toHaveText(`Demo Wizard Gardens, unit W-${width}`)
    await context.close()
  }
})

test('a buyer who sent their details sees only their own progress, then and when the link is opened again', async ({ browser }) => {
  const { openLink } = seedInfo()
  const { context, page } = await as(browser, 390)
  await context.setExtraHTTPHeaders({ 'x-real-ip': '198.51.100.82' })
  await open(page, `/l/${openLink.token}`)
  const flow = page.getByTestId('link-flow')
  await expect(flow).toHaveAttribute('data-ready', 'true')
  /* The seed's buyer may be part way through: walk from wherever the link opens to the review. */
  for (let guard = 0; guard < 10; guard += 1) {
    const screen = await flow.getAttribute('data-screen')
    if (screen === 'review') break
    if (screen === 'consent') {
      await page.getByRole('checkbox', { name: 'I have read this and I agree to these checks' }).click()
      await page.getByRole('button', { name: 'Agree and continue' }).click()
    } else if (screen === 'identity' && (await page.getByRole('button', { name: 'Pass', exact: true }).count()) > 0) {
      await page.getByRole('button', { name: 'Pass', exact: true }).click()
      await expect(page.getByTestId('identity-state')).toContainText('Identity check complete')
    } else if (screen === 'funds' && (await page.getByTestId('funds-row').count()) === 0) {
      await page.getByRole('button', { name: 'Add a source' }).click()
      await page.getByRole('combobox', { name: 'What kind of source is it?' }).click()
      await page.getByRole('option', { name: 'Savings' }).click()
      await page.getByLabel('Amount in AED').fill('1400000')
      await page.getByLabel('Tell us a little more').fill('Demo savings over ten years.')
      await page.getByRole('button', { name: 'Save this source' }).click()
      await expect(flow).toHaveAttribute('data-screen', 'funds')
    } else {
      await page.getByRole('button', { name: /^(Start|Continue)$/ }).first().click()
    }
    await expect(flow).not.toHaveAttribute('data-screen', screen ?? '', { timeout: 5_000 }).catch(() => undefined)
  }
  await expect(flow).toHaveAttribute('data-screen', 'review')
  await page.getByRole('button', { name: /^Send to / }).click()
  await expect(flow).toHaveAttribute('data-screen', 'done')
  const status = page.getByTestId('link-status')
  await expect(status.getByTestId('status-steps')).toBeVisible()
  expect(await page.locator('body').innerText()).not.toMatch(REPORT_WORDS)

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 })
    await open(page, `/l/${openLink.token}`)
    await expect(page.getByTestId('link-status-page')).toBeVisible()
    await expect(page.getByTestId('link-flow')).toHaveCount(0)
    const text = await page.locator('body').innerText()
    expect(text).not.toMatch(REPORT_WORDS)
    expect(text).not.toMatch(/\b(hold|on hold|declined|cleared|approved|risk|match|sanction|screen\w*|decision)\b/i)
    await shot(page, 'link', 'status-page', width)
  }
  await context.close()
})

test('a developer sees the check and decision entries of a shared buyer file, and nothing else', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await as(browser, width)
    await signInAs(page, 'developer-owner')
    const first = page.locator('a[href^="/developer/files/"]').first()
    const href = await first.getAttribute('href')
    if (href === null) throw new Error('The seed shares no buyer file with Demo Developments')
    await open(page, href)
    const spine = page.getByTestId('developer-spine')
    await expect(spine).toBeVisible()
    const text = await spine.innerText()
    expect(text).not.toMatch(REPORT_WORDS)
    expect(text).not.toMatch(/\b(hold|declined|risk|match|sanction)\b/i)
    await shot(page, 'developer', 'file-spine', width)
    await context.close()
  }
})

test('the desk officer switches the cross-client queue and the client console queue to the dense table', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await as(browser, width)
    await signInAs(page, 'managed-officer')
    await open(page, '/desk/queue')
    const toggle = page.getByRole('switch', { name: 'Dense table' })
    if ((await toggle.getAttribute('aria-checked')) !== 'true') {
      const saved = page.waitForResponse((response) => response.request().method() === 'POST')
      await toggle.click()
      await saved
    }
    const table = page.getByTestId('desk-queue-table')
    if ((await page.getByTestId('desk-queue').count()) + (await table.count()) > 0) {
      await expect(table).toBeVisible()
      /* Still no party names on the cross-client queue. */
      expect(await table.innerText()).not.toMatch(/Demo Buyer|Demo Seller/)
    }
    await shot(page, 'desk', 'queue-dense', width)
    /* Remembered: the next visit opens on the table. */
    await open(page, '/desk/queue')
    await expect(page.getByRole('switch', { name: 'Dense table' })).toHaveAttribute('aria-checked', 'true')

    await open(page, '/desk')
    await page.locator('[data-testid="clients"] li[data-client="Demo Estates"]').getByTestId('open-console').getByRole('button').click()
    await page.waitForURL('**/desk/console')
    await streamed(page)
    await expect(page.getByRole('switch', { name: 'Dense table' })).toHaveAttribute('aria-checked', 'true')
    if ((await page.getByTestId('console-queue-table').count()) > 0) {
      const hrefs = await page.getByTestId('console-queue-table').locator('a').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))
      for (const link of hrefs) expect(link).toMatch(/^\/desk\/console\//)
    }
    await shot(page, 'desk', 'console-queue-dense', width)
    await context.close()
  }
})
