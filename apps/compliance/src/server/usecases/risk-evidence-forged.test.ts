/**
 * Adversarial review of the risk pass (brief 6.7). An officer's observation
 * carries evidence ids as free text, so a reference can name a report or a
 * screening match that does not exist in this organisation. The meter must
 * then link to the factor row (null), never to a record that is not there.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { assessPartyRisk, flagSuspicion, partyForOfficer } from './index'

let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

async function evidenceFor(refs: string[]) {
  const officer = h.as('officer')
  const partyId = h.seed.parties.highRiskBuyer
  await assessPartyRisk(officer, { partyId, observations: [{ code: 'financial_profile_mismatch', evidenceEventIds: refs }] })
  const factor = (await partyForOfficer(officer, { partyId })).risk?.factors.find((item) => item.factorId === 're.financial_profile_mismatch')
  expect(factor).toBeDefined()
  return factor?.evidence
}

describe('a risk reason never links to a record that is not in the store', () => {
  it('a report reference that names no report of this organisation links to the factor row', async () => {
    expect(await evidenceFor(['report:DEMO-NO-SUCH-REPORT'])).toBeNull()
  })

  it('an open match reference for a party that is not in this organisation links to the factor row', async () => {
    expect(await evidenceFor(['match_decision:undecided:DEMO-NO-SUCH-PARTY:DEMO-LIST-1'])).toBeNull()
  })
})

describe('the records that are in the store still link', () => {
  it('an open match on the party links to that match', async () => {
    const officer = h.as('officer')
    const partyId = h.seed.parties.palmCourtBuyer
    await assessPartyRisk(officer, { partyId })
    const factor = (await partyForOfficer(officer, { partyId })).risk?.factors.find((item) => item.factorId === 're.partial_sanctions_match')
    expect(factor?.evidence).toMatchObject({ kind: 'screening', partyId })
  })
  it('a suspicion report on the party links to that report, for the officer only', async () => {
    const officer = h.as('officer')
    const partyId = h.seed.parties.highRiskBuyer
    await flagSuspicion(officer, { reportType: 'STR', partyId, reason: 'Demo reason: funds do not fit the profile.' })
    await assessPartyRisk(officer, { partyId })
    const factor = (await partyForOfficer(officer, { partyId })).risk?.factors.find((item) => item.evidence?.kind === 'report')
    expect(factor?.evidence).toMatchObject({ kind: 'report' })
  })
})
