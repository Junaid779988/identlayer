/**
 * The brief's time measure for the other sectors' links (payloads pass, 11
 * December 2026). e2e/buyer-time.spec.ts times a real estate buyer; this
 * times the same /l/<token> flow, by the same model and walk
 * (e2e/link-time.ts), for one overseas individual in each other sector: a
 * dealer's customer (Demo Gold and Gems), a corporate services client (Demo
 * Corporate Services) and an accounting client (Demo Audit and Accounting).
 * Each walks welcome, consent, identity, one source of money with one
 * document, review and send, at 390 px over our model of slow 4G.
 *
 * The model is ours, not a measurement, and the identity step counts the
 * time the identity screen promises, since the Sumsub WebSDK has never run
 * here (open questions 148 and 191). A company buying with two owners, and
 * an owner's own link, are timed in e2e/buyer-time.spec.ts (timing pass,
 * question 192); the other sectors' company links share that flow and copy.
 *
 * Each total must stay under 10 minutes, and the welcome screen's promise
 * (the base "It takes about 9 minutes", which no sector overrides) must be
 * the total rounded up to the minute, as for the buyer. Each sector's model
 * is printed, for docs/STATUS.md.
 *
 * It runs on a production build, on its own port and data directory:
 *
 *   NEXT_DIST_DIR=.next-sector-time node_modules/.bin/next build
 *   CMD='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/jiti scripts/sector-time-fixtures.ts && node_modules/.bin/next start -p 3383'
 *   E2E_PORT=3383 E2E_DATA_NAME=sector-time-e2e NEXT_DIST_DIR=.next-sector-time E2E_SERVER_COMMAND="$CMD" \
 *     node_modules/.bin/playwright test --project=sector-time
 *
 * BUYER_TIME_LINES=1 prints the lines counted as read on each screen.
 */
import { expect as baseExpect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { E2E_DATA_DIR } from '../playwright.config'
import { LIMIT_SECONDS, throttle, walkLink } from './link-time'

interface Party {
  name: string
  token: string
  organisation: string
}
const fixtures = (): Record<'dealer' | 'csp' | 'auditors', Party> => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'sector-time-fixtures.json'), 'utf8'))

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
test.setTimeout(300_000)

const SOURCES = {
  dealer: { kind: 'Savings', amount: '32,000', detail: 'Demo savings held at a demo bank in London.' },
  csp: { kind: 'Savings', amount: '50,000', detail: 'Demo savings held at a demo bank in London.' },
  auditors: { kind: 'Savings', amount: '50,000', detail: 'Demo savings held at a demo bank in London.' },
} as const

for (const [sector, label, address] of [
  ['dealer', "a dealer's overseas customer", 91],
  ['csp', 'an overseas corporate services client', 92],
  ['auditors', 'an overseas accounting client', 93],
] as const) {
  test(`${label} finishes the link on a phone over slow 4G in under 10 minutes, and the welcome screen says how long`, async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
    const party = fixtures()[sector]
    await context.setExtraHTTPHeaders({ 'x-real-ip': `198.51.100.${String(address)}` })
    await throttle(context, page)
    const { clock, promisedMinutes, summary } = await walkLink(page, { ...party, source: SOURCES[sector] })
    console.log(`${sector}: ${summary}`)
    for (const step of clock.steps) console.log(`  ${step.seconds.toFixed(1).padStart(6)} s  ${step.step}`)

    baseExpect(clock.seconds, summary).toBeLessThan(LIMIT_SECONDS)
    baseExpect(promisedMinutes * 60, `the welcome screen promises less than the model: ${summary}`).toBeGreaterThanOrEqual(clock.seconds)
    baseExpect(promisedMinutes * 60, `the welcome screen promises the whole budget: ${summary}`).toBeLessThan(LIMIT_SECONDS)
    /* Say what is true: the promise is the model rounded up to the minute, not a safe overstatement. */
    baseExpect(promisedMinutes, `the welcome screen promises more than the model, rounded up: ${summary}`).toBe(Math.ceil(clock.seconds / 60))
  })
}
