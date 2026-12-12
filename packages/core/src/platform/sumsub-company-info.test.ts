import { describe, expect, it } from 'vitest'
import { identityStartPrecheck, sumsubCompanyInfo } from './sumsub-mapping'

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

/* The one rule both identity gateways apply before anything is sent (identity-sumsub.ts and identity-simulator.ts). */
describe('identityStartPrecheck', () => {
  it('builds company data for a new company applicant', () => {
    expect(identityStartPrecheck({ partyKind: 'company', existingReference: null, displayName: 'Demo Holdings LLC', residenceCountry: 'AE' })).toEqual({ ok: true, companyInfo: { companyName: 'Demo Holdings LLC', country: 'ARE' } })
  })

  it('refuses a new company applicant for the reasons sumsubCompanyInfo gives', () => {
    expect(identityStartPrecheck({ partyKind: 'company', existingReference: null, displayName: 'Demo Holdings LLC', residenceCountry: null })).toEqual({ ok: false, refusal: 'no_country' })
    expect(identityStartPrecheck({ partyKind: 'company', existingReference: undefined, displayName: 'Demo Holdings LLC', residenceCountry: 'XK' })).toEqual({ ok: false, refusal: 'unknown_country' })
    expect(identityStartPrecheck({ partyKind: 'company', existingReference: null, displayName: ' ', residenceCountry: 'AE' })).toEqual({ ok: false, refusal: 'no_name' })
  })

  it('checks nothing for an individual, a trust, or a company that already has an applicant', () => {
    expect(identityStartPrecheck({ partyKind: 'individual', existingReference: null, displayName: 'Demo Person', residenceCountry: null })).toEqual({ ok: true, companyInfo: null })
    expect(identityStartPrecheck({ partyKind: 'legal_arrangement', existingReference: null, displayName: 'Demo Trust', residenceCountry: null })).toEqual({ ok: true, companyInfo: null })
    expect(identityStartPrecheck({ partyKind: 'company', existingReference: 'DEMO-APPLICANT-1', displayName: 'Demo Holdings LLC', residenceCountry: null })).toEqual({ ok: true, companyInfo: null })
  })
})
