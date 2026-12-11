import { describe, expect, it } from 'vitest'
import { aeHighRiskCountryList } from '../sectors/data/ae-high-risk-countries'
import { getSectorPack } from '../sectors'
import { countryListReassessment, countryListStamp, isCountryRiskFactor, readCountryListStamp } from './countries'
import type { CountryList } from './types'

const list = (over: Partial<CountryList> = {}): CountryList => ({
  countries: ['ir', 'KP', 'MM', 'KP'],
  asOf: '2026-06-19',
  sourceName: 'MoET circular MoET/AML/002/2026',
  sourceUrl: 'https://example.invalid/circular',
  ...over,
})

describe('countryListStamp', () => {
  it('records the source, the date and the countries, upper case, sorted and without repeats', () => {
    expect(countryListStamp(list())).toEqual({ sourceName: 'MoET circular MoET/AML/002/2026', asOf: '2026-06-19', countries: ['IR', 'KP', 'MM'] })
  })

  it('makes no stamp without a usable list', () => {
    expect(countryListStamp(undefined)).toBeNull()
    expect(countryListStamp(list({ asOf: 'not a date' }))).toBeNull()
    expect(countryListStamp(list({ sourceUrl: ' ' }))).toBeNull()
  })

  it('stamps the UAE list the app reads', () => {
    expect(countryListStamp(aeHighRiskCountryList())).toEqual({ sourceName: 'MoET circular MoET/AML/002/2026', asOf: '2026-06-19', countries: ['IR', 'KP', 'MM'] })
  })
})

describe('countryListReassessment', () => {
  const current = countryListStamp(list())

  it('asks for nothing when no list is held now', () => {
    expect(countryListReassessment(undefined, null)).toBeNull()
    expect(countryListReassessment(current, null)).toBeNull()
  })

  it('asks for a new assessment when the rating records no list', () => {
    expect(countryListReassessment(undefined, current)).toBe('assessed_without_country_list')
    expect(countryListReassessment(null, current)).toBe('assessed_without_country_list')
    expect(countryListReassessment({ asOf: '2026-06-19' }, current)).toBe('assessed_without_country_list')
    expect(countryListReassessment({ sourceName: 'x', asOf: '2026-06-19', countries: [1] }, current)).toBe('assessed_without_country_list')
  })

  it('asks for nothing when the rating was assessed against the same list, whatever the order of its countries', () => {
    expect(countryListReassessment({ sourceName: 'MoET circular MoET/AML/002/2026', asOf: '2026-06-19', countries: ['MM', 'kp', 'IR'] }, current)).toBeNull()
  })

  it('asks for a new assessment when the date, the source or the countries changed', () => {
    expect(countryListReassessment(countryListStamp(list({ asOf: '2026-02-13' })), current)).toBe('country_list_changed')
    expect(countryListReassessment(countryListStamp(list({ sourceName: 'Another circular' })), current)).toBe('country_list_changed')
    expect(countryListReassessment(countryListStamp(list({ countries: ['IR', 'KP'] })), current)).toBe('country_list_changed')
  })

  it('reads a stamp back as a rating row stores it', () => {
    expect(readCountryListStamp(JSON.parse(JSON.stringify(current)))).toEqual(current)
    expect(readCountryListStamp('2026-06-19')).toBeNull()
  })
})

describe('isCountryRiskFactor', () => {
  it('names the factors that read the list, in every pack, and no other', () => {
    for (const id of ['ae.real_estate', 'ae.dpms', 'ae.csp', 'ae.auditors'] as const) {
      const pack = getSectorPack(id)
      const country = pack.riskFactors.filter((factor) => isCountryRiskFactor(pack, factor.id)).map((factor) => factor.condition.kind)
      expect(country.length, id).toBeGreaterThan(0)
      expect(new Set(country), id).toEqual(new Set(['party_country_on_high_risk_list', 'payment_country_on_high_risk_list']))
    }
    expect(isCountryRiskFactor(getSectorPack('ae.real_estate'), 'no.such.factor')).toBe(false)
  })
})
