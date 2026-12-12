import { describe, expect, it } from 'vitest'
import { summaryProblems } from './events'
import { assignedCountryCode, countryOptions, countryShortName, ISO_3166_1 } from './iso3166'
import { partyCountryChanges, partyCountryFields, PartyCountryInputError, partyCountrySummary } from './party-country'
import { partyRatingReassessment } from '../engine/countries'

const none = { residenceCountry: null, nationalityCountry: null }

describe('country picker options', () => {
  it('offers every row of the ISO table once, by English short name', () => {
    const options = countryOptions()
    expect(options).toHaveLength(ISO_3166_1.length)
    expect(new Set(options.map((option) => option.value)).size).toBe(ISO_3166_1.length)
    const labels = options.map((option) => option.label)
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })))
    expect(options[0]).toEqual({ value: 'AF', label: 'Afghanistan' })
    expect(options.find((option) => option.value === 'IR')?.label).toBe('Iran, Islamic Republic of')
  })

  it('gives the short name and the stored code of an assigned code only', () => {
    expect(countryShortName('ae')).toBe('United Arab Emirates')
    expect(countryShortName('XK')).toBeNull()
    expect(assignedCountryCode(' gb ')).toBe('GB')
    expect(assignedCountryCode('UK')).toBeNull()
    expect(assignedCountryCode(null)).toBeNull()
  })
})

describe('partyCountryChanges', () => {
  it('gives a person both countries and a company or trust residence only', () => {
    expect(partyCountryFields('individual')).toEqual(['residenceCountry', 'nationalityCountry'])
    expect(partyCountryFields('company')).toEqual(['residenceCountry'])
    expect(partyCountryFields('legal_arrangement')).toEqual(['residenceCountry'])
  })

  it('names each field that changes, with its earlier value, and leaves out the rest', () => {
    expect(partyCountryChanges('individual', { residenceCountry: 'GB', nationalityCountry: null }, { residenceCountry: 'ir', nationalityCountry: 'IR' })).toEqual([
      { field: 'residenceCountry', from: 'GB', to: 'IR' },
      { field: 'nationalityCountry', from: null, to: 'IR' },
    ])
    expect(partyCountryChanges('individual', { residenceCountry: 'GB', nationalityCountry: 'GB' }, { residenceCountry: 'GB' })).toEqual([])
    expect(partyCountryChanges('company', { residenceCountry: 'AE', nationalityCountry: null }, { residenceCountry: null })).toEqual([{ field: 'residenceCountry', from: 'AE', to: null }])
  })

  it('refuses a code the standard does not assign, and a nationality for a company or trust', () => {
    expect(() => partyCountryChanges('individual', none, { residenceCountry: 'XK' })).toThrow(PartyCountryInputError)
    expect(() => partyCountryChanges('company', none, { nationalityCountry: 'AE' })).toThrow(/not recorded for this kind/)
    expect(() => partyCountryChanges('legal_arrangement', none, { nationalityCountry: 'AE' })).toThrow(PartyCountryInputError)
    /* Clearing a nationality a company was given before (the API takes one) is allowed. */
    expect(partyCountryChanges('company', { residenceCountry: null, nationalityCountry: 'AE' }, { nationalityCountry: null })).toEqual([{ field: 'nationalityCountry', from: 'AE', to: null }])
  })
})

describe('partyCountrySummary', () => {
  it('keeps the earlier value in one safe line', () => {
    const summary = partyCountrySummary([
      { field: 'residenceCountry', from: 'GB', to: 'IR' },
      { field: 'nationalityCountry', from: null, to: 'KP' },
    ])
    expect(summary).toBe('Country of residence changed from GB to IR; Nationality recorded as KP')
    expect(summaryProblems(summary)).toEqual([])
    expect(partyCountrySummary([{ field: 'residenceCountry', from: 'GB', to: null }])).toBe('Country of residence removed, was GB')
  })

  it('refuses to summarise no change', () => {
    expect(() => partyCountrySummary([])).toThrow()
  })
})

describe('partyRatingReassessment', () => {
  it('marks a rating a country change caught, and gives the list reason first', () => {
    expect(partyRatingReassessment(null, true)).toBe('party_country_changed')
    expect(partyRatingReassessment(null, false)).toBeNull()
    expect(partyRatingReassessment('country_list_changed', true)).toBe('country_list_changed')
    expect(partyRatingReassessment('assessed_without_country_list', false)).toBe('assessed_without_country_list')
  })
})
