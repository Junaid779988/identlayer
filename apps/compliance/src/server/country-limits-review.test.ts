/**
 * Country limits pass, adversarial review (11 December 2026).
 *
 * 1. A stale rating surfaces in every officer queue, not only the real
 *    estate console: the dealer's "Customers to review" (even for a customer
 *    already decided) and the provider's engagement list.
 * 2. Reading a queue or a meter writes no rating row and re-rates nobody
 *    (ground rule 1, append-only). Since the ratings pass it writes one
 *    officer-only event that the rating went stale, once per rating.
 * 3. No tipping off: staff views carry no stale mark, no country list view,
 *    and staff cannot read the queues that do.
 * 4. Another organisation's stale rating never reaches this one's queue.
 */
import { aeHighRiskCountryList, countryListStamp, type CountryListStamp } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import consoleWords from '@/messages/en/console.json'
import { seededHarness } from '../test/harness'
import { DEMO_ORGS } from './personas'
import {
  addParty,
  assessDealerRisk,
  assessEngagementRisk,
  deskQueue,
  dealerCustomerForSales,
  dealerQueue,
  engagementForStaff,
  engagementsForOfficer,
  engagementsForStaff,
  openEngagement,
  partyForAgent,
  partyForOfficer,
  queueForOfficer,
  recordDealerSale,
  storeCaller,
  type Ctx,
} from './usecases'

const CURRENT = countryListStamp(aeHighRiskCountryList()) as CountryListStamp
const EARLIER: CountryListStamp = { ...CURRENT, asOf: '2026-02-13' }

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

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return (error as { code?: string }).code ?? String(error)
  }
}

describe('a stale rating reaches every officer queue', () => {
  it('lists a dealer customer whose rating went stale, even one already decided, and clears it with a new assessment', async () => {
    const h = await seededHarness()
    const officer = h.as('dealer-officer')
    const made = await recordDealerSale(h.as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Buyer Stale Gold', residenceCountry: 'AE', nationalityCountry: 'AE' },
      goods: 'Gold bar, 20 grams',
      reference: null,
      amountAed: 5_000,
      method: 'bank_transfer',
    })
    await assessDealerRisk(officer, { partyId: made.customerId, context: 'customer', onboardingChannel: 'face_to_face' })
    /* A customer the officer already decided (set up on the store: the proceed rules are not under test here). */
    await h.host.store.decisions.append(officer.caller as never, officer.orgId, { subjectType: 'party', subjectId: made.customerId, decision: 'proceed', reason: 'Demo reason: identity and funds clear.' })
    expect((await dealerQueue(officer)).customersWaiting.some((item) => item.customerId === made.customerId)).toBe(false)

    await storedRating(officer, made.customerId, EARLIER)
    const queue = await dealerQueue(officer)
    const item = queue.customersWaiting.find((row) => row.customerId === made.customerId)
    expect(item).toMatchObject({ rating: 'low', reassessment: 'country_list_changed' })
    expect(queue.counts.customersWaiting).toBe(queue.customersWaiting.length)

    await assessDealerRisk(officer, { partyId: made.customerId, context: 'customer', onboardingChannel: 'face_to_face' })
    expect((await dealerQueue(officer)).customersWaiting.some((row) => row.customerId === made.customerId)).toBe(false)
  })

  it('marks a provider engagement whose client rating went stale, and clears it with a new assessment', async () => {
    const h = await seededHarness()
    const officer = h.as('csp-officer')
    const opened = await openEngagement(h.as('csp-staff'), {
      serviceId: 'nominee_shareholder',
      title: 'Demo engagement for a stale rating',
      reference: 'DEMO-ENG-9340',
      client: { kind: 'individual', displayName: 'Demo Client Stale', residenceCountry: 'AE', nationalityCountry: 'AE' },
    })
    await assessEngagementRisk(officer, { engagementId: opened.engagementId })
    const fresh = await engagementsForOfficer(officer)
    expect(fresh.engagements.find((row) => row.engagementId === opened.engagementId)).toMatchObject({ reassessment: null })
    expect(fresh.engagements.every((row) => row.reassessment === null)).toBe(true)
    expect(fresh.counts.reassess).toBe(0)

    await storedRating(officer, opened.clientPartyId, undefined)
    const stale = await engagementsForOfficer(officer)
    expect(stale.engagements.find((row) => row.engagementId === opened.engagementId)).toMatchObject({ rating: 'low', reassessment: 'assessed_without_country_list' })
    expect(stale.counts.reassess).toBe(1)

    await assessEngagementRisk(officer, { engagementId: opened.engagementId })
    expect((await engagementsForOfficer(officer)).counts.reassess).toBe(0)
  })
})

describe('reading a stale rating changes nothing but the one event that it went stale', () => {
  it('writes no rating row, keeps the stored rating, and only the officer-only stale event once (ratings pass)', async () => {
    const h = await seededHarness()
    const officer = h.as('officer')
    const dealId = h.seed.deals.highRisk
    const { party } = await addParty(h.as('agent'), { dealId, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Read Only', residenceCountry: 'IR', nationalityCountry: 'AE' })
    const old = await storedRating(officer, party.id, undefined)
    const events = async () => (await officer.store.events.list(storeCaller(officer), officer.orgId)).length
    const rows = async () => (await officer.store.riskAssessments.list(officer.orgId, { subjectId: party.id })).length
    const before = { events: await events(), rows: await rows(), rating: (await officer.store.parties.get(officer.orgId, party.id))?.riskRating ?? null }
    for (let i = 0; i < 2; i += 1) {
      await queueForOfficer(officer)
      await partyForOfficer(officer, { partyId: party.id })
    }
    /* Ratings pass: the system's officer-only `risk.reassessment_needed`, once for this rating however often it is read (src/server/ratings-stale.test.ts). */
    expect({ events: await events(), rows: await rows(), rating: (await officer.store.parties.get(officer.orgId, party.id))?.riskRating ?? null }).toEqual({ ...before, events: before.events + 1 })
    const added = (await officer.store.events.list(storeCaller(officer), officer.orgId, { subjectId: party.id })).filter((event) => event.kind === 'risk.reassessment_needed')
    expect(added).toHaveLength(1)
    expect(added[0]).toMatchObject({ officerOnly: true, actor: 'system:country-list' })
    const kept = (await officer.store.riskAssessments.list(officer.orgId, { subjectId: party.id })).find((row) => row.id === old.id)
    expect(kept).toMatchObject({ rating: 'low', score: 20 })
    expect(kept?.countryList ?? null).toBeNull()
  })
})

describe('no tipping off and no other organisation', () => {
  it('keeps the stale mark and the list view out of every staff view, and staff cannot read the queues', async () => {
    const h = await seededHarness()
    const dealId = h.seed.deals.highRisk
    const { party } = await addParty(h.as('agent'), { dealId, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Hidden Mark', residenceCountry: 'IR', nationalityCountry: 'AE' })
    await storedRating(h.as('officer'), party.id, undefined)
    expect((await queueForOfficer(h.as('officer'))).some((item) => item.kind === 'reassessment_needed' && item.partyId === party.id)).toBe(true)
    const leaks = /reassess|country_list|countryList|MoET\/AML|grey list|assessed_without/i
    expect(JSON.stringify(await partyForAgent(h.as('agent'), { partyId: party.id }))).not.toMatch(leaks)
    for (const persona of ['agent', 'viewer'] as const) expect(await code(queueForOfficer(h.as(persona)))).toBe('not_permitted')

    const sale = await recordDealerSale(h.as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Buyer Hidden Gold', residenceCountry: 'AE', nationalityCountry: 'IR' },
      goods: 'Gold bar, 10 grams',
      reference: null,
      amountAed: 3_000,
      method: 'bank_transfer',
    })
    await storedRating(h.as('dealer-officer'), sale.customerId, EARLIER)
    expect(JSON.stringify(await dealerCustomerForSales(h.as('dealer-sales'), { customerId: sale.customerId }))).not.toMatch(leaks)
    expect(await code(dealerQueue(h.as('dealer-sales')))).toBe('not_permitted')

    const opened = await openEngagement(h.as('csp-staff'), {
      serviceId: 'nominee_shareholder',
      title: 'Demo engagement for a hidden mark',
      reference: 'DEMO-ENG-9341',
      client: { kind: 'individual', displayName: 'Demo Client Hidden', residenceCountry: 'MM', nationalityCountry: 'AE' },
    })
    await storedRating(h.as('csp-officer'), opened.clientPartyId, undefined)
    expect(JSON.stringify(await engagementsForStaff(h.as('csp-staff')))).not.toMatch(leaks)
    expect(JSON.stringify(await engagementForStaff(h.as('csp-staff'), { engagementId: opened.engagementId }))).not.toMatch(leaks)
    expect(await code(engagementsForOfficer(h.as('csp-staff')))).toBe('not_permitted')
  })

  it('never lists another organisation stale rating', async () => {
    const h = await seededHarness()
    const { party } = await addParty(h.as('agent'), { dealId: h.seed.deals.highRisk, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Realty Only', residenceCountry: 'AE', nationalityCountry: 'AE' })
    await storedRating(h.as('officer'), party.id, undefined)
    /* The desk is named officer for Demo Estates, not for Demo Realty. */
    const estates = await queueForOfficer(h.as('managed-officer', DEMO_ORGS.estates.id))
    expect(estates.some((item) => item.partyId === party.id || item.partyName === 'Demo Buyer Realty Only')).toBe(false)
    const desk = await deskQueue(h.as('managed-officer'))
    expect(desk.items.some((entry) => entry.item.partyId === party.id)).toBe(false)
    expect(['not_permitted', 'not_found']).toContain(await code(queueForOfficer(h.as('managed-officer', DEMO_ORGS.realty.id))))
  })
})

describe('the limits note', () => {
  it('names open question 12 once: in the source line, not again in the sentence', () => {
    expect(consoleWords.countryList.limit.reports).not.toMatch(/open question|\{question\}/)
  })
})
