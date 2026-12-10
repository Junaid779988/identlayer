/**
 * Names refused for an address or a refused word (hardening pass, core
 * nameRefusal) say why on the screen (hardening review, 10 December 2026).
 * Before, the new deal wizard said "Enter the community or building name."
 * under a name the agent had typed, and sign-up spoke only of the email.
 * The agent's words name no compliance word (REPORT_WORDS).
 *
 *   E2E_PORT=3393 E2E_DATA_NAME=hardening-review-e2e NEXT_DIST_DIR=.next-hardening-review \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next start -p 3393' \
 *   node_modules/.bin/playwright test --project=name-refusals
 *
 * With HARDENING_SHOTS=1 it saves both screens to docs/screens/workspace and
 * docs/screens/account at 390 and 1440, device scale factor 2, each under 1.5 MB.
 *
 * Words pass (10 December 2026): the four forms that showed only their
 * general message for a refused name now say why, under the field and in the
 * form's message: onboarding's organisation step and the platform's new
 * organisation form (owner and platform words, which name the rule), the
 * dealer's sale form and the engagement form (staff words, which name no
 * refused word). With WORDS_SHOTS=1 their screens are saved to
 * docs/screens/account, docs/screens/dpms and docs/screens/csp-auditors.
 */
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { REPORT_WORDS, signInAs, streamed } from './helpers'

const SCREENS = path.resolve(import.meta.dirname, '..', '..', '..', 'docs', 'screens')
const MAX_BYTES = 1.5 * 1024 * 1024

/** Only one pass's screens are saved per run: HARDENING_SHOTS for the first two tests, WORDS_SHOTS for the four forms. */
const WORDS_ONLY = process.env['WORDS_SHOTS'] === '1' && process.env['HARDENING_SHOTS'] !== '1'
const HARDENING_ONLY = process.env['HARDENING_SHOTS'] === '1' && process.env['WORDS_SHOTS'] !== '1'

async function shot(page: Page, surface: string, name: string, width: number, pass: 'hardening' | 'words' | 'round14' = 'hardening'): Promise<void> {
  if ((pass === 'hardening' && WORDS_ONLY) || (pass === 'words' && HARDENING_ONLY)) return
  /* Round 14's screen is saved with ROUND14_SHOTS=1 only. */
  if (pass === 'round14' ? process.env['ROUND14_SHOTS'] !== '1' : process.env['ROUND14_SHOTS'] === '1') {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, `${surface}/${name} at ${width} scrolls sideways`).toBeLessThanOrEqual(0)
    return
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${surface}/${name} at ${width} scrolls sideways`).toBeLessThanOrEqual(0)
  if (process.env['HARDENING_SHOTS'] !== '1' && process.env['WORDS_SHOTS'] !== '1' && process.env['ROUND14_SHOTS'] !== '1') return
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => window.scrollTo(0, 0))
  const file = path.join(SCREENS, surface, `${name}-${width}.png`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await page.screenshot({ path: file, fullPage: true, animations: 'disabled', caret: 'hide' })
  expect(fs.statSync(file).size, file).toBeLessThan(MAX_BYTES)
}

for (const width of [390, 1440]) {
  test(`the new deal wizard says why a community is refused, in an agent's words, at ${width}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    await signInAs(page, 'agent')
    await page.goto('/app/deals/new')
    await streamed(page)
    const form = page.getByTestId('new-deal-form')
    await page.getByRole('combobox', { name: 'Emirate' }).click()
    await page.getByRole('option', { name: 'Dubai' }).click()
    await page.getByLabel('Community or building').fill('Demo Report Court')
    await page.getByLabel('Unit', { exact: true }).fill('demo-unit.ae')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByText('Use the name or number only, without a web address or compliance words.')).toHaveCount(2)
    await expect(page.getByText('Enter the community or building name.')).toHaveCount(0)
    await expect(form).toHaveAttribute('data-step', 'property')
    await expect(page.locator('#main-content')).not.toContainText(REPORT_WORDS)
    await shot(page, 'workspace', 'new-deal-name-refused', width)
    /* An ordinary name moves on. */
    await page.getByLabel('Community or building').fill('Demo Holding Gardens')
    await page.getByLabel('Unit', { exact: true }).fill('12.5')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByTestId('new-deal-step-title')).toHaveText('Payment')
    await context.close()
  })

  test(`sign-up says an organisation name cannot hold a web address or a refused word, at ${width}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    await page.goto('/sign-up')
    await streamed(page)
    const form = page.getByTestId('sign-up-form')
    await form.getByLabel('Your name').fill('Demo Owner Refused')
    await form.getByLabel('Work email').fill(`refused-${width}@demo-realty.test`)
    await form.getByLabel('Brokerage name').fill('Demo Report Realty')
    await form.getByRole('button', { name: 'Create organisation' }).click()
    await expect(page.getByText(/the organisation name cannot hold a web address or words such as report, hold or freeze/)).toBeVisible()
    await expect(page).toHaveURL(/\/sign-up$/)
    await shot(page, 'account', 'sign-up-name-refused', width)
    await context.close()
  })
}

/** The staff forms' words for a refused name: no refused word (workspace.json formError.name_refused). */
const STAFF_REFUSED = 'This name cannot be saved. Use plain words, without a web or email address or compliance words.'
/** The sale form's words for a refused description of goods, which is not a name (workspace.json formError.goods_refused; round 14). */
const GOODS_REFUSED = 'This description cannot be saved. Describe the goods in plain words, without a web or email address or compliance words.'
/** The owner's and the platform's: they name the rule, as sign-up does. */
const OWNER_REFUSED = /The organisation name cannot hold a web or email address, or words such as report, hold or freeze\./

const visible = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true })

for (const width of [390, 1440]) {
  const viewport = { width, height: width === 390 ? 844 : 900 }

  test(`onboarding's organisation step says why the name is refused, at ${width}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    await page.goto('/sign-up')
    await streamed(page)
    const signUp = page.getByTestId('sign-up-form')
    await signUp.getByLabel('Your name').fill('Demo Owner Words')
    await signUp.getByLabel('Work email').fill(`words-onboarding-${width}@demo-realty.test`)
    await signUp.getByLabel('Brokerage name').fill(`Demo Words Realty ${width}`)
    await signUp.getByRole('button', { name: 'Create organisation' }).click()
    await page.waitForURL('**/onboarding/organisation', { timeout: 60_000 })
    await streamed(page)
    const form = page.getByTestId('organisation-form')
    /* A disguised word: the letters split by spaces. */
    await form.getByLabel('Brokerage name').fill('Demo R E P O R T Realty')
    await form.getByLabel('Trade licence number').fill('DEMO-TL-0707')
    await form.getByLabel('Licensing authority').fill('Demo Licensing Office')
    await form.getByRole('radio', { name: 'Mainland' }).click()
    await form.getByRole('button', { name: 'Save and continue' }).click()
    await expect(form.getByText(OWNER_REFUSED)).toHaveCount(2)
    await expect(form.getByText('Something is missing or not in the right format. Check the fields and try again.')).toHaveCount(0)
    await expect(page).toHaveURL(/\/onboarding\/organisation$/)
    await shot(page, 'account', 'onboarding-name-refused', width, 'words')
    await form.getByLabel('Brokerage name').fill(`Demo Holding Realty ${width}`)
    await form.getByRole('button', { name: 'Save and continue' }).click()
    await page.waitForURL('**/onboarding/sector', { timeout: 60_000 })
    await context.close()
  })

  test(`the platform's new organisation form says why the name is refused, at ${width}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    await signInAs(page, 'platform-admin')
    await page.getByTestId('create-organisation').locator('summary').click()
    const form = visible(page, 'create-organisation-form')
    await form.getByRole('radio', { name: /Developer/ }).click()
    await form.getByLabel('Organisation name').fill('Demo On Hold Developments')
    await form.getByLabel('First owner, full name').fill('Demo Developer Owner')
    await form.getByLabel('First owner, email').fill(`words-admin-${width}@demo-developments.test`)
    await page.getByTestId('create-organisation').locator('button[type="submit"]').click()
    await expect(page.getByTestId('create-organisation').getByText(OWNER_REFUSED)).toHaveCount(2)
    await expect(page.getByTestId('organisations')).not.toContainText('Demo On Hold Developments')
    await form.getByLabel('Organisation name').scrollIntoViewIfNeeded()
    await shot(page, 'account', 'admin-create-organisation-name-refused', width, 'words')
    await context.close()
  })

  test(`the dealer's sale form says why what was sold is refused, in staff words, at ${width}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    await signInAs(page, 'dealer-sales')
    await page.goto('/dealer/sales/new')
    await streamed(page)
    const form = visible(page, 'record-sale')
    const newCustomer = form.getByRole('radio', { name: 'A new customer' })
    if ((await newCustomer.count()) > 0) await newCustomer.click()
    await form.getByLabel('Name', { exact: true }).fill(`Demo Customer Words ${width}`)
    /* Look-alike letters: a Cyrillic er and o in "report". */
    await form.getByLabel('What was sold').fill('Demo gold re\u0440\u043Ert bangles')
    await form.getByLabel('Amount in AED').fill('1,000')
    await form.getByRole('radio', { name: 'Bank transfer' }).check()
    await form.getByRole('button', { name: 'Record sale' }).click()
    await expect(form.getByText(GOODS_REFUSED)).toHaveCount(2)
    await expect(form.getByText('This name cannot be saved', { exact: false })).toHaveCount(0)
    await expect(page).toHaveURL(/\/dealer\/sales\/new$/)
    await expect(page.locator('#main-content')).not.toContainText(REPORT_WORDS)
    /* Retaken in round 14 with the goods words (ROUND14_SHOTS=1). */
    await shot(page, 'dpms', 'sale-name-refused', width, 'round14')
    /* Round 14 disguises: a digit for a letter, a word split into longer pieces, a misspelling, Lisu letters and small capitals, the Braille blank. */
    for (const goods of ['Demo gold REPOR7 bangles', 'Demo gold sus picious bangles', 'Demo gold reprot bangles', 'Demo gold \uA4E2\uA4D4\uA4E3 bangles', 'Demo gold \uA731\u1D1B\u0280 bangles', 'Demo gold S\u2800T\u2800R bangles', /* Adversarial review of round 14: a sign standing alone among split letters, a Lisu tone letter as a dot, a misspelt plural. */ 'Demo gold $ T R bangles', 'Demo gold S\uA4F8T\uA4F8R bangles', 'Demo gold invesitgations bangles']) {
      await form.getByLabel('What was sold').fill(goods)
      await form.getByRole('button', { name: 'Record sale' }).click()
      await expect(form.getByText(GOODS_REFUSED), goods).toHaveCount(2)
      await expect(page).toHaveURL(/\/dealer\/sales\/new$/)
    }
    await context.close()
  })

  test(`the engagement form says why the engagement's name is refused, in staff words, at ${width}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 2, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    await signInAs(page, 'csp-staff')
    await page.goto('/provider/engagements/new')
    await streamed(page)
    const form = visible(page, 'open-engagement-form')
    await form.getByRole('radiogroup', { name: /Covered service/ }).getByRole('radio').first().click()
    /* A zero-width space inside the word. */
    await form.getByLabel(/Name of the engagement/).fill('Demo h\u200Bold engagement')
    await form.getByRole('radiogroup', { name: /Client type/ }).getByRole('radio', { name: 'Company', exact: true }).click()
    await form.getByLabel(/Client name/).fill(`Demo Words Client ${width} Ltd`)
    await page.getByRole('button', { name: 'Open engagement', exact: true }).click()
    await expect(form.getByText(STAFF_REFUSED)).toHaveCount(2)
    await expect(page).toHaveURL(/\/provider\/engagements\/new$/)
    await expect(page.locator('#main-content')).not.toContainText(REPORT_WORDS)
    await shot(page, 'csp-auditors', 'engagement-name-refused', width, 'words')
    await context.close()
  })
}
