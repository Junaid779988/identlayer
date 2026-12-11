/**
 * Adversarial review of the trusts on every surface pass (11 December 2026).
 * Each test here failed before its fix.
 */
import { describe, expect, it } from 'vitest'
import { seededHarness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { addEngagementOwner, addOwner, openEngagement, UseCaseError } from './index'

const REALTY = DEMO_ORGS.realty.id

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return (error as Error).name
  }
  return 'no error'
}

describe('a trust role carries no share', () => {
  it('is refused with a share on the provider engagement page, whose hint says no share is recorded', async () => {
    const h = await seededHarness()
    const opened = await openEngagement(h.as('csp-staff'), {
      serviceId: 'trustee',
      title: 'Demo trust engagement',
      reference: 'DEMO-ENG-9102',
      client: { kind: 'legal_arrangement', displayName: 'Demo Usk Family Trust', residenceCountry: 'AE', nationalityCountry: 'AE' },
    })
    const before = await h.host.store.partyLinks.list(DEMO_ORGS.csp.id, { parentPartyId: opened.clientPartyId })
    expect(
      await code(addEngagementOwner(h.as('csp-staff'), { engagementId: opened.engagementId, parentPartyId: opened.clientPartyId, kind: 'individual', displayName: 'Demo Trustee Shared', role: 'trustee', ownershipPercent: 40 })),
    ).toBe('invalid_input')
    expect(await h.host.store.partyLinks.list(DEMO_ORGS.csp.id, { parentPartyId: opened.clientPartyId })).toHaveLength(before.length)
  })

  it('is refused with a share or a basis of control through addOwner itself', async () => {
    const h = await seededHarness()
    const trust = await h.host.store.parties.insert(REALTY, { kind: 'legal_arrangement', displayName: 'Demo Wear Family Trust', residenceCountry: 'GB', nationalityCountry: 'GB', sumsubApplicantId: null, riskRating: null, status: 'invited' })
    const officer = h.as('officer')
    expect(await code(addOwner(officer, { parentPartyId: trust.id, kind: 'individual', displayName: 'Demo Beneficiary Shared', role: 'beneficiary', ownershipPercent: 30 }))).toBe('invalid_input')
    expect(await code(addOwner(officer, { parentPartyId: trust.id, kind: 'individual', displayName: 'Demo Beneficiary Shared', role: 'beneficiary', controlBasis: 'shares' }))).toBe('invalid_input')
    expect(await h.host.store.partyLinks.list(REALTY, { parentPartyId: trust.id })).toHaveLength(0)
    await addOwner(officer, { parentPartyId: trust.id, kind: 'individual', displayName: 'Demo Beneficiary Named', role: 'beneficiary' })
    expect(await h.host.store.partyLinks.list(REALTY, { parentPartyId: trust.id })).toHaveLength(1)
  })
})
