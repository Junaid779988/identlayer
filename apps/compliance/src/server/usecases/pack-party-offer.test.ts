/**
 * The party page outside real estate (desk pass, 11 December 2026): the risk
 * form offers only the observations the organisation's own pack reads, each
 * in the pack's words with its source, and the source of funds section only
 * the pack's own checks. assessPartyRisk refuses a code the pack does not read.
 */
import { engagementObservations, getSectorPack } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { assessPartyRisk, packPartyOffer, UseCaseError } from './index'

const code = (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof UseCaseError ? error.code : 'other'),
  )

async function client(h: Harness, orgId: string): Promise<string> {
  const party = await h.host.store.parties.insert(orgId, { kind: 'individual', displayName: 'Demo Offer Client', residenceCountry: 'AE', nationalityCountry: 'AE', sumsubApplicantId: null, riskRating: null, status: 'in_progress' })
  return party.id
}

describe('packPartyOffer', () => {
  for (const [persona, packId] of [
    ['csp-officer', 'ae.csp'],
    ['auditors-officer', 'ae.auditors'],
  ] as const) {
    it(`offers a ${packId} officer only the pack's own observations and funds checks, each with its source`, async () => {
      const h = await seededHarness()
      const offer = await packPartyOffer(h.as(persona), 'individual')
      const pack = getSectorPack(packId)
      expect(offer.observations.map((item) => item.code)).toEqual(engagementObservations(pack).map((item) => item.code))
      /* The real estate pack's "unusually high value" is no provider factor. */
      expect(offer.observations.map((item) => item.code)).not.toContain('unusually_high_value')
      for (const item of offer.observations) {
        expect(pack.riskFactors.some((factor) => factor.reason === item.label), item.code).toBe(true)
        expect(item.source.kind === 'confirmed' || item.source.kind === 'not_confirmed').toBe(true)
      }
      expect(offer.fundsChecks.map((check) => check.kind)).toEqual(['source_of_funds', 'source_of_wealth'])
      for (const check of offer.fundsChecks) expect(pack.requiredChecks.individual.find((item) => item.id === check.id)?.text).toBe(check.text)
    })
  }

  it('is for officers only', async () => {
    const h = await seededHarness()
    expect(await code(packPartyOffer(h.as('csp-staff'), 'individual'))).toBe('not_permitted')
  })
})

describe('assessPartyRisk reads the observations of the organisation pack', () => {
  it('takes a provider observation the real estate list never had, and refuses one the pack does not read', async () => {
    const h = await seededHarness()
    const partyId = await client(h, DEMO_ORGS.auditors.id)
    expect(await code(assessPartyRisk(h.as('auditors-officer'), { partyId, observations: [{ code: 'adverse_media' }] }))).toBe('ok')
    expect(await code(assessPartyRisk(h.as('auditors-officer'), { partyId, observations: [{ code: 'unusually_high_value' }] }))).toBe('invalid_input')
    expect(await code(assessPartyRisk(h.as('auditors-officer'), { partyId, observations: [{ code: 'not_a_code' }] }))).toBe('invalid_input')
  })

  it('keeps the eight real estate observations for a brokerage', async () => {
    const h = await seededHarness()
    const partyId = await client(h, DEMO_ORGS.realty.id)
    expect(engagementObservations(getSectorPack('ae.real_estate')).map((item) => item.code).sort()).toEqual(
      ['acts_through_third_party', 'financial_profile_mismatch', 'funds_from_unconnected_jurisdiction', 'funds_not_traceable', 'introduced_by_intermediary', 'offshore_or_opaque_structure', 'unusual_urgency_or_funding_pattern', 'unusually_high_value'].sort(),
    )
    expect(await code(assessPartyRisk(h.as('officer'), { partyId, observations: [{ code: 'unusually_high_value' }] }))).toBe('ok')
    expect(await code(assessPartyRisk(h.as('officer'), { partyId, observations: [{ code: 'adverse_media' }] }))).toBe('invalid_input')
  })
})
