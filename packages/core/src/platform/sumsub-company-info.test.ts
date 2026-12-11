import { describe, expect, it } from 'vitest'
import { sumsubCompanyInfo } from './sumsub-mapping'

/* https://docs.sumsub.com/reference/create-applicant: `companyName` and `country` (ISO 3166-1 alpha-3) are required in `fixedInfo.companyInfo`. */
describe('sumsubCompanyInfo', () => {
  it('builds the two required fields, with the country as alpha-3', () => {
    expect(sumsubCompanyInfo({ companyName: 'Demo Holdings LLC', countryAlpha2: 'AE' })).toEqual({ ok: true, companyInfo: { companyName: 'Demo Holdings LLC', country: 'ARE' } })
    expect(sumsubCompanyInfo({ companyName: ' Demo Trading Ltd ', countryAlpha2: 'gb' })).toEqual({ ok: true, companyInfo: { companyName: 'Demo Trading Ltd', country: 'GBR' } })
  })

  it('refuses a company with no name', () => {
    expect(sumsubCompanyInfo({ companyName: '  ', countryAlpha2: 'AE' })).toEqual({ ok: false, refusal: 'no_name' })
    expect(sumsubCompanyInfo({ companyName: null, countryAlpha2: 'AE' })).toEqual({ ok: false, refusal: 'no_name' })
  })

  it('refuses a company with no country on record', () => {
    expect(sumsubCompanyInfo({ companyName: 'Demo Holdings LLC', countryAlpha2: null })).toEqual({ ok: false, refusal: 'no_country' })
    expect(sumsubCompanyInfo({ companyName: 'Demo Holdings LLC', countryAlpha2: '' })).toEqual({ ok: false, refusal: 'no_country' })
  })

  it('refuses a code that is not an assigned ISO 3166-1 code, never guessing one', () => {
    expect(sumsubCompanyInfo({ companyName: 'Demo Holdings LLC', countryAlpha2: 'XK' })).toEqual({ ok: false, refusal: 'unknown_country' })
    expect(sumsubCompanyInfo({ companyName: 'Demo Holdings LLC', countryAlpha2: 'UK' })).toEqual({ ok: false, refusal: 'unknown_country' })
  })

  it('checks the name before the country', () => {
    expect(sumsubCompanyInfo({ companyName: '', countryAlpha2: 'XK' })).toEqual({ ok: false, refusal: 'no_name' })
  })
})
