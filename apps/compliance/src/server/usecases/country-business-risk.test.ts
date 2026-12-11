/**
 * Review of the country pass (11 December 2026): the business-wide risk
 * assessment's country suggestion reads the same list as every customer
 * assessment, from the one provider (`_countries.ts`). It read core
 * `AE_HIGH_RISK_COUNTRIES` directly, so a change to the provider (a newer
 * circular, another jurisdiction) would have left the two disagreeing.
 * The provider is mocked here to a list that differs from core's data, so a
 * caller that bypasses it fails.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { addParty, assessPartyRisk, businessRiskForOfficer } from './index'

vi.mock('./_countries', async (original) => {
  const actual = await original<typeof import('./_countries')>()
  /* Not the circular's list: Iran only, as of another date, so any caller reading core's data directly shows. */
  const list = { countries: ['IR'], asOf: '2026-11-30', sourceName: 'Demo list for the review test', sourceUrl: 'https://example.invalid/demo-list' }
  return {
    ...actual,
    highRiskCountriesFor: (pack: { jurisdiction: string }) => (pack.jurisdiction === 'AE' ? list : undefined),
    riskCountries: (pack: { jurisdiction: string }) => (pack.jurisdiction === 'AE' ? { highRiskCountries: list } : {}),
  }
})

let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

describe('the business-wide assessment and the customer assessment read one list', () => {
  it('counts the same countries, as of the same date, as the customer assessment rates', async () => {
    const dealId = h.seed.deals.highRisk
    const { party: korea } = await addParty(h.as('agent'), { dealId, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Kim', residenceCountry: 'KP', nationalityCountry: 'KP' })
    const { party: iran } = await addParty(h.as('agent'), { dealId, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Farahani', residenceCountry: 'IR', nationalityCountry: 'AE' })

    /* The customer assessment, through the provider: Iran is listed, Korea is not. */
    const rated = async (partyId: string) => (await assessPartyRisk(h.as('officer'), { partyId })).riskAssessment.factors.some((factor) => factor.factorId === 're.high_risk_jurisdiction')
    expect(await rated(iran.id)).toBe(true)
    expect(await rated(korea.id)).toBe(false)

    const view = await businessRiskForOfficer(h.as('officer'))
    const countries = view.suggestions.find((item) => item.kind === 'high_risk_countries')
    expect(countries).toMatchObject({ countries: ['IR'], asOf: '2026-11-30' })
  })
})
