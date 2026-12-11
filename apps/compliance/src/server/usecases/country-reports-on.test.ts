/**
 * Country pass (11 December 2026): one test per call site that every risk
 * assessment and every call to the report engine reads the list from the one
 * provider (`_countries.ts`), and what the high-risk country reports do once
 * `HIGH_RISK_COUNTRY_REPORTS_ON` is turned on. Here the switch is mocked on,
 * as it will be once open question 12 is answered; in the build it is off
 * (`country-risk.test.ts`). Core's engine is wrapped, not replaced: every
 * call runs the real engine and is recorded so its input can be read.
 */
import { aeHighRiskCountryList, assessRisk, requiredReports, type CandidateMatch } from '@identlayer/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  addParty,
  assessDealerRisk,
  assessEngagementRisk,
  assessPartyRisk,
  dealForDecision,
  flagSuspicion,
  openEngagement,
  recordDealerSale,
  recordMatchDecision,
  recordPayment,
} from './index'

vi.mock('../high-risk-country-reports', () => ({ HIGH_RISK_COUNTRY_REPORTS_ON: true }))
vi.mock('@identlayer/core', async (original) => {
  const actual = await original<typeof import('@identlayer/core')>()
  return { ...actual, assessRisk: vi.fn(actual.assessRisk), requiredReports: vi.fn(actual.requiredReports) }
})

const REALTY = DEMO_ORGS.realty.id
const DEALER = DEMO_ORGS.dealer.id
const LIST = aeHighRiskCountryList()
let h: Harness

beforeEach(async () => {
  h = await seededHarness()
  vi.mocked(assessRisk).mockClear()
  vi.mocked(requiredReports).mockClear()
})

const lastRiskSubject = () => vi.mocked(assessRisk).mock.calls.at(-1)?.[0]
const lastReportContext = () => vi.mocked(requiredReports).mock.calls.at(-1)?.[3]

async function iranBuyer(): Promise<{ dealId: string; partyId: string }> {
  const dealId = h.seed.deals.highRisk
  const { party } = await addParty(h.as('agent'), { dealId, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Farahani', residenceCountry: 'IR', nationalityCountry: 'AE' })
  return { dealId, partyId: party.id }
}

const hrcOn = async (persona: 'officer' | 'dealer-officer', orgId: string, dealId: string) =>
  (await h.as(persona).store.reports.list(h.as(persona).caller as never, orgId, { dealId })).filter((report) => report.type === 'HRC')

describe('each risk assessment reads the list', () => {
  it('assessPartyRisk (a party, and a party with the deal\'s payments)', async () => {
    const { dealId, partyId } = await iranBuyer()
    await assessPartyRisk(h.as('officer'), { partyId })
    expect(lastRiskSubject()?.highRiskCountries).toEqual(LIST)
    await assessPartyRisk(h.as('officer'), { partyId, dealId })
    expect(lastRiskSubject()?.highRiskCountries).toEqual(LIST)
  })

  it('assessDealerRisk', async () => {
    const made = await recordDealerSale(h.as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Buyer Rahimi', residenceCountry: 'IR', nationalityCountry: 'IR' },
      goods: 'Gold bar, 100 grams',
      reference: null,
      amountAed: 30_000,
      method: 'bank_transfer',
    })
    await assessDealerRisk(h.as('dealer-officer'), { partyId: made.customerId, context: 'customer' })
    expect(lastRiskSubject()?.highRiskCountries).toEqual(LIST)
  })

  it('assessEngagementRisk', async () => {
    const opened = await openEngagement(h.as('csp-staff'), {
      serviceId: 'nominee_shareholder',
      title: 'Demo engagement for a country test',
      reference: 'DEMO-ENG-9322',
      client: { kind: 'individual', displayName: 'Demo Client Thein', residenceCountry: 'MM', nationalityCountry: 'AE' },
    })
    await assessEngagementRisk(h.as('csp-officer'), { engagementId: opened.engagementId })
    expect(lastRiskSubject()?.highRiskCountries).toEqual(LIST)
  })
})

describe('each report call reads the same list once the switch is on', () => {
  it('recordPayment: the deal\'s parties and the list; an HRC draft for a buyer resident in a listed country', async () => {
    const { dealId, partyId } = await iranBuyer()
    await recordPayment(h.as('agent'), { dealId, payerPartyId: partyId, method: 'bank_transfer', amountAed: 100_000 })
    const context = lastReportContext()
    expect(context?.highRiskCountries).toEqual(LIST)
    expect(context?.parties?.find((party) => party.id === partyId)).toMatchObject({ residenceCountry: 'IR' })
    expect(await hrcOn('officer', REALTY, dealId)).toHaveLength(1)
  })

  it('dealForDecision: the same list, and the hold until the HRC is made (proceed.high_risk_country_hold)', async () => {
    const { dealId, partyId } = await iranBuyer()
    await recordPayment(h.as('agent'), { dealId, payerPartyId: partyId, method: 'bank_transfer', amountAed: 100_000 })
    vi.mocked(requiredReports).mockClear()
    const view = await dealForDecision(h.as('officer'), { dealId })
    expect(lastReportContext()?.highRiskCountries).toEqual(LIST)
    const hold = view.blockerList.find((blocker) => blocker.kind === 'high_risk_country_hold')
    expect(hold?.ruleId).toBe('proceed.high_risk_country_hold')
    expect(hold?.source).toMatchObject({ requirementId: 'DG-317' })
    /* The party is the only link, so no payment carries the marker (question 28: the officer confirms). */
    for (const row of view.paymentRows) expect(row.reports).not.toContain('HRC')
  })

  it('syncSaleReports (a dealer sale): the customers with their kind, and the list', async () => {
    const made = await recordDealerSale(h.as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Buyer Rahimi', residenceCountry: 'AE', nationalityCountry: 'KP' },
      goods: 'Gold bar, 100 grams',
      reference: null,
      amountAed: 30_000,
      method: 'bank_transfer',
    })
    const context = lastReportContext()
    expect(context?.highRiskCountries).toEqual(LIST)
    expect(context?.parties?.[0]).toMatchObject({ id: made.customerId, kind: 'individual', nationalityCountry: 'KP' })
    expect(await hrcOn('dealer-officer', DEALER, made.saleId)).toHaveLength(1)
  })

  it('recordMatchDecision', async () => {
    const { dealId, partyId } = await iranBuyer()
    const entry = '7'.repeat(64)
    const match: CandidateMatch = { partyId, listId: 'demo-list', listVersionHash: '1'.repeat(64), listEntryRef: 'DEMO-UN-COUNTRY-1', listEntryHash: entry, score: 0.9, nameScore: 0.9, band: 'possible', matchedPartyName: 'Demo', matchedEntryName: 'Demo Country Entry', reasons: [] }
    await h.host.store.screenings.insert(REALTY, { partyId, listId: 'demo-list', listVersionHash: '1'.repeat(64), result: 'possible_match', matches: [match] })
    vi.mocked(requiredReports).mockClear()
    await recordMatchDecision(h.as('officer'), { partyId, dealId, listEntryReference: match.listEntryRef, listEntryHash: entry, decision: 'confirmed', reason: 'Demo: the same person.' })
    const context = lastReportContext()
    expect(context?.highRiskCountries).toEqual(LIST)
    expect(context?.parties?.some((party) => party.id === partyId)).toBe(true)
  })

  it('flagSuspicion', async () => {
    const { dealId } = await iranBuyer()
    vi.mocked(requiredReports).mockClear()
    await flagSuspicion(h.as('officer'), { reportType: 'STR', dealId, reason: 'Demo reason for a test.' })
    expect(lastReportContext()?.highRiskCountries).toEqual(LIST)
  })
})
