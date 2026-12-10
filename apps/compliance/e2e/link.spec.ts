/**
 * The buyer and seller link flow (M3), through the running app, at phone width.
 *
 * It runs on its own server, port and data directory, so it never touches the
 * shared build or another surface's run:
 *
 *   E2E_PORT=3101 E2E_DATA_NAME=link-e2e NEXT_DIST_DIR=.next-link-e2e \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/link-e2e-fixtures.ts && node_modules/.bin/next dev -p 3101' \
 *   node_modules/.bin/playwright test --project=link
 *
 * scripts/link-e2e-fixtures.ts adds one deal whose parties have not opened
 * their links, and one link that has expired. Each test uses its own party
 * and its own address, so the link rate limit (20 a minute per address)
 * counts each test alone.
 */
import { expect as baseExpect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { REPORT_WORDS, streamed } from './helpers'

interface Fixtures {
  dealId: string
  community: string
  parties: Record<'buyer' | 'buyerRetry' | 'buyerKeyboard' | 'company' | 'seller' | 'expired' | 'screens390' | 'screens1440', { partyId: string; name: string; token: string }>
}

function fixtures(): Fixtures {
  return JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'link-fixtures.json'), 'utf8')) as Fixtures
}

/** Words a link holder must never be sent: anything of screening, risk, decisions or the officer's side. */
const OFFICER_WORDS = /sanction|screening|possible match|partial match|risk rating|high risk|officer|cleared|declined|with compliance/i
const PDF = Buffer.from('%PDF-1.4\n% Demo document for the link flow test. This file is synthetic.\n')

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
test.setTimeout(180_000)
/* The dev server compiles as it goes, so the first look at a screen can be slow. */
const expect = baseExpect.configure({ timeout: 20_000 })

let address = 10
test.beforeEach(async ({ context }) => {
  address += 1
  await context.setExtraHTTPHeaders({ 'x-real-ip': `198.51.100.${address}` })
})

const flow = (page: Page) => page.getByTestId('link-flow')
const onScreen = (page: Page, screen: string) => expect(flow(page)).toHaveAttribute('data-screen', screen)
const heading = (page: Page) => page.getByRole('heading', { level: 1 })

/** Nothing wider than the phone, and nothing of the officer's side, on the screen in front of the person. */
async function calmScreen(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, 'the page scrolls sideways').toBeLessThanOrEqual(0)
  const text = await page.locator('body').innerText()
  expect(text).not.toMatch(REPORT_WORDS)
  expect(text).not.toMatch(OFFICER_WORDS)
}

async function open(page: Page, token: string) {
  await page.goto(`/l/${token}`)
  await streamed(page)
  await expect(page.getByTestId('link-open')).toBeVisible()
  await expect(flow(page)).toHaveAttribute('data-ready', 'true')
  await onScreen(page, 'welcome')
}

async function agree(page: Page) {
  await onScreen(page, 'consent')
  await page.getByRole('checkbox', { name: 'I have read this and I agree to these checks' }).click()
  await page.getByRole('button', { name: 'Agree and continue' }).click()
  await onScreen(page, 'identity')
}

async function passIdentity(page: Page) {
  await expect(page.getByTestId('identity-demo')).toContainText('Simulated check')
  await page.getByRole('button', { name: 'Pass', exact: true }).click()
  await expect(page.getByTestId('identity-state')).toContainText('Identity check complete')
  await page.getByRole('button', { name: 'Continue' }).click()
}

async function addSource(page: Page, kind: string, amount: string, details: string) {
  await onScreen(page, 'fundsForm')
  await page.getByRole('combobox', { name: 'What kind of source is it?' }).click()
  await page.getByRole('option', { name: kind }).click()
  await page.getByLabel('Amount in AED').fill(amount)
  await page.getByLabel('Tell us a little more').fill(details)
}

test.beforeAll(async ({ request }) => {
  /* The dev server compiles a route the first time it is asked for it. Ask once before the clock of any test starts. */
  await request.get('/l/warm-up', { headers: { 'x-real-ip': '198.51.100.1' }, timeout: 170_000 })
})

test('a person buying walks from the link to sent, and the link then closes', async ({ page }) => {
  const { parties } = fixtures()
  const buyer = parties.buyer
  await open(page, buyer.token)

  /* Welcome: who is asking, why, how long, and where they stand. */
  await expect(heading(page)).toHaveText(`Hello ${buyer.name}`)
  await expect(flow(page)).toContainText('Demo Realty asks you to complete a few steps before the sale.')
  await expect(flow(page)).toContainText('UAE law requires your broker to confirm who you are')
  await expect(flow(page)).toContainText('It takes about 10 minutes.')
  await expect(page.getByTestId('steps-left')).toHaveText('3 steps left')
  await expect(flow(page).locator('li[data-step]')).toHaveCount(4)
  await calmScreen(page)
  await page.getByRole('button', { name: 'Start' }).click()

  /* Consent: the words, their version, and a tick that cannot be skipped. */
  await onScreen(page, 'consent')
  await expect(heading(page)).toBeFocused()
  await expect(page.getByText('Step 1 of 4')).toBeVisible()
  await expect(page.getByTestId('consent-text')).toHaveAttribute('data-version', 'en-2026-12-09')
  await expect(page.getByTestId('consent-text').locator('li')).toHaveCount(4)
  await page.getByRole('button', { name: 'Agree and continue' }).click()
  await expect(page.getByTestId('link-problem')).toHaveText('Tick the box to agree before you continue.')
  await expect(page.getByTestId('link-problem')).toHaveAttribute('role', 'alert')
  await onScreen(page, 'consent')
  await calmScreen(page)
  await agree(page)

  /* Identity: the simulator, clearly marked, with its three outcomes. */
  await expect(page.getByText('Step 2 of 4')).toBeVisible()
  await expect(heading(page)).toHaveText('Prove who you are')
  const demo = page.getByTestId('identity-demo')
  await expect(demo).toContainText('Demo')
  await expect(demo).toContainText('No real documents are read')
  await expect(demo.getByRole('button')).toHaveText(['Pass', 'Ask me to try again', 'Do not pass'])
  await calmScreen(page)
  await demo.getByRole('button', { name: 'Ask me to try again' }).click()
  await expect(page.getByTestId('identity-state')).toContainText('We could not read your documents')
  await expect(page.getByTestId('identity-state')).toContainText('Try again in good light')
  await onScreen(page, 'identity')
  await passIdentity(page)

  /* Source of funds: empty state, then one source with a document. */
  await onScreen(page, 'funds')
  await expect(page.getByText('Step 3 of 4')).toBeVisible()
  await expect(flow(page)).toContainText('Nothing added yet. Add your first source.')
  await calmScreen(page)
  await page.getByRole('button', { name: 'Add a source' }).click()
  await addSource(page, 'Savings', '1,400,000', 'Demo savings held at a demo bank.')

  /* Type and size errors, in plain words, before and after the upload. */
  const input = page.locator('input[type="file"]')
  await input.setInputFiles({ name: 'demo-notes.txt', mimeType: 'text/plain', buffer: Buffer.from('demo') })
  await expect(page.getByTestId('upload-row').last()).toContainText('This file is not a PDF, JPEG or PNG. Save or export it as one of those and add it again.')
  await page.getByRole('button', { name: 'Remove demo-notes.txt' }).click()
  await input.setInputFiles({ name: 'demo-large.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024 + 1)]) })
  await expect(page.getByTestId('upload-row').last()).toContainText('This file is larger than 10 MB. Add a smaller copy')
  await page.getByRole('button', { name: 'Remove demo-large.pdf' }).click()
  await input.setInputFiles({ name: 'demo-renamed.pdf', mimeType: 'application/pdf', buffer: Buffer.from('This is not a PDF at all') })
  await expect(page.getByTestId('upload-row').last()).toContainText('This file is not what its name says.')
  /* A file that did not arrive holds the save back, and the form says why. */
  await page.getByRole('button', { name: 'Save this source' }).click()
  await expect(flow(page)).toContainText('Wait for the uploads to finish, or remove the files that did not upload.')
  await onScreen(page, 'fundsForm')
  await page.getByRole('button', { name: 'Remove demo-renamed.pdf' }).click()
  await expect(page.getByTestId('upload-row')).toHaveCount(0)
  await input.setInputFiles({ name: 'demo-statement.pdf', mimeType: 'application/pdf', buffer: PDF })
  const row = page.getByTestId('upload-row')
  await expect(row).toHaveAttribute('data-status', 'done')
  await expect(row).toContainText('Uploaded')
  await calmScreen(page)
  await page.getByRole('button', { name: 'Save this source' }).click()

  await onScreen(page, 'funds')
  await expect(page.getByTestId('funds-row')).toContainText('Savings')
  await expect(page.getByTestId('funds-row')).toContainText('AED 1,400,000')
  await expect(page.getByTestId('funds-row')).toContainText('One document')
  await page.getByRole('button', { name: 'Continue' }).click()

  /* Review, send, done. */
  await onScreen(page, 'review')
  await expect(page.getByText('Step 4 of 4')).toBeVisible()
  const summary = page.getByTestId('review-summary')
  await expect(summary).toContainText('You agreed to the checks')
  await expect(summary).toContainText('Identity check complete')
  await expect(summary).toContainText('AED 1,400,000')
  await calmScreen(page)
  await page.getByRole('button', { name: 'Send to Demo Realty' }).click()

  await onScreen(page, 'done')
  const done = page.getByTestId('link-done')
  await expect(heading(page)).toHaveText('Your details are sent')
  await expect(done.getByRole('img', { name: 'Sent' })).toBeVisible()
  await expect(done).toContainText('What happens next')
  await expect(done).toContainText('A person at Demo Realty looks at what you sent.')
  await expect(done).toContainText('This page cannot show you an outcome.')
  /* It promises nothing. */
  expect(await done.innerText()).not.toMatch(/approved|accepted|passed|successful|congratulat|you are verified|will go ahead/i)
  await calmScreen(page)

  /* Used: until it expires, the link opens only the person's own status page, never the flow again (open question 164). */
  await page.reload()
  await streamed(page)
  await expect(page.getByTestId('link-status-page')).toBeVisible()
  await expect(page.getByTestId('link-flow')).toHaveCount(0)
  await expect(page.getByTestId('status-steps')).toBeVisible()
  await calmScreen(page)
})

test('a company buying lists one owner, sends, and the owner finishes their own link', async ({ page }) => {
  const { parties } = fixtures()
  const company = parties.company
  await open(page, company.token)
  await expect(flow(page)).toContainText("Have the company's official documents")
  await expect(flow(page).locator('li[data-step]')).toHaveCount(5)
  await page.getByRole('button', { name: 'Start' }).click()
  await agree(page)
  await expect(heading(page)).toHaveText('Confirm the company')
  await expect(page.getByText('Step 2 of 5')).toBeVisible()
  await passIdentity(page)

  /* Owners: the threshold comes from the sector pack, the empty state invites the first owner. */
  await onScreen(page, 'owners')
  await expect(heading(page)).toHaveText(`Who owns ${company.name}?`)
  await expect(flow(page)).toContainText(`List every person or company that owns 25% or more of ${company.name}.`)
  await expect(flow(page)).toContainText('No owners listed yet. Add the first one.')
  await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0)
  await calmScreen(page)
  await page.getByRole('button', { name: 'Add an owner', exact: true }).click()

  await onScreen(page, 'ownerForm')
  await page.getByRole('button', { name: 'Add owner' }).click()
  await expect(flow(page)).toContainText('Enter the name, at least two letters.')
  await expect(flow(page)).toContainText('Enter a number above 0 and up to 100.')
  await page.getByLabel('Full name').fill('Demo Owner Salim')
  await page.getByLabel('Share they own, in percent').fill('100')
  await calmScreen(page)
  await page.getByRole('button', { name: 'Add owner' }).click()

  await onScreen(page, 'owners')
  const ownerRow = page.getByTestId('owner-row')
  await expect(ownerRow).toContainText('Demo Owner Salim')
  await expect(ownerRow).toContainText('Person, 100%')
  await expect(ownerRow).toContainText('Link sent')
  await expect(page.getByTestId('owner-link')).toContainText('Demo Owner Salim must confirm their own identity.')
  const ownerUrl = await page.getByTestId('owner-link-url').inputValue()
  expect(ownerUrl).toMatch(/\/l\/[\w-]{43}$/)
  expect(ownerUrl).not.toContain(company.token)
  await calmScreen(page)
  await page.getByRole('button', { name: 'Continue' }).click()

  await onScreen(page, 'funds')
  await page.getByRole('button', { name: 'Add a source' }).click()
  await addSource(page, 'Business income', '1400000', 'Demo trading income of the company.')
  await page.getByRole('button', { name: 'Save this source' }).click()
  await onScreen(page, 'funds')
  await expect(page.getByTestId('funds-row')).toContainText('No documents')
  await page.getByRole('button', { name: 'Continue' }).click()

  await onScreen(page, 'review')
  await expect(page.getByTestId('review-summary')).toContainText('One owner listed')
  await page.getByRole('button', { name: 'Send to Demo Realty' }).click()
  await onScreen(page, 'done')
  await expect(page.getByTestId('link-done')).toContainText('Each owner you listed needs to finish their own link.')

  /* The owner: their own short flow, and nothing about the company that named them. */
  const ownerToken = ownerUrl.split('/l/')[1] ?? ''
  await open(page, ownerToken)
  await expect(heading(page)).toHaveText('Hello Demo Owner Salim')
  await expect(flow(page)).toContainText('You were named as an owner of a company taking part in a property sale.')
  await expect(flow(page).locator('li[data-step]')).toHaveCount(3)
  expect(await page.content()).not.toContain(company.name)
  await page.getByRole('button', { name: 'Start' }).click()
  await agree(page)
  await expect(page.getByText('Step 2 of 3')).toBeVisible()
  await passIdentity(page)
  await onScreen(page, 'review')
  await page.getByRole('button', { name: 'Send to Demo Realty' }).click()
  await onScreen(page, 'done')
  await calmScreen(page)
})

test('progress is saved: a seller who leaves comes back to the right step, and a final identity answer is not a dead end', async ({ page }) => {
  const seller = fixtures().parties.seller
  await open(page, seller.token)
  await page.getByRole('button', { name: 'Start' }).click()
  await agree(page)

  /* Leave and come back: the overview shows what is done, and one tap resumes at identity. */
  await open(page, seller.token)
  await expect(page.getByTestId('steps-left')).toHaveText('2 steps left')
  await expect(flow(page).locator('li[data-step="consent"]')).toContainText('Done')
  await expect(flow(page).locator('li[data-step="identity"]')).toContainText('To do')
  await page.getByRole('button', { name: 'Continue' }).click()
  await onScreen(page, 'identity')

  await page.getByRole('button', { name: 'Do not pass' }).click()
  await expect(page.getByTestId('identity-state')).toContainText('This check could not confirm your identity')
  await expect(page.getByTestId('identity-state')).toContainText('Carry on with the other steps and Demo Realty will contact you about this one.')
  await expect(page.getByTestId('identity-demo')).toHaveCount(0)
  await calmScreen(page)

  /* The overview is one tap away from any step, and names where things stand. */
  await page.getByRole('button', { name: 'Overview' }).click()
  await onScreen(page, 'welcome')
  await expect(flow(page).locator('li[data-step="identity"]')).toContainText('Not confirmed')
  await page.getByRole('button', { name: 'Continue' }).click()

  /* The seller's own wording for the money step. */
  await onScreen(page, 'funds')
  await expect(flow(page)).toContainText('Tell us about the money behind this property')

  /* Again after a reload, now at the money step. */
  await open(page, seller.token)
  await expect(page.getByTestId('steps-left')).toHaveText('One step left')
  await page.getByRole('button', { name: 'Continue' }).click()
  await onScreen(page, 'funds')
})

test('expired and made-up links all show the same neutral page', async ({ page }) => {
  const { parties } = fixtures()
  const texts: string[] = []
  /* A used link that has not expired opens its holder's status page instead (the first test, open question 164). */
  for (const token of [parties.expired.token, 'not-a-real-token', `${parties.seller.token.slice(0, -2)}zz`]) {
    const response = await page.goto(`/l/${token}`)
    await streamed(page)
    expect(response?.status()).toBe(200)
    const main = page.getByTestId('link-unavailable')
    await expect(main.getByRole('heading', { level: 1 })).toHaveText('This link is not available')
    await expect(page.getByTestId('link-open')).toHaveCount(0)
    texts.push(await main.innerText())
    const html = await page.content()
    expect(html).not.toContain(parties.expired.name)
    expect(html).not.toContain(parties.buyer.name)
    expect(html).not.toContain('Demo Realty')
  }
  expect(new Set(texts).size).toBe(1)
  expect(texts[0]).toContain('It may have expired or already been used.')
  expect(texts[0]).not.toMatch(/expired on|was used|does not exist|wrong/i)
  await calmScreen(page)

  /* The upload route says no more than the page does, and stores nothing. */
  for (const token of [parties.expired.token, 'not-a-real-token']) {
    const response = await page.request.post(`/l/${token}/upload`, { data: PDF, headers: { 'content-type': 'application/pdf' } })
    expect(response.status()).toBe(200)
    expect(await response.json()).toEqual({ ok: false, reason: 'unavailable' })
  }
})

test('a link holder is sent nothing about another party', async ({ page }) => {
  const { parties, community, dealId } = fixtures()
  const holder = parties.buyerRetry
  const others = [parties.company, parties.seller, parties.buyer, parties.expired, parties.buyerKeyboard, parties.screens390]
  const everything = async (route: string) => {
    const html = await page.request.get(route)
    const rsc = await page.request.get(route, { headers: { RSC: '1' } })
    return `${await html.text()}\n${await rsc.text()}`
  }
  const sent = await everything(`/l/${holder.token}`)
  expect(sent).toContain(holder.name)
  for (const other of others) {
    expect(sent, other.name).not.toContain(other.name)
    expect(sent, other.name).not.toContain(other.partyId)
  }
  /* Nor the deal, the owner added by the company in the earlier test, or anyone in the seed. */
  expect(sent).not.toContain(community)
  expect(sent).not.toContain(dealId)
  expect(sent).not.toMatch(/Demo Owner Salim|Demo Buyer Lin|Demo Holdings|Demo Seller Rao|Demo Bay/)
  expect(sent.replace(/<script[^>]*src=[^>]*><\/script>/g, '')).not.toMatch(REPORT_WORDS)
  /* A record's status field (`"status":"cleared"`), not the shared status labels every page carries in its messages (`"status":{...}`). */
  const officerOnly = /.{0,80}(possible match|partial match|risk rating|riskRating|sumsubApplicantId|matchDecision|\\?"status\\?":\\?")/i.exec(sent)
  expect(officerOnly?.[0] ?? null).toBeNull()

  /* Nothing is taken before the person agrees: the upload route refuses, whatever the screens offer. */
  const early = await page.request.post(`/l/${holder.token}/upload`, { data: PDF, headers: { 'content-type': 'application/pdf' } })
  expect(await early.json()).toEqual({ ok: false, reason: 'failed' })
  await open(page, holder.token)
  await page.getByRole('button', { name: 'Start' }).click()
  await agree(page)

  /* A document sent through this link lands under this party and nobody else's. */
  const stored = await page.request.post(`/l/${holder.token}/upload`, { data: PDF, headers: { 'content-type': 'application/pdf' } })
  const body = (await stored.json()) as { ok: boolean; document: { path: string } }
  expect(body.ok).toBe(true)
  expect(body.document.path).toContain(`/${holder.partyId}/`)
  for (const other of others) expect(body.document.path).not.toContain(other.partyId)
  /* The route takes no party or path from the request: a query that names another party changes nothing. */
  const aimed = await page.request.post(`/l/${holder.token}/upload?partyId=${parties.seller.partyId}&path=uploads/x`, { data: PDF, headers: { 'content-type': 'application/pdf', 'x-party-id': parties.seller.partyId } })
  expect(((await aimed.json()) as { document: { path: string } }).document.path).toBe(body.document.path)
  const wrongType = await page.request.post(`/l/${holder.token}/upload`, { data: PDF, headers: { 'content-type': 'text/html' } })
  expect(await wrongType.json()).toEqual({ ok: false, reason: 'type' })
})

test('the flow works with a keyboard alone, with a visible focus ring, and sits calmly on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const buyer = fixtures().parties.buyerKeyboard
  await open(page, buyer.token)
  await calmScreen(page)
  const column = await page.getByTestId('link-open').boundingBox()
  expect(column?.width).toBeLessThanOrEqual(560)
  expect(Math.abs((column?.x ?? 0) * 2 + (column?.width ?? 0) - 1440)).toBeLessThanOrEqual(2)

  const tabTo = async (name: string | RegExp, role: 'button' | 'checkbox' = 'button') => {
    const target = page.getByRole(role, { name, exact: typeof name === 'string' })
    for (let presses = 0; presses < 30; presses += 1) {
      if (await target.evaluate((element) => element === document.activeElement).catch(() => false)) return target
      await page.keyboard.press('Tab')
    }
    throw new Error(`Tab never reached ${String(name)}`)
  }
  const start = await tabTo('Start')
  expect(await start.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid')
  expect(await start.evaluate((element) => getComputedStyle(element).outlineWidth)).toBe('2px')
  await page.keyboard.press('Enter')
  await onScreen(page, 'consent')
  await expect(heading(page)).toBeFocused()
  await tabTo('I have read this and I agree to these checks', 'checkbox')
  await page.keyboard.press('Space')
  await tabTo('Agree and continue')
  await page.keyboard.press('Enter')
  await onScreen(page, 'identity')
  await expect(heading(page)).toBeFocused()
  await tabTo('Pass')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('identity-state')).toContainText('Identity check complete')
  await tabTo('Continue')
  await page.keyboard.press('Enter')
  await onScreen(page, 'funds')
  await calmScreen(page)
})

/**
 * Screenshots of every link screen at 390 and 1440, for the design review and
 * docs/screens/link. Runs only with LINK_SCREENS set to the folder to write
 * into; LINK_SCREENS_SCALE sets the device scale factor (default 2).
 */
test('screenshots of every link screen', async ({ browser }) => {
  const folder = process.env['LINK_SCREENS']
  test.skip(folder === undefined || folder === '', 'Set LINK_SCREENS to take the screenshots')
  const out = path.resolve(folder ?? '.')
  fs.mkdirSync(out, { recursive: true })
  const scale = Number(process.env['LINK_SCREENS_SCALE'] ?? 2)
  const { parties } = fixtures()
  for (const [width, height, party, ip] of [
    [390, 844, parties.screens390, '198.51.100.90'],
    [1440, 900, parties.screens1440, '198.51.100.91'],
  ] as const) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: width < 600, extraHTTPHeaders: { 'x-real-ip': ip }, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    const shot = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      /* The dev server's own badge is not part of the product. */
      await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
      await page.screenshot({ path: path.join(out, `${name}-${width}.png`), fullPage: true, animations: 'disabled', caret: 'hide' })
    }
    await page.goto(`/l/not-a-real-token-${width}`)
    await streamed(page)
    await expect(page.getByTestId('link-unavailable')).toBeVisible()
    await shot('link-unavailable')

    await open(page, party.token)
    await shot('link-welcome')
    await page.getByRole('button', { name: 'Start' }).click()
    await onScreen(page, 'consent')
    await shot('link-consent')
    await page.getByRole('button', { name: 'Agree and continue' }).click()
    await expect(page.getByTestId('link-problem')).toBeVisible()
    await shot('link-consent-missing')
    await agree(page)
    await shot('link-identity')
    await page.getByRole('button', { name: 'Ask me to try again' }).click()
    await expect(page.getByTestId('identity-state')).toBeVisible()
    await shot('link-identity-retry')
    await page.getByRole('button', { name: 'Pass', exact: true }).click()
    await expect(page.getByTestId('identity-state')).toContainText('Identity check complete')
    await shot('link-identity-passed')
    await page.getByRole('button', { name: 'Continue' }).click()

    await onScreen(page, 'owners')
    await shot('link-owners-empty')
    await page.getByRole('button', { name: 'Add an owner', exact: true }).click()
    await onScreen(page, 'ownerForm')
    await page.getByRole('button', { name: 'Add owner' }).click()
    await shot('link-owner-form-errors')
    await page.getByLabel('Full name').fill('Demo Owner Noor')
    await page.getByLabel('Share they own, in percent').fill('60')
    await page.getByRole('button', { name: 'Add owner' }).click()
    await onScreen(page, 'owners')
    await shot('link-owners-listed')
    await page.getByRole('button', { name: 'Continue' }).click()

    await onScreen(page, 'funds')
    await shot('link-funds-empty')
    await page.getByRole('button', { name: 'Add a source' }).click()
    await addSource(page, 'Business income', '1,400,000', 'Demo trading income of the company over three years.')
    const input = page.locator('input[type="file"]')
    await input.setInputFiles({ name: 'demo-accounts-2025.pdf', mimeType: 'application/pdf', buffer: PDF })
    await expect(page.getByTestId('upload-row').first()).toHaveAttribute('data-status', 'done')
    await input.setInputFiles({ name: 'demo-notes.txt', mimeType: 'text/plain', buffer: Buffer.from('demo') })
    await expect(page.getByTestId('upload-row').last()).toHaveAttribute('data-status', 'failed')
    await shot('link-funds-form')
    await page.getByRole('button', { name: 'Remove demo-notes.txt' }).click()
    await page.getByRole('button', { name: 'Save this source' }).click()
    await onScreen(page, 'funds')
    await shot('link-funds-listed')
    await page.getByRole('button', { name: 'Continue' }).click()

    await onScreen(page, 'review')
    await shot('link-review')
    await page.getByRole('button', { name: 'Send to Demo Realty' }).click()
    await onScreen(page, 'done')
    await shot('link-done')
    await context.close()
  }
})
