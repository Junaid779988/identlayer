/**
 * Sector pass (11 December 2026): a dealer's customer opens the shared link
 * flow. The link names the organisation's pack, so the page shows the
 * sector's words and colour; the customer agrees to the dealer's own consent
 * wording, never real estate's; no developer share is recorded outside real
 * estate; and identity reuse, which is between brokerages, is never offered.
 */
import { createSlidingWindowRateLimiter, getSectorPack } from '@identlayer/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { clientMessages } from '../../i18n/messages'
import { DEMO_ORGS } from '../personas'
import {
  declareOwner,
  giveLinkConsent,
  issuePartyLink,
  LINK_CONSENT_VERSION,
  LINK_CONSENT_VERSIONS,
  linkFlowView,
  linkSectorOf,
  openEngagement,
  openPartyLink,
  recordDealerSale,
  reuseOfferForLink,
  REUSE_CONSENT_VERSION,
  shareReusedIdentity,
  UseCaseError,
  type Ctx,
} from './index'

const DEALER = DEMO_ORGS.dealer.id
let h: Harness

beforeEach(async () => {
  vi.stubEnv('IDENTLAYER_FLAG_REUSABLE_IDENTITY', 'demo')
  h = await seededHarness()
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return (error as Error).name
  }
  return 'no error'
}

async function open(token: string): Promise<Ctx> {
  const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'test' })
  if (!opened.ok) throw new Error(opened.reason)
  return h.viaLink(opened.actor)
}

async function dealerCustomer(name = 'Demo Customer Sector') {
  const sale = await recordDealerSale(h.as('dealer-sales'), {
    newCustomer: { kind: 'individual', displayName: name, residenceCountry: 'AE', nationalityCountry: 'AE' },
    goods: 'Demo gold bangles',
    amountAed: 12_000,
    method: 'bank_transfer',
  })
  const link = await issuePartyLink(h.as('dealer-sales'), { partyId: sale.customerId, dealId: sale.saleId })
  return { ...sale, token: link.token }
}

describe("a dealer's customer on the link flow", () => {
  it("names the dealer's pack, for the page's words and colour", async () => {
    const { token } = await dealerCustomer()
    const ctx = await open(token)
    expect(await linkSectorOf(ctx)).toBe('ae.dpms')
    expect((await linkFlowView(ctx)).organisation.name).toBe(DEMO_ORGS.dealer.name)
    expect(await code(linkSectorOf(h.as('dealer-sales')))).toBe('not_permitted')
  })

  it("accepts the dealer's consent wording only, and records no developer share", async () => {
    const { token, customerId } = await dealerCustomer()
    expect(await code(giveLinkConsent(await open(token), { textVersion: LINK_CONSENT_VERSION, agreed: true }))).toBe('conflict')
    const result = await giveLinkConsent(await open(token), { textVersion: LINK_CONSENT_VERSIONS['ae.dpms'], agreed: true, shareWithDeveloper: true })
    expect(result).toMatchObject({ textVersion: 'en-dpms-2026-12-11', shareWithDeveloper: false })
    const officer = h.as('dealer-officer')
    const kinds = (await officer.store.events.list(officer.caller as never, DEALER, { subjectId: customerId })).map((event) => event.kind)
    expect(kinds).toContain('consent.checks')
    expect(kinds).not.toContain('consent.share_with_developer')
  })

  it('is never offered identity reuse, and cannot share one, even with the flag on for demo organisations', async () => {
    const { token, customerId } = await dealerCustomer('Demo Customer Reuse')
    const realty = await h.host.store.verifications.list(DEMO_ORGS.realty.id)
    const passed = realty.find((row) => row.reviewAnswer === 'GREEN')
    expect(passed).toBeDefined()
    h.gateways.reuse.register({ sourceOrgId: DEMO_ORGS.realty.id, sourcePartyId: passed!.partyId, verifiedAt: passed!.createdAt, alsoHeldBy: [{ orgId: DEALER, partyId: customerId }] })
    expect(await reuseOfferForLink(await open(token))).toEqual({ state: 'none' })
    expect(await code(shareReusedIdentity(await open(token), { textVersion: REUSE_CONSENT_VERSION, agreed: true }))).toBe('not_permitted')
  })
})

describe('the party link email in the sector of the organisation that sends it', () => {
  const RE = /\b(brokers?|brokerages?|propert(y|ies)|real estate|developers?|buyers?|sellers?)\b/i

  it("a dealer's customer, a corporate services client and an accounting client get their own sector's words, never a broker's", async () => {
    const sale = await recordDealerSale(h.as('dealer-sales'), { newCustomer: { kind: 'individual', displayName: 'Demo Customer Mail', residenceCountry: 'AE', nationalityCountry: 'AE' }, goods: 'Demo gold coins', amountAed: 9_000, method: 'cash' })
    await issuePartyLink(h.as('dealer-sales'), { partyId: sale.customerId, dealId: sale.saleId, email: 'demo.customer.mail@example.test' })
    const dealer = (await h.gateways.email.list()).at(-1)!
    expect(dealer).toMatchObject({ to: 'demo.customer.mail@example.test', tag: 'party_link' })
    expect(dealer.text).toContain('UAE law requires a dealer in precious metals and stones to confirm who it deals with in a cash deal, or linked deals, of AED 55,000 or more.')
    for (const [staff, pack, sector] of [['csp-staff', 'ae.csp', 'company or trust service provider'], ['auditors-staff', 'ae.auditors', 'accountant who handles money']] as const) {
      const opened = await openEngagement(h.as(staff), { serviceId: getSectorPack(pack).scope[0]!.activities[0]!.id, title: 'Demo engagement mail', client: { kind: 'individual', displayName: 'Demo Client Mail', residenceCountry: 'AE', nationalityCountry: 'AE' } })
      await issuePartyLink(h.as(staff), { partyId: opened.clientPartyId, dealId: opened.engagementId, email: `demo.${staff}@example.test` })
      const sent = (await h.gateways.email.list()).at(-1)!
      expect(sent.text).toContain(sector)
      expect(sent.text).not.toMatch(/\b(sale|purchase)\b/i)
      expect(`${sent.subject} ${sent.text} ${sent.html}`).not.toMatch(RE)
    }
    expect(`${dealer.subject} ${dealer.text} ${dealer.html}`).not.toMatch(RE)
  })

  it("an owner named by a dealer's company customer gets the dealer's words by email, never a broker's (sector pass review)", async () => {
    const sale = await recordDealerSale(h.as('dealer-sales'), { newCustomer: { kind: 'company', displayName: 'Demo Owner Mail Trading', residenceCountry: 'AE', nationalityCountry: 'AE' }, goods: 'Demo gold bars', amountAed: 70_000, method: 'bank_transfer' })
    const link = await issuePartyLink(h.as('dealer-sales'), { partyId: sale.customerId, dealId: sale.saleId })
    const ctx = await open(link.token)
    await giveLinkConsent(ctx, { textVersion: LINK_CONSENT_VERSIONS['ae.dpms'], agreed: true })
    await declareOwner(ctx, { parentPartyId: sale.customerId, type: 'person', displayName: 'Demo Owner Mail', ownershipPercent: 60, email: 'demo.owner.mail@example.test' })
    const sent = (await h.gateways.email.list()).at(-1)!
    expect(sent.to).toBe('demo.owner.mail@example.test')
    expect(sent.text).toContain('UAE law requires a dealer in precious metals and stones')
    expect(`${sent.subject} ${sent.text} ${sent.html}`).not.toMatch(RE)
  })

  it('a brokerage keeps its words, and no email words travel to the browser', async () => {
    const realty = (await h.host.store.parties.list(DEMO_ORGS.realty.id)).find((party) => party.kind === 'individual')!
    await issuePartyLink(h.as('agent'), { partyId: realty.id, dealId: null, email: 'demo.realty.mail@example.test' })
    expect((await h.gateways.email.list()).at(-1)!.text).toContain('UAE law requires your broker to confirm who you are.')
    expect(clientMessages.system).not.toHaveProperty('email')
    expect(JSON.stringify(clientMessages)).not.toMatch(/your broker|property sale/i)
  })
})
