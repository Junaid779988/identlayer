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
 * here (open questions 148 and 191).
 *
 * Sector link timing (11 December 2026): each sector's company and trust are
 * walked too, the company listing two owners who are people and the trust
 * naming its trustee and settlor by role and describing its beneficiaries as
 * a group (trusts pass, 11 December 2026), each passing every person their
 * own link, giving one source with one document and sending; then the company's
 * first owner walks their own link (welcome, consent, identity, review,
 * send). Until then only the real estate company and owner were walked
 * (e2e/buyer-time.spec.ts), and the other sectors' welcome screens said the
 * real estate figures unmeasured.
 *
 * Each individual's total must stay under 10 minutes. Every welcome screen's
 * promise must be the total rounded up to the minute, and the figure
 * src/components/link/link-minutes.ts records for that sector and party,
 * which welcome-minutes.test.tsx holds the copy to. Each model is printed,
 * for docs/STATUS.md and link-minutes.ts.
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
import type { SectorTimeFixtures } from '../scripts/sector-time-fixtures'
import { MODELLED_OWNER_ENTITY_LINKS } from '../src/components/link/link-minutes'
import { heldToRecord, LIMIT_SECONDS, printWalk, promiseIsTheModel, throttle, walkLink, type LinkTime } from './link-time'

const fixtures = (): SectorTimeFixtures => JSON.parse(fs.readFileSync(path.join(E2E_DATA_DIR, 'sector-time-fixtures.json'), 'utf8')) as SectorTimeFixtures
const PACK = { dealer: 'ae.dpms', csp: 'ae.csp', auditors: 'ae.auditors' } as const
/* Each owner's test walks a link its company's test was shown, kept in the data directory so a failure in between keeps it. */
const OWNER_LINKS = (sector: string) => path.join(E2E_DATA_DIR, `sector-time-owner-links-${sector}.json`)
/* Each trust party's test walks a link its trust's test was shown (copy pass, 11 December 2026). */
const TRUST_LINKS = (sector: string) => path.join(E2E_DATA_DIR, `sector-time-trust-links-${sector}.json`)

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
test.setTimeout(300_000)
test.describe.configure({ mode: 'serial' })

const SOURCES = {
  dealer: { kind: 'Savings', amount: '32,000', detail: 'Demo savings held at a demo bank in London.' },
  csp: { kind: 'Savings', amount: '50,000', detail: 'Demo savings held at a demo bank in London.' },
  auditors: { kind: 'Savings', amount: '50,000', detail: 'Demo savings held at a demo bank in London.' },
} as const

const COMPANY_SOURCES = {
  dealer: { kind: 'Business income', amount: '320,000', detail: 'Demo trading income of the company, held at a demo bank in London.' },
  csp: { kind: 'Business income', amount: '50,000', detail: 'Demo trading income of the company, held at a demo bank in London.' },
  auditors: { kind: 'Business income', amount: '50,000', detail: 'Demo trading income of the company, held at a demo bank in London.' },
} as const
const TRUST_SOURCES = {
  dealer: { kind: 'Savings', amount: '120,000', detail: 'Demo savings of the trust, held at a demo bank in London.' },
  csp: { kind: 'Savings', amount: '50,000', detail: 'Demo savings of the trust, held at a demo bank in London.' },
  auditors: { kind: 'Savings', amount: '50,000', detail: 'Demo savings of the trust, held at a demo bank in London.' },
} as const

for (const [sector, label, address] of [
  ['dealer', "a dealer's", 91],
  ['csp', 'a corporate services', 92],
  ['auditors', 'an accounting', 93],
] as const) {
  const individual = sector === 'dealer' ? "a dealer's overseas customer" : sector === 'csp' ? 'an overseas corporate services client' : 'an overseas accounting client'
  test(`${individual} finishes the link on a phone over slow 4G in under 10 minutes, and the welcome screen says how long`, async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
    const party = fixtures()[sector]
    await context.setExtraHTTPHeaders({ 'x-real-ip': `198.51.100.${String(address)}` })
    await throttle(context, page)
    const time = await walkLink(page, { ...party, source: SOURCES[sector] })
    printWalk(`${sector} individual`, time)
    baseExpect(time.clock.seconds, time.summary).toBeLessThan(LIMIT_SECONDS)
    baseExpect((time.promisedMinutes ?? Number.POSITIVE_INFINITY) * 60, `the welcome screen promises the whole budget: ${time.summary}`).toBeLessThan(LIMIT_SECONDS)
    promiseIsTheModel(time, PACK[sector], 'individual')
  })

  test(`${label} overseas company lists two owners, passes each their own link and finishes on a phone over slow 4G, and the welcome screen says how long`, async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
    const party = fixtures().companies[sector]
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await context.setExtraHTTPHeaders({ 'x-real-ip': `198.51.100.${String(address + 10)}` })
    await throttle(context, page)
    const time = await walkLink(page, {
      ...party,
      owners: [
        { name: 'Demo Owner Whitfield', share: '60' },
        { name: 'Demo Owner Achebe', share: '40' },
      ],
      source: COMPANY_SOURCES[sector],
    })
    printWalk(`${sector} company`, time)
    baseExpect(time.ownerLinks).toHaveLength(2)
    fs.writeFileSync(OWNER_LINKS(sector), JSON.stringify(time.ownerLinks, null, 2), 'utf8')
    promiseIsTheModel(time, PACK[sector], 'company')
  })

  test(`an owner ${label} company named finishes their own link on a phone over slow 4G, and the welcome screen says how long`, async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
    const ownerLinks = fs.existsSync(OWNER_LINKS(sector)) ? (JSON.parse(fs.readFileSync(OWNER_LINKS(sector), 'utf8')) as LinkTime['ownerLinks']) : []
    const first = ownerLinks[0]
    baseExpect(first, "the company test was shown the owners' links").toBeDefined()
    if (first === undefined) return
    await context.setExtraHTTPHeaders({ 'x-real-ip': `198.51.100.${String(address + 20)}` })
    await throttle(context, page)
    const time = await walkLink(page, { name: first.name, token: first.url.split('/l/')[1] ?? '', organisation: fixtures().companies[sector].organisation })
    printWalk(`${sector} owner`, time)
    baseExpect(time.clock.total('file'), 'an owner has no money step').toBe(0)
    promiseIsTheModel(time, PACK[sector], 'owner')
  })

  test(`${label} overseas trust lists two people behind it, passes each their own link and finishes on a phone over slow 4G, and the welcome screen says how long`, async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
    const party = fixtures().trusts[sector]
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await context.setExtraHTTPHeaders({ 'x-real-ip': `198.51.100.${String(address + 30)}` })
    await throttle(context, page)
    const time = await walkLink(page, {
      ...party,
      /* Trusts pass (11 December 2026): named by role with no share, and the beneficiaries as a group. */
      trustParties: [
        { name: 'Demo Trustee Lindqvist', role: 'Trustee' },
        { name: 'Demo Settlor Moreau', role: 'Settlor' },
      ],
      beneficiaryGroup: 'Demo grandchildren of the settlor',
      source: TRUST_SOURCES[sector],
    })
    printWalk(`${sector} trust`, time)
    baseExpect(time.ownerLinks).toHaveLength(2)
    fs.writeFileSync(TRUST_LINKS(sector), JSON.stringify(time.ownerLinks, null, 2), 'utf8')
    promiseIsTheModel(time, PACK[sector], 'trust')
  })

  /* Copy pass (11 December 2026): the trust's trustee walks their own link, under the person owner's welcome line. */
  test(`a person ${label} trust named finishes their own link on a phone over slow 4G, and the welcome screen says how long`, async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
    const trustLinks = fs.existsSync(TRUST_LINKS(sector)) ? (JSON.parse(fs.readFileSync(TRUST_LINKS(sector), 'utf8')) as LinkTime['ownerLinks']) : []
    const first = trustLinks[0]
    baseExpect(first, "the trust test was shown the people's links").toBeDefined()
    if (first === undefined) return
    await context.setExtraHTTPHeaders({ 'x-real-ip': `198.51.100.${String(address + 40)}` })
    await throttle(context, page)
    const time = await walkLink(page, { name: first.name, token: first.url.split('/l/')[1] ?? '', organisation: fixtures().trusts[sector].organisation })
    printWalk(`${sector} trust party`, time)
    baseExpect(time.clock.total('file'), 'a person a trust named has no money step').toBe(0)
    promiseIsTheModel(time, PACK[sector], 'trustParty')
  })

  /*
   * Leftovers pass (11 December 2026): a company and a trust recorded as owners of a company customer, each given a
   * link of its own, walked here as e2e/buyer-time.spec.ts walks them in real estate: confirm the company or trust,
   * name its own two owners or two people (each passed their own link) and send, with no money step. Their welcome
   * line gives no number in any sector (question 387); the walk is held to the minutes recorded for its sector.
   */
  for (const [key, entity, offset] of [
    ['ownerCompany', 'a company', 50],
    ['ownerTrust', 'a trust', 60],
  ] as const) {
    test(`${entity} named as an owner of ${label} company customer finishes its own link on a phone over slow 4G, and the welcome screen gives no number`, async ({ page, context, browserName }) => {
      test.skip(browserName !== 'chromium', 'Throttling uses the Chrome DevTools Protocol.')
      const party = key === 'ownerCompany' ? fixtures().ownerCompanies[sector] : fixtures().ownerTrusts[sector]
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await context.setExtraHTTPHeaders({ 'x-real-ip': `198.51.100.${String(address + offset)}` })
      await throttle(context, page)
      const time = await walkLink(
        page,
        key === 'ownerCompany'
          ? { ...party, owners: [{ name: 'Demo Owner Lindgren', share: '70' }, { name: 'Demo Owner Okonkwo', share: '30' }] }
          : {
              ...party,
              trustParties: [
                { name: 'Demo Trustee Castellano', role: 'Trustee' },
                { name: 'Demo Settlor Nakamura', role: 'Settlor' },
              ],
              beneficiaryGroup: 'Demo nieces and nephews of the settlor',
            },
      )
      printWalk(`${sector} ${key}`, time)
      baseExpect(time.ownerLinks).toHaveLength(2)
      baseExpect(time.clock.total('file'), 'an owner has no money step').toBe(0)
      heldToRecord(time, MODELLED_OWNER_ENTITY_LINKS[PACK[sector]][key], `${PACK[sector]} ${key}`)
    })
  }
}
