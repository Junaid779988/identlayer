/**
 * Names the email check takes out whole (hardening pass, 10 December 2026).
 * A brokerage's, a developer's or a desk's name and a deal's community and
 * unit (a dealer's goods, an engagement's title) are repeated to a reader in
 * emails, unread by the word and address checks (core assertNoTippingOff's
 * `names`). So they are held to core nameRefusal where they are saved: no
 * address and no refused word but the ordinary "Holding", "Flag" and
 * "Match". A refused name writes nothing. A name saved before this check is
 * read in the email like any other word, so the email is stopped rather than
 * carrying it.
 */
import { TippingOffEmailError } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, TEST_BASE_URL, type Harness } from '../../test/harness'
import { NO_BRANDING } from '../email/branding'
import { agentUpdateEmail, dealLabel, dealNames } from '../email/templates'
import { DEMO_ORGS } from '../personas'
import { FIELD_REFUSALS, NAME_REFUSALS } from './_names'
import { apiCreateDealInput } from './apiDeals'
import { openEngagementInput } from './engagements'
import { createDeal, createOrganisationForPlatform, recordDealerSale, saveOrganisationDetails, signUpOrganisation, startDeal, UseCaseError } from './index'

const REALTY = DEMO_ORGS.realty.id
let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

async function refusal(promise: Promise<unknown>): Promise<UseCaseError> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError) return error
    throw error
  }
  throw new Error('expected a refusal')
}

const deal = { type: 'sale' as const, emirate: 'Dubai', tenure: 'freehold' as const, priceAed: 900_000 }
/* The reason each bad name is refused for; each field words it its own way (FIELD_REFUSALS, gaps pass). */
const BAD_NAMES = [
  ['Demo Report Court', 'word'],
  ['Demo On Hold Tower', 'word'],
  ['Demo STR Heights', 'word'],
  ['www.demo-court.test', 'address'],
  ['Demo https://demo.identlayer.test/l/x', 'address'],
  ['demo-court.ae', 'address'],
] as const

describe('a deal community and unit', () => {
  it('is refused with an address or a refused word, by createDeal and the wizard, and nothing is written', async () => {
    const before = (await h.host.store.deals.list(REALTY)).length
    for (const [name, reason] of BAD_NAMES) {
      const community = await refusal(createDeal(h.as('agent'), { ...deal, community: name, unit: '5' }))
      expect(community.code, name).toBe('invalid_input')
      expect(community.details, name).toEqual([`community: ${FIELD_REFUSALS.community[reason]}`])
      expect((await refusal(createDeal(h.as('agent'), { ...deal, community: 'Demo Marina', unit: name }))).details, name).toEqual([`unit: ${FIELD_REFUSALS.unit[reason]}`])
      expect((await refusal(startDeal(h.as('agent'), { ...deal, community: name, unit: '5', parties: [{ side: 'buyer', kind: 'individual', displayName: 'Demo Buyer' }] }))).code, name).toBe('invalid_input')
    }
    expect((await h.host.store.deals.list(REALTY)).length).toBe(before)
  })

  it('takes ordinary names, including Holding, Flag and Match', async () => {
    for (const community of ['Demo Holding Gardens', 'Demo Flag Tower', 'Match Point Demo Residences', 'Demo Hills 2']) {
      const { deal: made } = await createDeal(h.as('agent'), { ...deal, community, unit: 'Unit 12.5' })
      expect(made.community).toBe(community)
    }
  })

  it('is refused by the API and by the engagement and dealer sale forms', async () => {
    for (const [name, reason] of BAD_NAMES) {
      expect(apiCreateDealInput.safeParse({ ...deal, community: name, unit: '5' }).success, name).toBe(false)
      expect(openEngagementInput.safeParse({ serviceId: 'demo', title: name, client: { kind: 'company', displayName: 'Demo Client Ltd' } }).success, name).toBe(false)
      expect((await refusal(recordDealerSale(h.as('dealer-sales'), { newCustomer: { kind: 'individual', displayName: 'Demo Names Customer' }, goods: name, amountAed: 1_000, method: 'bank_transfer' }))).details, name).toEqual([`goods: ${FIELD_REFUSALS.goods[reason]}`])
    }
    expect(apiCreateDealInput.safeParse({ ...deal, community: 'Demo Holding Gardens', unit: '5' }).success).toBe(true)
    expect((await recordDealerSale(h.as('dealer-sales'), { newCustomer: { kind: 'individual', displayName: 'Demo Names Customer' }, goods: 'Gold bangles, 21 carat', amountAed: 1_000, method: 'bank_transfer' })).saleId).toBeTruthy()
  })
})

describe('an organisation name', () => {
  it('is refused at sign-up before any account or organisation is made', async () => {
    const before = { orgs: (await h.host.store.organisations.list()).length }
    for (const [name, reason] of BAD_NAMES) {
      const email = `names-${before.orgs}-${name.length}@demo-brokerage.test`
      const error = await refusal(signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo New Owner', email, organisationName: name }))
      expect(error.details, name).toEqual([`organisationName: ${NAME_REFUSALS[reason]}`])
      expect(await h.gateways.accounts.findByEmail(email), name).toBeNull()
    }
    expect((await h.host.store.organisations.list()).length).toBe(before.orgs)
    const made = await signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo New Owner', email: 'names-ok@demo-brokerage.test', organisationName: 'Demo Holding Realty' })
    expect((await h.host.store.organisations.get(made.orgId))?.name).toBe('Demo Holding Realty')
  })

  it('is refused in onboarding and by the platform', async () => {
    const owner = h.as('owner')
    const name = (await h.host.store.organisations.get(REALTY))?.name
    for (const [bad, reason] of BAD_NAMES) {
      expect((await refusal(saveOrganisationDetails(owner, { name: bad, tradeLicenceNumber: 'DEMO-TL-1', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' }))).details, bad).toEqual([`name: ${NAME_REFUSALS[reason]}`])
      expect((await refusal(createOrganisationForPlatform(h.as('platform-admin'), { type: 'developer', name: bad, ownerName: 'Demo Towers Owner', ownerEmail: 'demo.names@example.test' }))).code, bad).toBe('invalid_input')
    }
    expect((await h.host.store.organisations.get(REALTY))?.name).toBe(name)
    expect(await h.gateways.accounts.findByEmail('demo.names@example.test')).toBeNull()
  })
})

describe('a name saved before the check', () => {
  it('is read in the email like any other word, so the email is stopped rather than carrying it', () => {
    const line = (community: string) => {
      const row = { community, unit: '5', createdAt: '2026-12-09T06:00:00.000Z' }
      return { deal: dealLabel(row), names: dealNames(row), status: 'with_compliance' as const, linkExpired: false }
    }
    expect(() => agentUpdateEmail({ organisation: 'Demo Realty', branding: NO_BRANDING, baseUrl: TEST_BASE_URL, lines: [line('Demo Holding Gardens')] })).not.toThrow()
    for (const [name] of BAD_NAMES) {
      expect(() => agentUpdateEmail({ organisation: 'Demo Realty', branding: NO_BRANDING, baseUrl: TEST_BASE_URL, lines: [line(name)] }), name).toThrow(TippingOffEmailError)
      expect(() => agentUpdateEmail({ organisation: name, branding: NO_BRANDING, baseUrl: TEST_BASE_URL, lines: [line('Demo Marina')] }), name).toThrow(TippingOffEmailError)
    }
  })
})
