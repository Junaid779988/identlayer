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
 */
import { expect as baseExpect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import type { BuyerTimeFixtures } from '../scripts/buyer-time-fixtures'
import { LIMIT_SECONDS, throttle, walkLink, type LinkTime } from './link-time'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
test.setTimeout(300_000)
/* The owner's test walks a link the company's test was shown, kept in the data directory so a failure in between keeps it. */
test.describe.configure({ mode: 'serial' })
const OWNER_LINKS = () => path.join(E2E_DATA_DIR, 'buyer-time-owner-links.json')
const expect = baseExpect.configure({ timeout: 60_000 })
const fixtures = (): BuyerTimeFixtures => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'buyer-time-fixtures.json'), 'utf8')) as BuyerTimeFixtures

/** Say what is true: the welcome screen's promise is the model rounded up to the minute, not a safe overstatement. */
function promiseIsTheModel({ clock, promisedMinutes, summary }: LinkTime): void {
  expect(promisedMinutes * 60, `the welcome screen promises less than the model: ${summary}`).toBeGreaterThanOrEqual(clock.seconds)
  expect(promisedMinutes, `the welcome screen promises more than the model, rounded up: ${summary}`).toBe(Math.ceil(clock.seconds / 60))
}

function print(who: string, time: LinkTime): void {
  console.log(`${who}: ${time.summary}`)
  for (const step of time.clock.steps) console.log(`  ${step.seconds.toFixed(1).padStart(6)} s  ${step.step}`)
}

test('an overseas buyer finishes the link on a phone over slow 4G in under 10 minutes, and the welcome screen says how long', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
  const { buyer } = fixtures()
  await context.setExtraHTTPHeaders({ 'x-real-ip': '198.51.100.82' })
  await throttle(context, page)
  const time = await walkLink(page, { ...buyer, organisation: 'Demo Realty', source: { kind: 'Savings', amount: '2,100,000', detail: 'Demo savings held at a demo bank in London.' } })
  print('buyer', time)
  const { clock, promisedMinutes, summary } = time

  expect(clock.seconds, summary).toBeLessThan(LIMIT_SECONDS)
  expect(promisedMinutes * 60, `the welcome screen promises the whole budget: ${summary}`).toBeLessThan(LIMIT_SECONDS)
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
  promiseIsTheModel(time)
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
  promiseIsTheModel(time)
})
