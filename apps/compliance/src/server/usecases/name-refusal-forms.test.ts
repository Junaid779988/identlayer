/**
 * The four forms that showed only their general message for a refused name
 * (hardening review) now show the reason (words pass, 10 December 2026):
 * onboarding's organisation step, the dealer's sale form, the engagement form
 * and the platform's new organisation form. Each reads the use-case's
 * `invalid_input` details with config/name-refusals `refusedNameFields`, so
 * the field each use-case names must be the field each form shows. The
 * refusal itself names no refused word (an API client, a sales person or a
 * provider's staff member reads it), and the staff forms' own words do not
 * either. Browser runs: e2e/name-refusals.spec.ts.
 */
import { tippingOffWords } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import admin from '../../messages/en/admin.json'
import onboarding from '../../messages/en/onboarding.json'
import workspace from '../../messages/en/workspace.json'
import { NAME_REFUSALS, refusedNameFields } from '../../config/name-refusals'
import { createOrganisationForPlatform, openEngagement, recordDealerSale, saveOrganisationDetails, UseCaseError } from './index'

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

async function details(promise: Promise<unknown>): Promise<string[]> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'invalid_input') return [...error.details]
    throw error
  }
  throw new Error('expected a refusal')
}

const REFUSED = ['Demo Report Court', 'Demo r e p o r t Court', 'Demo H​OLD Tower', 'Demo ЅTR Heights', 'demo-court.ae']

describe('a refused name, as each of the four forms reads it', () => {
  it('names the field the form shows', async () => {
    for (const name of REFUSED) {
      const onboardingStep = await details(saveOrganisationDetails(h.as('owner'), { name, tradeLicenceNumber: 'DEMO-TL-1', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' }))
      expect(refusedNameFields(onboardingStep), name).toEqual(['name'])
      const platform = await details(createOrganisationForPlatform(h.as('platform-admin'), { type: 'developer', name, ownerName: 'Demo Towers Owner', ownerEmail: 'demo.words@example.test' }))
      expect(refusedNameFields(platform), name).toEqual(['name'])
      const sale = await details(recordDealerSale(h.as('dealer-sales'), { newCustomer: { kind: 'individual', displayName: 'Demo Words Customer' }, goods: name, amountAed: 1_000, method: 'bank_transfer' }))
      expect(refusedNameFields(sale), name).toEqual(['goods'])
      const engagement = await details(openEngagement(h.as('csp-staff'), { serviceId: 'nominee_shareholder', title: name, client: { kind: 'company', displayName: 'Demo Words Holdings Ltd', residenceCountry: 'AE', nationalityCountry: 'AE' } }))
      expect(refusedNameFields(engagement), name).toEqual(['title'])
      for (const detail of [...onboardingStep, ...platform, ...sale, ...engagement]) expect(tippingOffWords(detail), detail).toEqual([])
    }
  })

  it('tells a refused name from any other field problem', () => {
    expect(refusedNameFields([`goods: ${NAME_REFUSALS.word}`, 'amountAed: Too small'])).toEqual(['goods'])
    expect(refusedNameFields(['name: String must contain at least 2 character(s)', 'title'])).toEqual([])
    expect(refusedNameFields([`name: ${NAME_REFUSALS.address}`, `name: ${NAME_REFUSALS.word}`])).toEqual(['name'])
  })

  it('has words for each form: the staff forms name no refused word; the owner and platform forms name the rule', () => {
    expect(tippingOffWords(NAME_REFUSALS.word)).toEqual([])
    expect(tippingOffWords(NAME_REFUSALS.address)).toEqual([])
    expect(tippingOffWords(workspace.formError.name_refused)).toEqual([])
    expect(workspace.formError.name_refused).toMatch(/web or email address/)
    for (const text of [onboarding.common.errors.name_refused, admin.common.errors.name_refused]) {
      expect(text).toMatch(/organisation name/)
      expect(text).toMatch(/report, hold or freeze/)
    }
    for (const text of [workspace.formError.name_refused, workspace.formError.goods_refused, onboarding.common.errors.name_refused, admin.common.errors.name_refused]) expect(text.includes(String.fromCharCode(0x2014))).toBe(false)
  })

  it('gives each kind of field its own words: a goods description is not called a name (round 14)', () => {
    const { goods_refused: goods, name_refused: name } = workspace.formError
    expect(tippingOffWords(goods)).toEqual([])
    expect(goods).toMatch(/^This description cannot be saved\./)
    expect(goods).toMatch(/web or email address/)
    expect(goods).not.toMatch(/\bname\b/i)
    expect(goods).not.toBe(name)
    /* Each field type's words differ: names (staff), places on a deal (agents), descriptions of goods (sales staff), organisation names (owners). */
    const all = [name, goods, workspace.dealNew.nameRefused, onboarding.common.errors.name_refused]
    expect(new Set(all).size).toBe(all.length)
  })
})
