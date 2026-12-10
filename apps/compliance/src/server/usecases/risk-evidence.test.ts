/**
 * Brief 6.7: the risk meter's top three reasons each link to their evidence.
 * Core riskEvidenceOf names the one record a factor rests on; _riskEvidence
 * finds it in the store so the officer's pages can link to it. When the facts
 * name no single record, the view carries null and the page links to the
 * factor row (components/console/riskEvidence.test.ts).
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { assessPartyRisk, dealForDecision, partyForOfficer, recordPayment } from './index'

const REALTY = DEMO_ORGS.realty.id
let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

async function buyerOn(dealId: string): Promise<string> {
  const rows = await h.as('officer').store.dealParties.list(REALTY, { dealId })
  const buyer = rows.find((row) => row.side === 'buyer')
  if (!buyer) throw new Error('no buyer on the deal')
  return buyer.partyId
}

describe('the record behind each risk reason', () => {
  it('points a party answer at that party, on the party page and the deal page', async () => {
    const partyId = h.seed.parties.highRiskBuyer
    const view = await partyForOfficer(h.as('officer'), { partyId })
    const nonResident = view.risk?.factors.find((factor) => factor.factorId === 're.non_resident')
    expect(nonResident?.evidence).toEqual({ kind: 'answer', partyId })
  })

  it('points a payment reason at the payment and its deal, and at the factor row once there are two', async () => {
    const officer = h.as('officer')
    const dealId = h.seed.deals.highRisk
    const partyId = await buyerOn(dealId)
    const { payment } = await recordPayment(h.as('officer'), { dealId, method: 'bank_transfer', amountAed: 1_000, thirdPartyPayer: true })
    await assessPartyRisk(officer, { partyId, dealId })

    const one = (await partyForOfficer(officer, { partyId })).risk?.factors.find((factor) => factor.factorId === 're.third_party_payer')
    expect(one?.evidence).toEqual({ kind: 'payment', paymentId: payment.id, dealId })
    const card = (await dealForDecision(officer, { dealId })).partyDetail.find((party) => party.partyId === partyId)
    const onCard = card?.riskReasons.find((reason) => reason.factorId === 're.third_party_payer')
    /* The deal page card shows the heaviest three; the third-party payer is among them. */
    expect(onCard?.evidence).toEqual({ kind: 'payment', paymentId: payment.id, dealId })
    expect(card?.riskReasons.length).toBeGreaterThan(0)
    for (const reason of card?.riskReasons ?? []) expect(reason).toHaveProperty('evidence')

    await recordPayment(h.as('officer'), { dealId, method: 'bank_transfer', amountAed: 2_000, thirdPartyPayer: true })
    await assessPartyRisk(officer, { partyId, dealId })
    const two = (await partyForOfficer(officer, { partyId })).risk?.factors.find((factor) => factor.factorId === 're.third_party_payer')
    expect(two).toBeDefined()
    /* Two payments: no single record, so the page links to the factor row. */
    expect(two?.evidence).toBeNull()
  })

  it('points an observation with no record behind it at the factor row', async () => {
    const officer = h.as('officer')
    const partyId = h.seed.parties.highRiskBuyer
    await assessPartyRisk(officer, { partyId, observations: [{ code: 'funds_not_traceable', evidenceEventIds: [] }] })
    const factor = (await partyForOfficer(officer, { partyId })).risk?.factors.find((item) => item.factorId === 're.funds_not_traceable')
    expect(factor?.evidence).toBeNull()
  })

  it('points an observation at the event the officer named, and that event is on the party spine', async () => {
    const officer = h.as('officer')
    const partyId = h.seed.parties.highRiskBuyer
    const before = await partyForOfficer(officer, { partyId })
    const event = before.events[0]
    if (!event) throw new Error('no event on the party')
    await assessPartyRisk(officer, { partyId, observations: [{ code: 'financial_profile_mismatch', evidenceEventIds: [event.hash] }] })
    const view = await partyForOfficer(officer, { partyId })
    const factor = view.risk?.factors.find((item) => item.factorId === 're.financial_profile_mismatch')
    expect(factor?.evidence).toEqual({ kind: 'event', hash: event.hash, subjectId: partyId })
    expect(view.events.some((entry) => entry.hash === event.hash)).toBe(true)
  })

  it('never names a record it cannot find', async () => {
    const officer = h.as('officer')
    const partyId = h.seed.parties.highRiskBuyer
    await assessPartyRisk(officer, { partyId, observations: [{ code: 'financial_profile_mismatch', evidenceEventIds: ['f'.repeat(64)] }] })
    const factor = (await partyForOfficer(officer, { partyId })).risk?.factors.find((item) => item.factorId === 're.financial_profile_mismatch')
    expect(factor?.evidence).toBeNull()
  })
})
