/**
 * Countries pass (11 December 2026): every screen that records a party takes
 * its countries, and a country can be set or corrected afterwards, by an
 * officer or deputy, or by the holder of the party's link, append-only. Brief
 * 13 names residence or nationality as a risk factor, so after a change a
 * rating already made reads "Needs a new assessment" (the stale rating
 * mechanism of the ratings pass) until the officer assesses again.
 */
import { createSlidingWindowRateLimiter, PARTY_COUNTRY_RECORDED_EVENT, type EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { STALE_RATING_EVENT } from '../system'
import {
  addParty,
  assessPartyRisk,
  createDeal,
  declareOwner,
  giveLinkConsent,
  issuePartyLink,
  LINK_CONSENT_VERSION,
  linkFlowView,
  openPartyLink,
  partyForOfficer,
  queueForOfficer,
  recordDealerSale,
  recordPartyCountry,
  startDeal,
  UseCaseError,
  type Ctx,
} from './index'
import { storeCaller } from './_ctx'

const REALTY = DEMO_ORGS.realty.id
let h: Harness

beforeEach(async () => {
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

const later = (minutes: number) => {
  h.now = new Date(h.now.getTime() + minutes * 60_000)
}

async function events(kind: string, subjectId: string): Promise<EventRecord[]> {
  const officer = h.as('officer')
  return ((await officer.store.events.list(storeCaller(officer), REALTY, { subjectId })) as EventRecord[]).filter((event) => event.kind === kind)
}

async function buyer(countries: { residenceCountry?: string | null; nationalityCountry?: string | null } = {}) {
  const agent = h.as('agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Country Court', unit: '4', tenure: 'freehold', priceAed: 1_900_000 })
  const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Lindqvist', ...countries })
  return { dealId: deal.id, partyId: party.id }
}

describe('countries given when a party is made', () => {
  it('keeps the countries the wizard sends for each party', async () => {
    const made = await startDeal(h.as('agent'), {
      type: 'sale',
      emirate: 'Dubai',
      community: 'Demo Wizard Court',
      unit: '7',
      parties: [
        { side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Rahimi', residenceCountry: 'ir', nationalityCountry: 'GB' },
        { side: 'seller', kind: 'company', displayName: 'Demo Seller Holdings', residenceCountry: 'AE' },
      ],
    })
    const [person, company] = await Promise.all(made.partyIds.map((id) => h.host.store.parties.get(REALTY, id)))
    expect(person).toMatchObject({ residenceCountry: 'IR', nationalityCountry: 'GB' })
    expect(company).toMatchObject({ residenceCountry: 'AE', nationalityCountry: null })
  })

  it('records a dealer customer\'s nationality from the sale form', async () => {
    const dealer = DEMO_ORGS.dealer.id
    const sale = await recordDealerSale(h.as('dealer-sales', dealer), {
      customerId: null,
      newCustomer: { kind: 'individual', displayName: 'Demo Customer Moradi', residenceCountry: 'AE', nationalityCountry: 'IR' },
      goods: 'Demo gold bar, 100 grams',
      reference: null,
      amountAed: 20_000,
      method: 'bank_transfer',
      paidOn: null,
      thirdPartyPayer: false,
    })
    const onSale = await h.host.store.dealParties.list(dealer, { dealId: sale.saleId })
    const customer = await h.host.store.parties.get(dealer, onSale[0]!.partyId)
    expect(customer).toMatchObject({ residenceCountry: 'AE', nationalityCountry: 'IR' })
  })
})

describe('recordPartyCountry by an officer', () => {
  it('writes the row and one event whose summary keeps the earlier value', async () => {
    const { partyId } = await buyer({ residenceCountry: 'GB' })
    later(1)
    const result = await recordPartyCountry(h.as('officer'), { partyId, residenceCountry: 'IR', nationalityCountry: 'IR' })
    expect(result).toEqual({ partyId, changed: true })
    expect(await h.host.store.parties.get(REALTY, partyId)).toMatchObject({ residenceCountry: 'IR', nationalityCountry: 'IR' })
    const recorded = await events(PARTY_COUNTRY_RECORDED_EVENT, partyId)
    expect(recorded).toHaveLength(1)
    expect(recorded[0]).toMatchObject({ summary: 'Country of residence changed from GB to IR; Nationality recorded as IR', officerOnly: false, subjectType: 'party' })

    /* The same values again change nothing and write nothing. */
    expect(await recordPartyCountry(h.as('officer'), { partyId, residenceCountry: 'IR' })).toEqual({ partyId, changed: false })
    expect(await events(PARTY_COUNTRY_RECORDED_EVENT, partyId)).toHaveLength(1)

    /* Cleared with null, the earlier value kept in the event. */
    await recordPartyCountry(h.as('officer'), { partyId, nationalityCountry: null })
    const all = await events(PARTY_COUNTRY_RECORDED_EVENT, partyId)
    expect(all.map((event) => event.summary)).toContain('Nationality removed, was IR')
  })

  it('refuses an agent, a viewer, an unassigned code and a nationality for a company', async () => {
    const { partyId, dealId } = await buyer()
    expect(await code(recordPartyCountry(h.as('agent'), { partyId, residenceCountry: 'IR' }))).toBe('not_permitted')
    expect(await code(recordPartyCountry(h.as('viewer'), { partyId, residenceCountry: 'IR' }))).toBe('not_permitted')
    expect(await code(recordPartyCountry(h.asSystem(REALTY), { partyId, residenceCountry: 'IR' }))).toBe('not_permitted')
    expect(await code(recordPartyCountry(h.as('officer'), { partyId, residenceCountry: 'XK' }))).toBe('invalid_input')
    expect(await code(recordPartyCountry(h.as('officer'), { partyId }))).toBe('invalid_input')
    const { party: company } = await addParty(h.as('agent'), { dealId, side: 'seller', kind: 'company', displayName: 'Demo Seller Company' })
    expect(await code(recordPartyCountry(h.as('officer'), { partyId: company.id, nationalityCountry: 'AE' }))).toBe('invalid_input')
    expect(await recordPartyCountry(h.as('officer'), { partyId: company.id, residenceCountry: 'AE' })).toEqual({ partyId: company.id, changed: true })
  })

  it('marks a rating already made as needing a new assessment, in the same write, until the officer assesses again', async () => {
    const { partyId, dealId } = await buyer({ residenceCountry: 'GB', nationalityCountry: 'GB' })
    const rated = await assessPartyRisk(h.as('officer'), { partyId, dealId, onboardingChannel: 'face_to_face' })
    expect(rated.rating).not.toBe('high')
    expect((await partyForOfficer(h.as('officer'), { partyId })).risk?.reassessment).toBeNull()

    later(5)
    await recordPartyCountry(h.as('officer'), { partyId, residenceCountry: 'IR' })
    const stale = await events(STALE_RATING_EVENT, partyId)
    expect(stale).toHaveLength(1)
    expect(stale[0]).toMatchObject({ officerOnly: true, actor: 'system:country-list', summary: 'Rating needs a new assessment: a country of residence or nationality was set or corrected' })
    expect((await partyForOfficer(h.as('officer'), { partyId })).risk?.reassessment).toBe('party_country_changed')
    const queue = await queueForOfficer(h.as('officer'))
    expect(queue.some((item) => item.kind === 'reassessment_needed' && item.id === `reassess:${partyId}` && item.reason === 'party_country_changed')).toBe(true)

    /* A second correction before the officer assesses again writes no second stale event. */
    later(1)
    await recordPartyCountry(h.as('officer'), { partyId, nationalityCountry: 'IR' })
    expect(await events(STALE_RATING_EVENT, partyId)).toHaveLength(1)

    /* The officer assesses again: the country factor now fires, and the rating is current. */
    later(5)
    const again = await assessPartyRisk(h.as('officer'), { partyId, dealId, onboardingChannel: 'face_to_face' })
    expect(again.rating).toBe('high')
    expect((await partyForOfficer(h.as('officer'), { partyId })).risk?.reassessment).toBeNull()
  })
})

describe('recordPartyCountry by the holder of a link', () => {
  it('sets the holder\'s own countries after consent, and an owner they named, and tells them nothing of a rating', async () => {
    const agent = h.as('agent')
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Link Court', unit: '9', tenure: 'freehold', priceAed: 3_100_000 })
    const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Cedar Trading' })
    const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
    const holder = await open(token)
    expect(await code(recordPartyCountry(holder, { partyId: company.id, residenceCountry: 'AE' }))).toBe('blocked')
    await giveLinkConsent(holder, { textVersion: LINK_CONSENT_VERSION, agreed: true })

    expect(await recordPartyCountry(holder, { partyId: company.id, residenceCountry: 'AE' })).toEqual({ partyId: company.id, changed: true })
    expect((await linkFlowView(holder)).party).toMatchObject({ residenceCountry: 'AE', nationalityCountry: null })

    /* The owner step: a person's countries given as they are named. */
    const owner = await declareOwner(holder, { parentPartyId: company.id, type: 'person', displayName: 'Demo Owner Rahma', ownershipPercent: 60, residenceCountry: 'GB', nationalityCountry: 'MM' })
    expect(await h.host.store.parties.get(REALTY, owner.ownerPartyId)).toMatchObject({ residenceCountry: 'GB', nationalityCountry: 'MM' })
    const ownerCompany = await declareOwner(holder, { parentPartyId: company.id, type: 'company', displayName: 'Demo Parent Holdings', ownershipPercent: 40, residenceCountry: 'AE', nationalityCountry: 'AE' })
    expect(await h.host.store.parties.get(REALTY, ownerCompany.ownerPartyId)).toMatchObject({ residenceCountry: 'AE', nationalityCountry: null })

    /* And corrected later by the holder. */
    expect(await recordPartyCountry(holder, { partyId: owner.ownerPartyId, residenceCountry: 'AE' })).toEqual({ partyId: owner.ownerPartyId, changed: true })

    /* A party the link does not reach answers as if it did not exist. */
    const { party: other } = await addParty(agent, { dealId: deal.id, side: 'seller', kind: 'individual', displayName: 'Demo Seller Other' })
    expect(await code(recordPartyCountry(holder, { partyId: other.id, residenceCountry: 'AE' }))).toBe('not_found')
  })

  it('marks the rating stale when the holder corrects a country after the officer rated them', async () => {
    const { partyId, dealId } = await buyer({ residenceCountry: 'GB' })
    const { token } = await issuePartyLink(h.as('agent'), { partyId, dealId })
    const holder = await open(token)
    await giveLinkConsent(holder, { textVersion: LINK_CONSENT_VERSION, agreed: true })
    await assessPartyRisk(h.as('officer'), { partyId, dealId, onboardingChannel: 'face_to_face' })
    later(3)
    const answer = await recordPartyCountry(await open(token), { partyId, residenceCountry: 'KP' })
    expect(answer).toEqual({ partyId, changed: true })
    expect(await events(STALE_RATING_EVENT, partyId)).toHaveLength(1)
    expect((await partyForOfficer(h.as('officer'), { partyId })).risk?.reassessment).toBe('party_country_changed')
  })
})

describe('a country corrected on an owner (review of the countries pass)', () => {
  it('marks the rating of every party above the owner as needing a new assessment, since that rating read the owner\'s countries', async () => {
    const agent = h.as('agent')
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Owner Court', unit: '11', tenure: 'freehold', priceAed: 2_400_000 })
    const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Owner Holdings', residenceCountry: 'AE' })
    const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
    const holder = await open(token)
    await giveLinkConsent(holder, { textVersion: LINK_CONSENT_VERSION, agreed: true })
    const owner = await declareOwner(holder, { parentPartyId: company.id, type: 'person', displayName: 'Demo Owner Sadiq', ownershipPercent: 80, residenceCountry: 'GB', nationalityCountry: 'GB' })

    const rated = await assessPartyRisk(h.as('officer'), { partyId: company.id, dealId: deal.id, onboardingChannel: 'face_to_face' })
    expect(rated.rating).not.toBe('high')
    expect((await partyForOfficer(h.as('officer'), { partyId: company.id })).risk?.reassessment).toBeNull()

    later(5)
    await recordPartyCountry(h.as('officer'), { partyId: owner.ownerPartyId, nationalityCountry: 'IR' })
    expect(await events(STALE_RATING_EVENT, company.id)).toHaveLength(1)
    expect((await partyForOfficer(h.as('officer'), { partyId: company.id })).risk?.reassessment).toBe('party_country_changed')

    /* Assessed again, the owner's country now counts, and the company's rating is current. */
    later(5)
    const again = await assessPartyRisk(h.as('officer'), { partyId: company.id, dealId: deal.id, onboardingChannel: 'face_to_face' })
    expect(again.rating).toBe('high')
    expect((await partyForOfficer(h.as('officer'), { partyId: company.id })).risk?.reassessment).toBeNull()
  })
})
