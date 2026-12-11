/**
 * Brief section 1, success measure: "An overseas buyer finishes on a phone in
 * under 10 minutes." This walks the whole buyer link (welcome, consent,
 * identity, source of funds with one document, review, send) at 390 px on a
 * phone-class device, over a throttled connection, and times it twice:
 *
 * - the real time each wait for the app took, over the throttled connection;
 * - the time a person would take to read and type, from a fixed model of a
 *   careful first-time buyer reading English on a phone (HUMAN, below).
 *
 * The model is ours, not a measurement. Reading is counted from the words on
 * each screen as it renders (a line already read on an earlier screen, such as
 * the step bar, is not read again), and typing from the characters typed, so longer
 * copy, a new field or a new screen all add to the total. The total must stay
 * under 10 minutes, and the welcome screen's own promise ("It takes about N
 * minutes") must be the total rounded up to the minute, and under 10.
 *
 * The identity check is the Sumsub WebSDK in production. It has never run
 * here (open questions 148 and 191), so the identity step counts as
 * the time the identity screen itself promises for the step ("Takes about
 * 3 minutes"), read from the screen: reading that screen and the check
 * together. The simulator's own panel is not read.
 *
 * The model (HUMAN), the throttling (SLOW_4G) and the walk live in
 * e2e/link-time.ts, shared with e2e/sector-time.spec.ts, which times the
 * other sectors' links the same way (payloads pass).
 *
 * It runs on a production build, on its own port and data directory:
 *
 *   NEXT_DIST_DIR=.next-buyer-time node_modules/.bin/next build
 *   CMD='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/buyer-time-fixtures.ts && node_modules/.bin/next start -p 3382'
 *   E2E_PORT=3382 E2E_DATA_NAME=buyer-time-e2e NEXT_DIST_DIR=.next-buyer-time E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=buyer-time
 *
 * BUYER_TIME_LINES=1 prints the lines counted as read on each screen.
 * LINK_TIME_SCREENS=<folder> also writes the owner's welcome screen at 390
 * and 1440 (sector link timing), and a trust's welcome and owners step at both
 * widths (trusts pass). A trust buying is walked after the owner, and a trust's
 * own link is checked at 390 and 1440 last.
 */
import { expect as baseExpect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { MODELLED_LINK_MINUTES, MODELLED_REAL_ESTATE_ONLY } from '../src/components/link/link-minutes'
import { streamed } from './helpers'
import type { BuyerTimeFixtures } from '../scripts/buyer-time-fixtures'
import { heldToRecord, LIMIT_SECONDS, printWalk as print, promiseIsTheModel as heldTo, throttle, walkLink, type LinkTime } from './link-time'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
test.setTimeout(300_000)
/* The owner's test walks a link the company's test was shown, kept in the data directory so a failure in between keeps it. */
test.describe.configure({ mode: 'serial' })
const OWNER_LINKS = () => path.join(E2E_DATA_DIR, 'buyer-time-owner-links.json')
/* The trust party's test walks a link the trust's test was shown (copy pass, 11 December 2026). */
const TRUST_LINKS = () => path.join(E2E_DATA_DIR, 'buyer-time-trust-links.json')
const expect = baseExpect.configure({ timeout: 60_000 })
const fixtures = (): BuyerTimeFixtures => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'buyer-time-fixtures.json'), 'utf8')) as BuyerTimeFixtures

/* The welcome screen's promise is the model rounded up, and the figure link-minutes.ts records (sector link timing). */
const promiseIsTheModel = (time: LinkTime, party: 'individual' | 'company' | 'trust' | 'owner' | 'trustParty' = 'individual') => heldTo(time, 'ae.real_estate', party)

test('an overseas buyer finishes the link on a phone over slow 4G in under 10 minutes, and the welcome screen says how long', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
  const { buyer } = fixtures()
  await context.setExtraHTTPHeaders({ 'x-real-ip': '198.51.100.82' })
  await throttle(context, page)
  const time = await walkLink(page, { ...buyer, organisation: 'Demo Realty', source: { kind: 'Savings', amount: '2,100,000', detail: 'Demo savings held at a demo bank in London.' } })
  print('buyer', time)
  const { clock, promisedMinutes, summary } = time

  expect(clock.seconds, summary).toBeLessThan(LIMIT_SECONDS)
  expect((promisedMinutes ?? Number.POSITIVE_INFINITY) * 60, `the welcome screen promises the whole budget: ${summary}`).toBeLessThan(LIMIT_SECONDS)
  promiseIsTheModel(time)
})

/*
 * Timing pass (11 December 2026, question 192). A company buying, and each
 * owner it names, by the same model and walk. The company confirms itself on
 * the identity step (counted at the identity screen's own promise, as for a
 * person: Sumsub's company check has never run here either), lists two owners
 * who are people (60 and 40 per cent), copies each owner's own link and passes
 * it on (HUMAN.pass in e2e/link-time.ts), gives one source with one document,
 * and sends. An owner then walks their own link on their own phone: welcome,
 * consent, identity, review, send (no money step for an owner, core
 * linkFlowSteps). Each welcome screen's promise must be its model rounded up.
 */
const OWNERS = [
  { name: 'Demo Owner Whitfield', share: '60' },
  { name: 'Demo Owner Achebe', share: '40' },
] as const

test('an overseas company buying lists two owners, passes each their own link and finishes on a phone over slow 4G, and the welcome screen says how long', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
  const { company } = fixtures()
  /* "Copy link" writes to the clipboard, which a phone's browser allows on a tap. */
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await context.setExtraHTTPHeaders({ 'x-real-ip': '198.51.100.83' })
  await throttle(context, page)
  const time = await walkLink(page, {
    ...company,
    organisation: 'Demo Realty',
    owners: [...OWNERS],
    source: { kind: 'Business income', amount: '3,400,000', detail: 'Demo trading income of the company, held at a demo bank in London.' },
  })
  print('company', time)
  expect(time.ownerLinks.map((link) => link.name)).toEqual(OWNERS.map((owner) => owner.name))
  for (const link of time.ownerLinks) expect(link.url).toMatch(/\/l\/[\w-]{43}$/)
  fs.writeFileSync(OWNER_LINKS(), JSON.stringify(time.ownerLinks, null, 2), 'utf8')
  promiseIsTheModel(time, 'company')
})

test("an owner a company named finishes their own link on a phone over slow 4G, and the welcome screen says how long", async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
  const ownerLinks = fs.existsSync(OWNER_LINKS()) ? (JSON.parse(fs.readFileSync(OWNER_LINKS(), 'utf8')) as LinkTime['ownerLinks']) : []
  const first = ownerLinks[0]
  expect(first, 'the company test was shown the owners\' links').toBeDefined()
  if (first === undefined) return
  await context.setExtraHTTPHeaders({ 'x-real-ip': '198.51.100.84' })
  await throttle(context, page)
  const token = first.url.split('/l/')[1] ?? ''
  const time = await walkLink(page, { name: first.name, token, organisation: 'Demo Realty' })
  print('owner', time)
  expect(time.clock.total('file'), 'an owner has no money step').toBe(0)
  promiseIsTheModel(time, 'owner')
})

/*
 * Sector link timing (11 December 2026). A trust buying, a legal arrangement,
 * by the same model and walk as the company: the pack's legal_arrangement
 * checks ask for the people behind it and the source of its money, so its link
 * has the company's steps. It names two people by role, a trustee and a
 * settlor, with no share (trusts pass, 11 December 2026: before, it listed
 * them as owners with 70 and 30 per cent, which a trust's parties may not
 * hold), passes each their own link, describes its beneficiaries as a group,
 * gives one source with one document and sends. Its welcome screen has its
 * own line (link.json welcome.timeTrust), held to the model like the others.
 */
test('an overseas trust buying lists two people behind it, passes each their own link and finishes on a phone over slow 4G, and the welcome screen says how long', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
  const { trust } = fixtures()
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await context.setExtraHTTPHeaders({ 'x-real-ip': '198.51.100.85' })
  await throttle(context, page)
  const time = await walkLink(page, {
    ...trust,
    organisation: 'Demo Realty',
    trustParties: [
      { name: 'Demo Trustee Lindqvist', role: 'Trustee' },
      { name: 'Demo Settlor Moreau', role: 'Settlor' },
    ],
    beneficiaryGroup: 'Demo grandchildren of the settlor',
    source: { kind: 'Savings', amount: '2,800,000', detail: 'Demo savings of the trust, held at a demo bank in London.' },
  })
  print('trust', time)
  expect(time.ownerLinks).toHaveLength(2)
  fs.writeFileSync(TRUST_LINKS(), JSON.stringify(time.ownerLinks, null, 2), 'utf8')
  promiseIsTheModel(time, 'trust')
})

/*
 * Copy pass (11 December 2026). The links no walk timed until now, by the same model and walk:
 *  - a person a trust named (its trustee), on their own link: welcome ("asked by a trust"), consent, identity,
 *    review, send. Its welcome line is the person owner's, so it is held to that promise in every sector
 *    (e2e/sector-time.spec.ts walks the other three);
 *  - a seller (real estate only): the person's steps and one source of money, under the person's welcome line;
 *  - a company and a trust recorded as owners, each given a link of its own: confirm the company or trust, name
 *    its own owners or people (each passed their link), and send, with no money step. Their welcome line gives no
 *    number, and the record says so (link-minutes.ts MODELLED_REAL_ESTATE_ONLY).
 */
test('a person a trust named finishes their own link on a phone over slow 4G, and the welcome screen says how long', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
  const trustLinks = fs.existsSync(TRUST_LINKS()) ? (JSON.parse(fs.readFileSync(TRUST_LINKS(), 'utf8')) as LinkTime['ownerLinks']) : []
  const first = trustLinks[0]
  expect(first, "the trust test was shown the people's links").toBeDefined()
  if (first === undefined) return
  await context.setExtraHTTPHeaders({ 'x-real-ip': '198.51.100.70' })
  await throttle(context, page)
  const time = await walkLink(page, { name: first.name, token: first.url.split('/l/')[1] ?? '', organisation: 'Demo Realty' })
  print('trust party', time)
  expect(time.clock.total('file'), 'a person a trust named has no money step').toBe(0)
  await expect(page.getByTestId('link-done')).toBeVisible()
  promiseIsTheModel(time, 'trustParty')
})

test("an overseas seller finishes the link on a phone over slow 4G in under 10 minutes, and the welcome screen says how long", async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
  const { seller } = fixtures()
  await context.setExtraHTTPHeaders({ 'x-real-ip': '198.51.100.71' })
  await throttle(context, page)
  const time = await walkLink(page, { ...seller, organisation: 'Demo Realty', source: { kind: 'Savings', amount: '1,900,000', detail: 'Demo savings held at a demo bank in London.' } })
  print('seller', time)
  expect(time.clock.seconds, time.summary).toBeLessThan(LIMIT_SECONDS)
  heldToRecord(time, MODELLED_REAL_ESTATE_ONLY.seller, 'ae.real_estate seller')
})

for (const [key, label, address] of [
  ['ownerCompany', 'a company', 72],
  ['ownerTrust', 'a trust', 73],
] as const) {
  test(`${label} named as an owner finishes its own link on a phone over slow 4G, and the welcome screen gives no number`, async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
    const party = fixtures()[key]
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await context.setExtraHTTPHeaders({ 'x-real-ip': `198.51.100.${String(address)}` })
    await throttle(context, page)
    const time = await walkLink(
      page,
      key === 'ownerCompany'
        ? { ...party, organisation: 'Demo Realty', owners: [{ name: 'Demo Owner Varga', share: '70' }, { name: 'Demo Owner Ishikawa', share: '30' }] }
        : {
            ...party,
            organisation: 'Demo Realty',
            trustParties: [
              { name: 'Demo Trustee Halvorsen', role: 'Trustee' },
              { name: 'Demo Settlor Abiodun', role: 'Settlor' },
            ],
            beneficiaryGroup: 'Demo children of the settlor',
          },
    )
    print(key, time)
    expect(time.ownerLinks).toHaveLength(2)
    expect(time.clock.total('file'), 'an owner has no money step').toBe(0)
    heldToRecord(time, MODELLED_REAL_ESTATE_ONLY[key], `ae.real_estate ${key}`)
  })
}

/*
 * Sector link timing (11 December 2026): the owner's welcome screen at 390 and
 * 1440, for docs/screens/link. Runs only with LINK_TIME_SCREENS set to the
 * folder to write into. Opens the company's second owner's link, unthrottled,
 * and only looks at the welcome screen.
 */
test("screenshots of an owner's welcome screen", async ({ browser }) => {
  const folder = process.env['LINK_TIME_SCREENS']
  test.skip(folder === undefined || folder === '', 'Set LINK_TIME_SCREENS to take the screenshots')
  const out = path.resolve(folder ?? '.')
  fs.mkdirSync(out, { recursive: true })
  const ownerLinks = fs.existsSync(OWNER_LINKS()) ? (JSON.parse(fs.readFileSync(OWNER_LINKS(), 'utf8')) as LinkTime['ownerLinks']) : []
  const second = ownerLinks[1]
  expect(second, "the company test was shown the owners' links").toBeDefined()
  if (second === undefined) return
  for (const [width, height, ip] of [
    [390, 844, '198.51.100.86'],
    [1440, 900, '198.51.100.87'],
  ] as const) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: width < 600, extraHTTPHeaders: { 'x-real-ip': ip }, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    await page.goto(new URL(second.url).pathname)
    await streamed(page)
    const flow = page.getByTestId('link-flow')
    await expect(flow).toHaveAttribute('data-ready', 'true')
    await expect(flow).toHaveAttribute('data-screen', 'welcome')
    await expect(flow).toContainText(`It takes about ${String(MODELLED_LINK_MINUTES['ae.real_estate'].owner.promise)} minutes.`)
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: path.join(out, `link-welcome-owner-${String(width)}.png`), fullPage: true, animations: 'disabled', caret: 'hide' })
    await context.close()
  }
})

/*
 * Trusts pass (11 December 2026). A trust's own link at 390 and 1440, unthrottled
 * and untimed: the welcome screen and the owners step say "trust", never
 * "company"; the owners step names a trustee and a settlor by role, with no
 * share, and records the beneficiaries as a group. Each width opens a fresh
 * trust link (scripts/buyer-time-fixtures.ts, trustShots). With
 * LINK_TIME_SCREENS set, it also writes link-trust-welcome and
 * link-trust-owners at both widths, scale 2, for docs/screens/link.
 */
test("a trust's link says trust, names its people by role and records the beneficiaries as a group, at 390 and 1440", async ({ browser }) => {
  const folder = process.env['LINK_TIME_SCREENS']
  const out = folder === undefined || folder === '' ? undefined : path.resolve(folder)
  if (out !== undefined) fs.mkdirSync(out, { recursive: true })
  const { trustShots } = fixtures()
  const widths = [
    [390, 844, '198.51.100.88'],
    [1440, 900, '198.51.100.89'],
  ] as const
  for (const [index, [width, height, ip]] of widths.entries()) {
    const trust = trustShots[index]
    expect(trust, 'the fixtures made a trust link for each width').toBeDefined()
    if (trust === undefined) return
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: width < 600, extraHTTPHeaders: { 'x-real-ip': ip }, locale: 'en-AE', timezoneId: 'Asia/Dubai' })
    const page = await context.newPage()
    const flow = page.getByTestId('link-flow')
    const screen = (name: string) => expect(flow).toHaveAttribute('data-screen', name)
    const shot = async (name: string) => {
      if (out === undefined) return
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: path.join(out, `${name}-${String(width)}.png`), fullPage: true, animations: 'disabled', caret: 'hide' })
    }

    await page.goto(`/l/${trust.token}`)
    await streamed(page)
    await expect(flow).toHaveAttribute('data-ready', 'true')
    await screen('welcome')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Hello ${trust.name}`)
    await expect(flow).toContainText('trust')
    await expect(flow).not.toContainText(/compan/i)
    await shot('link-trust-welcome')

    await page.getByRole('button', { name: 'Start' }).click()
    await screen('consent')
    await page.getByRole('checkbox', { name: 'I have read this and I agree to these checks' }).click()
    await page.getByRole('button', { name: 'Agree and continue' }).click()
    await screen('identity')
    await expect(flow).not.toContainText(/compan/i)
    await page.getByRole('button', { name: 'Pass', exact: true }).click()
    await expect(page.getByTestId('identity-state')).toContainText('Identity check complete')
    await page.getByRole('button', { name: 'Continue' }).click()
    await screen('owners')
    await expect(flow).not.toContainText(/compan/i)

    for (const person of [
      { name: 'Demo Trustee Lindqvist', role: 'Trustee' },
      { name: 'Demo Settlor Moreau', role: 'Settlor' },
    ]) {
      await page.getByRole('button', { name: 'Add someone', exact: true }).click()
      await screen('ownerForm')
      await expect(page.getByLabel('Share they own, in percent')).toHaveCount(0)
      await page.getByRole('radio', { name: person.role, exact: true }).click()
      await page.getByLabel('Full name').fill(person.name)
      await page.getByRole('button', { name: 'Add', exact: true }).click()
      await screen('owners')
      await expect(page.getByTestId('owner-link').filter({ hasText: `${person.name} must confirm their own identity.` })).toBeVisible()
    }
    await page.getByRole('button', { name: 'Describe the beneficiaries as a group' }).click()
    await screen('groupForm')
    await page.getByLabel('The group of beneficiaries').fill('Demo grandchildren of the settlor')
    await page.getByRole('button', { name: 'Save the group' }).click()
    await screen('owners')
    await expect(page.getByTestId('owner-group')).toContainText('Demo grandchildren of the settlor')
    await expect(flow).not.toContainText(/compan/i)
    await shot('link-trust-owners')
    await context.close()
  }
})
