/**
 * Country pass (11 December 2026): every risk assessment reads the high-risk
 * country list from one provider (`_countries.ts`, core
 * `aeHighRiskCountryList()`, MoET circular MoET/AML/002/2026: KP and IR,
 * CR-035; MM, CR-036). A party who lives in or is a national of a listed
 * country is rated with the pack's country factor, its evidence link and the
 * high floor (ER-094). The high-risk country reports stay off behind
 * `HIGH_RISK_COUNTRY_REPORTS_ON` (open question 12): no HRC draft, no report
 * marker on a payment and no report hold. The switch on is
 * `country-reports-on.test.ts`.
 */
import { aeHighRiskCountryList } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { HIGH_RISK_COUNTRY_REPORTS_ON } from '../high-risk-country-reports'
import { DEMO_ORGS } from '../personas'
import { highRiskCountriesFor, reportContextFor, riskCountries } from './_countries'
import {
  addOwner,
  addParty,
  assessDealerRisk,
  assessEngagementRisk,
  assessPartyRisk,
  dealerCustomerForOfficer,
  dealForDecision,
  engagementForOfficer,
  openEngagement,
  partyForOfficer,
  recordDealerSale,
  recordPayment,
} from './index'

const REALTY = DEMO_ORGS.realty.id
let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

/** A buyer resident in Iran on the seed's high-risk deal, rated by the officer with the deal's payments. */
async function iranBuyer(): Promise<{ dealId: string; partyId: string }> {
  const dealId = h.seed.deals.highRisk
  const { party } = await addParty(h.as('agent'), { dealId, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Farahani', residenceCountry: 'IR', nationalityCountry: 'AE' })
  return { dealId, partyId: party.id }
}

describe('the one provider', () => {
  it('gives every assessment the circular list, dated and sourced, and the reports none while the switch is off', () => {
    expect(HIGH_RISK_COUNTRY_REPORTS_ON).toBe(false)
    const list = highRiskCountriesFor({ jurisdiction: 'AE' })
    expect(list).toEqual(aeHighRiskCountryList())
    expect(list?.countries).toEqual(['KP', 'IR', 'MM'])
    expect(list?.asOf).toBe('2026-06-19')
    expect(list?.sourceName).toBe('MoET circular MoET/AML/002/2026')
    expect(riskCountries({ jurisdiction: 'AE' })).toEqual({ highRiskCountries: list })
    /* A pack outside the UAE gets no UAE list; the engine then says so with a gap. */
    expect(highRiskCountriesFor({ jurisdiction: 'SA' })).toBeUndefined()
    expect(riskCountries({ jurisdiction: 'SA' })).toEqual({})
    expect(reportContextFor({ jurisdiction: 'AE' })).toEqual({})
    expect(reportContextFor({ jurisdiction: 'AE' }, [{ id: 'p', residenceCountry: 'IR' }])).toEqual({ parties: [{ id: 'p', residenceCountry: 'IR' }] })
  })
})

describe('a party in a listed country (assessPartyRisk)', () => {
  it('is rated high with the country factor, its floor and a link to the party\'s answers', async () => {
    const { dealId, partyId } = await iranBuyer()
    const result = await assessPartyRisk(h.as('officer'), { partyId, dealId, onboardingChannel: 'face_to_face' })
    expect(result.rating).toBe('high')
    expect(result.gaps).toEqual([])
    expect(result.floors.map((floor) => floor.factorId)).toContain('re.high_risk_jurisdiction')
    expect(result.floors.find((floor) => floor.factorId === 're.high_risk_jurisdiction')?.source).toMatchObject({ requirementId: 'ER-094' })

    const stored = result.riskAssessment.factors.find((factor) => factor.factorId === 're.high_risk_jurisdiction')
    expect(stored?.evidenceRefs).toEqual([`party:${partyId}`])
    /* The newest event about the party evidences it, so the record is on file. */
    expect(stored?.evidenceEventId).toMatch(/\S/)

    const view = await partyForOfficer(h.as('officer'), { partyId })
    const factor = view.risk?.factors.find((item) => item.factorId === 're.high_risk_jurisdiction')
    expect(factor?.evidence).toEqual({ kind: 'answer', partyId })

    /* The deal page's party card shows it among the heaviest three, with the same link. */
    const card = (await dealForDecision(h.as('officer'), { dealId })).partyDetail.find((party) => party.partyId === partyId)
    const onCard = card?.riskReasons.find((reason) => reason.factorId === 're.high_risk_jurisdiction')
    expect(onCard?.evidence).toEqual({ kind: 'answer', partyId })
  })

  it('reads nationality as well as residence, and leaves a party outside the list as it was', async () => {
    const dealId = h.seed.deals.highRisk
    const { party: korea } = await addParty(h.as('agent'), { dealId, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Kim', residenceCountry: 'AE', nationalityCountry: 'KP' })
    const { party: local } = await addParty(h.as('agent'), { dealId, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Local', residenceCountry: 'AE', nationalityCountry: 'AE' })
    const listed = await assessPartyRisk(h.as('officer'), { partyId: korea.id, onboardingChannel: 'face_to_face' })
    expect(listed.riskAssessment.factors.map((factor) => factor.factorId)).toContain('re.high_risk_jurisdiction')
    const clear = await assessPartyRisk(h.as('officer'), { partyId: local.id, onboardingChannel: 'face_to_face' })
    expect(clear.riskAssessment.factors.map((factor) => factor.factorId)).not.toContain('re.high_risk_jurisdiction')
    /* The list was there, so no "list missing" gap. */
    expect(clear.gaps).toEqual([])
  })

  it('counts an owner beneath the party, as the factor reads', async () => {
    const dealId = h.seed.deals.highRisk
    const { party: company } = await addParty(h.as('agent'), { dealId, side: 'buyer', kind: 'company', displayName: 'Demo Myanmar Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
    await addOwner(h.as('officer'), { parentPartyId: company.id, kind: 'individual', displayName: 'Demo Owner Aung', ownershipPercent: 100, residenceCountry: 'MM' })
    const result = await assessPartyRisk(h.as('officer'), { partyId: company.id })
    expect(result.riskAssessment.factors.map((factor) => factor.factorId)).toContain('re.high_risk_jurisdiction')
    expect(result.rating).toBe('high')
  })
})

describe('the dealer and provider assessments read the same list', () => {
  it('rates a dealer customer who is a national of a listed country with the dealer pack\'s factor (assessDealerRisk)', async () => {
    const made = await recordDealerSale(h.as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Buyer Rahimi', residenceCountry: 'AE', nationalityCountry: 'IR' },
      goods: 'Gold bar, 100 grams',
      reference: null,
      amountAed: 30_000,
      method: 'bank_transfer',
    })
    const result = await assessDealerRisk(h.as('dealer-officer'), { partyId: made.customerId, context: 'customer', onboardingChannel: 'face_to_face' })
    expect(result.rating).toBe('high')
    const view = await dealerCustomerForOfficer(h.as('dealer-officer'), { customerId: made.customerId })
    const reason = view.risk?.reasons.find((item) => item.factorId === 'dpms.high_risk_jurisdiction')
    expect(reason?.evidence).toEqual({ kind: 'answer', partyId: made.customerId })
  })

  it('rates a provider\'s client resident in a listed country with the provider pack\'s factor (assessEngagementRisk)', async () => {
    const opened = await openEngagement(h.as('csp-staff'), {
      serviceId: 'nominee_shareholder',
      title: 'Demo engagement for a country test',
      reference: 'DEMO-ENG-9321',
      client: { kind: 'individual', displayName: 'Demo Client Thein', residenceCountry: 'MM', nationalityCountry: 'AE' },
    })
    const result = await assessEngagementRisk(h.as('csp-officer'), { engagementId: opened.engagementId })
    expect(result.rating).toBe('high')
    const view = await engagementForOfficer(h.as('csp-officer'), { engagementId: opened.engagementId })
    expect(view.risk.assessment?.reasons.map((reason) => reason.factorId)).toContain('csp.high_risk_jurisdiction')
  })
})

describe('the high-risk country reports, switch off (question 12)', () => {
  it('drafts no HRC, marks no payment and holds nothing for a deal with a buyer in a listed country', async () => {
    const { dealId, partyId } = await iranBuyer()
    const { payment } = await recordPayment(h.as('agent'), { dealId, payerPartyId: partyId, method: 'bank_transfer', amountAed: 100_000 })
    const reports = await h.as('officer').store.reports.list(h.as('officer').caller as never, REALTY, { dealId })
    expect(reports.filter((report) => report.type === 'HRC' || report.type === 'HRCA')).toEqual([])
    const view = await dealForDecision(h.as('officer'), { dealId })
    expect(view.paymentRows.find((item) => item.id === payment.id)?.reports).toEqual([])
    expect(view.blockerList.map((blocker) => blocker.kind)).not.toContain('high_risk_country_hold')
  })
})
