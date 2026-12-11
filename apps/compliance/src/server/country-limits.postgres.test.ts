/**
 * Country limits pass (11 December 2026).
 *
 * 1. Beside a country reason, on every risk meter and on the business risk
 *    page, the officer sees the list's date and what it leaves out (no grey
 *    list, the update cycle, open question 12): core
 *    AE_HIGH_RISK_COUNTRIES_LIMITS, worded in console.json `countryList`.
 * 2. A rating row records the list it read (risk_assessments.country_list,
 *    supabase/migrations/20261211170500_risk_country_list.sql). A rating with
 *    no list, or another version of it, is checked on read: its meter says it
 *    needs a new assessment and the officer queue lists it. The old rating is
 *    never changed (append-only) and nothing is re-rated (ground rule 1); the
 *    officer's new assessment clears it.
 * 3. The link view's role is `customer`, not the deal side `buyer`.
 *
 * On the local store and on PGlite with every migration (and on a throwaway
 * Postgres server when IDENTLAYER_TEST_DATABASE_URL names one).
 */
import { AE_HIGH_RISK_COUNTRIES_LIMITS, countryListStamp, aeHighRiskCountryList, hashCanonical, type CountryListStamp } from '@identlayer/core'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import consoleWords from '@/messages/en/console.json'
import { COUNTRY_LIST_LIMIT_KEYS } from '@/components/console/countryList'
import { seededHarness, type Harness } from '../test/harness'
import { boundCaller, boundWorld } from './auth/bound-fixture'
import { linkFlowRole } from './usecases/linkFlowView'
import {
  addParty,
  assessDealerRisk,
  assessEngagementRisk,
  assessPartyRisk,
  businessRiskForOfficer,
  createDeal,
  dealerCustomerForOfficer,
  dealForDecision,
  engagementForOfficer,
  openEngagement,
  partyForOfficer,
  queueForOfficer,
  recordDealerSale,
  storeCaller,
  type Ctx,
} from './usecases'

const CURRENT = countryListStamp(aeHighRiskCountryList()) as CountryListStamp
/** The same circular's list on an earlier date: a version the app no longer holds. */
const EARLIER: CountryListStamp = { ...CURRENT, asOf: '2026-02-13' }

/** A rating row as one stored before this pass (no list) or against an earlier list, appended as the officer, as assessPartyRisk does. */
async function storedRating(officer: Ctx, partyId: string, countryList: CountryListStamp | undefined) {
  return officer.store.riskAssessments.append(officer.orgId, {
    subjectType: 'party',
    subjectId: partyId,
    score: 20,
    rating: 'low',
    factors: [],
    engineVersion: '0.1.0',
    packVersion: 'demo',
    ...(countryList !== undefined ? { countryList } : {}),
  })
}

/** The whole path on one store: stamp, stale on read, queue, the old row kept, a new assessment clears it. */
async function staleRatingPath(agent: Ctx, officer: Ctx) {
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Stale Court', unit: '7', tenure: 'freehold', priceAed: 1_200_000, permitOrTitleReference: 'DEMO-PERMIT-STALE' })
  const { party: before } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Before', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const { party: earlier } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Earlier', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const { party: iran } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Tehrani', residenceCountry: 'IR', nationalityCountry: 'AE' })

  /* A new assessment records the list it read, and reads back the same on this store. */
  const fresh = await assessPartyRisk(officer, { partyId: iran.id, dealId: deal.id, onboardingChannel: 'face_to_face' })
  expect(fresh.riskAssessment.countryList).toEqual(CURRENT)
  const readBack = (await officer.store.riskAssessments.list(officer.orgId, { subjectId: iran.id })).find((row) => row.id === fresh.riskAssessment.id)
  expect(readBack?.countryList).toEqual(CURRENT)

  /* Ratings stored before the list was read, and against an earlier list. */
  const old = await storedRating(officer, before.id, undefined)
  expect(old.countryList ?? null).toBeNull()
  await storedRating(officer, earlier.id, EARLIER)

  const reassess = (await queueForOfficer(officer)).filter((item) => item.kind === 'reassessment_needed')
  const byParty = new Map(reassess.map((item) => [item.partyId, item]))
  expect(byParty.get(before.id)).toMatchObject({ kind: 'reassessment_needed', reason: 'assessed_without_country_list', rating: 'low', riskAssessmentId: old.id, dealId: deal.id, deadline: { kind: 'none' } })
  expect(byParty.get(earlier.id)).toMatchObject({ reason: 'country_list_changed' })
  expect(byParty.has(iran.id)).toBe(false)

  /* Stale pass: reading writes nothing; a second read adds nothing either. */
  await queueForOfficer(officer)
  const staleEvents = async (partyId: string) => (await officer.store.events.list(storeCaller(officer), officer.orgId, { subjectId: partyId })).filter((event) => event.kind === 'risk.reassessment_needed')
  for (const id of [before.id, earlier.id, iran.id]) expect(await staleEvents(id)).toEqual([])

  /* Ratings pass: the local store repeats the database's shape check on country_list; both refuse a list without countries. */
  await expect(storedRating(officer, iran.id, { sourceName: 'x', asOf: '2026-06-19' } as unknown as CountryListStamp)).rejects.toThrow()

  /* The meter says so; the rating itself is still the stored one. */
  const view = await partyForOfficer(officer, { partyId: before.id })
  expect(view.risk).toMatchObject({ rating: 'low', reassessment: 'assessed_without_country_list' })
  const card = (await dealForDecision(officer, { dealId: deal.id })).partyDetail.find((party) => party.partyId === earlier.id)
  expect(card).toMatchObject({ rating: 'low', reassessment: 'country_list_changed' })

  /* The officer assesses again: a new row, the old one kept, and the item leaves the queue. */
  await assessPartyRisk(officer, { partyId: before.id, dealId: deal.id, onboardingChannel: 'face_to_face' })
  /* Stale pass: the officer's new assessment put the replaced rating's stale event on record first, once, by the system, read back on this store. */
  const recorded = await staleEvents(before.id)
  expect(recorded).toHaveLength(1)
  expect(recorded[0]).toMatchObject({ subjectType: 'party', actor: 'system:country-list', officerOnly: true })
  expect(recorded[0]?.payloadHash).toBe(hashCanonical({ riskAssessmentId: old.id, reason: 'assessed_without_country_list', listVersion: hashCanonical(CURRENT) }))
  expect(await staleEvents(earlier.id)).toEqual([])
  const rows = await officer.store.riskAssessments.list(officer.orgId, { subjectId: before.id })
  expect(rows.map((row) => row.id)).toContain(old.id)
  expect(rows).toHaveLength(2)
  expect((await queueForOfficer(officer)).some((item) => item.kind === 'reassessment_needed' && item.partyId === before.id)).toBe(false)
  expect((await partyForOfficer(officer, { partyId: before.id })).risk?.reassessment).toBeNull()
  return { iranId: iran.id, dealId: deal.id }
}

describe('the country list limits beside a country reason (local store)', () => {
  let h: Harness

  it('has one sentence in messages/en for each limit of the data, and no em dash', async () => {
    expect(COUNTRY_LIST_LIMIT_KEYS).toHaveLength(AE_HIGH_RISK_COUNTRIES_LIMITS.length)
    const limits = consoleWords.countryList.limit as Record<string, string>
    expect(Object.keys(limits).sort()).toEqual([...COUNTRY_LIST_LIMIT_KEYS].sort())
    expect(limits['greyList']).toMatch(/grey list/)
    expect(limits['reports']).toMatch(/not confirmed/)
    expect(JSON.stringify(consoleWords.countryList)).not.toMatch(new RegExp(String.fromCharCode(0x2014)))
  })

  it('is on the party page, the deal page and the business risk page, with the circular and its date', async () => {
    h = await seededHarness()
    const { iranId, dealId } = await staleRatingPath(h.as('agent'), h.as('officer'))
    const view = await partyForOfficer(h.as('officer'), { partyId: iranId })
    expect(view.risk?.factors.find((factor) => factor.factorId === 're.high_risk_jurisdiction')?.country).toBe(true)
    expect(view.risk?.factors.filter((factor) => factor.factorId !== 're.high_risk_jurisdiction').every((factor) => !factor.country)).toBe(true)
    expect(view.risk?.countryList).toMatchObject({ reference: 'MoET/AML/002/2026', asOf: '2026-06-19', sourceUrl: expect.stringMatching(/^https:\/\//), openQuestion: 12, limits: 3, sources: { greyList: { requirementId: 'CR-049' }, changes: { requirementId: 'CR-037' }, reports: { kind: 'not_confirmed', openQuestion: 12 } } })
    const card = (await dealForDecision(h.as('officer'), { dealId })).partyDetail.find((party) => party.partyId === iranId)
    expect(card?.countryList).toMatchObject({ reference: 'MoET/AML/002/2026', asOf: '2026-06-19' })
    const risk = await businessRiskForOfficer(h.as('officer'))
    expect(risk.countryList).toMatchObject({ reference: 'MoET/AML/002/2026', asOf: '2026-06-19', openQuestion: 12 })
  })

  it('is not on a deal card whose meter shows no country reason', async () => {
    h = await seededHarness()
    const dealId = h.seed.deals.highRisk
    const { party } = await addParty(h.as('agent'), { dealId, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Local', residenceCountry: 'AE', nationalityCountry: 'AE' })
    await assessPartyRisk(h.as('officer'), { partyId: party.id, dealId, onboardingChannel: 'face_to_face' })
    const card = (await dealForDecision(h.as('officer'), { dealId })).partyDetail.find((item) => item.partyId === party.id)
    expect(card?.countryList).toBeNull()
    expect(card?.reassessment).toBeNull()
  })

  it('the seed rates through the use case, so no demo rating starts out stale', async () => {
    h = await seededHarness()
    expect((await queueForOfficer(h.as('officer'))).filter((item) => item.kind === 'reassessment_needed')).toEqual([])
  })

  it('reaches the dealer and provider meters, with the same check on a stored rating', async () => {
    h = await seededHarness()
    const made = await recordDealerSale(h.as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Buyer Rahimi', residenceCountry: 'AE', nationalityCountry: 'IR' },
      goods: 'Gold bar, 100 grams',
      reference: null,
      amountAed: 30_000,
      method: 'bank_transfer',
    })
    await assessDealerRisk(h.as('dealer-officer'), { partyId: made.customerId, context: 'customer', onboardingChannel: 'face_to_face' })
    let dealer = await dealerCustomerForOfficer(h.as('dealer-officer'), { customerId: made.customerId })
    expect(dealer.risk).toMatchObject({ countryList: { asOf: '2026-06-19' }, reassessment: null })
    await storedRating(h.as('dealer-officer'), made.customerId, EARLIER)
    dealer = await dealerCustomerForOfficer(h.as('dealer-officer'), { customerId: made.customerId })
    expect(dealer.risk).toMatchObject({ rating: 'low', countryList: null, reassessment: 'country_list_changed' })

    const opened = await openEngagement(h.as('csp-staff'), {
      serviceId: 'nominee_shareholder',
      title: 'Demo engagement for a limits test',
      reference: 'DEMO-ENG-9322',
      client: { kind: 'individual', displayName: 'Demo Client Thein', residenceCountry: 'MM', nationalityCountry: 'AE' },
    })
    await assessEngagementRisk(h.as('csp-officer'), { engagementId: opened.engagementId })
    const engagement = await engagementForOfficer(h.as('csp-officer'), { engagementId: opened.engagementId })
    expect(engagement.risk.assessment).toMatchObject({ countryList: { reference: 'MoET/AML/002/2026' }, reassessment: null })
  })
})

describe('the link view role is sector-neutral', () => {
  it('sends customer for a real estate buyer, a dealer customer and a provider client, and keeps seller and owner', async () => {
    const h = await seededHarness()
    const dealId = h.seed.deals.highRisk
    const { party: buyer } = await addParty(h.as('agent'), { dealId, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Role', residenceCountry: 'AE', nationalityCountry: 'AE' })
    const { party: seller } = await addParty(h.as('agent'), { dealId, side: 'seller', kind: 'individual', displayName: 'Demo Seller Role', residenceCountry: 'AE', nationalityCountry: 'AE' })
    expect(await linkFlowRole(h.as('officer'), buyer.id, dealId)).toBe('customer')
    expect(await linkFlowRole(h.as('officer'), seller.id, dealId)).toBe('seller')

    const sale = await recordDealerSale(h.as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Buyer Neutral', residenceCountry: 'AE', nationalityCountry: 'AE' },
      goods: 'Gold bar, 50 grams',
      reference: null,
      amountAed: 10_000,
      method: 'bank_transfer',
    })
    expect(await linkFlowRole(h.as('dealer-officer'), sale.customerId, sale.saleId)).toBe('customer')
    const opened = await openEngagement(h.as('csp-staff'), {
      serviceId: 'nominee_shareholder',
      title: 'Demo engagement for a role test',
      reference: 'DEMO-ENG-9323',
      client: { kind: 'individual', displayName: 'Demo Client Role', residenceCountry: 'AE', nationalityCountry: 'AE' },
    })
    expect(await linkFlowRole(h.as('csp-officer'), opened.clientPartyId, opened.engagementId)).toBe('customer')
  })
})

const ORG = '7a8b9cad-becf-4d01-a243-5c6d7e8f9a0b'
const person = (n: number) => `8b9cadbe-cfd0-4e12-a354-${String(n).padStart(12, '0')}`
const OFFICER = boundCaller(person(1), ORG, 'officer')
const AGENT = boundCaller(person(2), ORG, 'agent')

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    it('stores the list a rating read, finds a stale rating on read, keeps it, and clears it with a new assessment', async () => {
      db = await open()
      const world = await boundWorld(db, [{ id: ORG, slug: 'limits-realty', pack: 'ae.real_estate', officer: OFFICER.userId }], [OFFICER, AGENT], { atomically: true })
      await staleRatingPath(world.as(AGENT), world.as(OFFICER))
    }, 240_000)

    it('refuses a country list that is not a stamp', async () => {
      db = await open()
      const world = await boundWorld(db, [{ id: ORG, slug: 'limits-realty', pack: 'ae.real_estate', officer: OFFICER.userId }], [OFFICER, AGENT], { atomically: true })
      const { deal } = await createDeal(world.as(AGENT), { type: 'sale', emirate: 'Dubai', community: 'Demo Shape Court', unit: '1', tenure: 'freehold', priceAed: 900_000, permitOrTitleReference: 'DEMO-PERMIT-SHAPE' })
      const { party } = await addParty(world.as(AGENT), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Shape', residenceCountry: 'AE', nationalityCountry: 'AE' })
      await expect(storedRating(world.as(OFFICER), party.id, { sourceName: 'x', asOf: '2026-06-19' } as unknown as CountryListStamp)).rejects.toThrow()
    }, 240_000)
  })
}

suite('ratings and the country list (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  suite('ratings and the country list (Postgres server)', () => createServerTestDatabase(serverUrl))
}
