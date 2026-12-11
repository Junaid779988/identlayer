/**
 * The supplier file shows the supplier's possible screening matches (sumsub
 * pass, 10 December 2026), as the customer file does, so a risk reason
 * resting on one match links to it on the page (brief 6.7: "each linking to
 * its evidence") instead of the factor row. Officers only.
 */
import type { CandidateMatch } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { dealerEvidenceTargets } from '@/components/dealer/officer'
import { evidenceHref } from '@/components/console/riskEvidence'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { assessDealerRisk, openSupplierFile, supplierFileForOfficer, UseCaseError, type Ctx } from './index'

/** No call yet: the standing every surface reads (calls pass, callStandingOf). */
const NO_CALL = { state: 'none', earlierListVersion: false, callListVersionHash: null }

const DEALER = DEMO_ORGS.dealer.id
const officer = (h: Harness): Ctx => h.as('dealer-officer')
const REFERENCE = 'DEMO-UN-SUPPLIER-1'

async function supplierWithMatch(h: Harness): Promise<string> {
  const { supplierId } = await openSupplierFile(officer(h), { kind: 'company', displayName: 'Demo Match Refiner Ltd', country: 'ch' })
  const match: CandidateMatch = {
    partyId: supplierId,
    listId: 'demo-list',
    listVersionHash: 'c'.repeat(64),
    listEntryRef: REFERENCE,
    listEntryHash: 'd'.repeat(64),
    score: 0.86,
    nameScore: 0.86,
    band: 'possible',
    matchedPartyName: 'Demo Match Refiner Ltd',
    matchedEntryName: 'Demo Match Refinery',
    reasons: [],
  }
  await h.host.store.screenings.insert(DEALER, { partyId: supplierId, listId: 'demo-list', listVersionHash: 'c'.repeat(64), result: 'possible_match', matches: [match] })
  return supplierId
}

describe('the supplier file and its screening matches', () => {
  it('lists the supplier match, and the risk reason resting on it links to it on the page', async () => {
    const h = await seededHarness()
    const supplierId = await supplierWithMatch(h)
    await assessDealerRisk(officer(h), { partyId: supplierId, context: 'supplier' })
    const file = await supplierFileForOfficer(officer(h), { supplierId })
    expect(file.matches).toEqual([{ partyId: supplierId, partyName: 'Demo Match Refiner Ltd', listEntryReference: REFERENCE, decision: null, standing: NO_CALL }])

    const reason = file.risk?.reasons.find((item) => item.evidence?.kind === 'screening')
    expect(reason?.evidence).toMatchObject({ kind: 'screening', partyId: supplierId, listEntryReference: REFERENCE })
    const targets = dealerEvidenceTargets({ partyId: supplierId, answersAnchor: 'origin', matchRefs: file.matches.map((item) => item.listEntryReference), spine: file.spine })
    expect(evidenceHref(reason?.evidence ?? null, targets)).toEqual({ href: `#match-${REFERENCE}`, kind: 'screening' })
    /* Without the matches on the page (before this pass) the same reason fell back to the factor row. */
    expect(evidenceHref(reason?.evidence ?? null, dealerEvidenceTargets({ partyId: supplierId, answersAnchor: 'origin', spine: file.spine }))).toBeNull()
  })

  it('shows no matches for a clear supplier, and refuses the file to the sales desk', async () => {
    const h = await seededHarness()
    const { supplierId } = await openSupplierFile(officer(h), { kind: 'company', displayName: 'Demo Clear Refiner Ltd', country: 'ch' })
    expect((await supplierFileForOfficer(officer(h), { supplierId })).matches).toEqual([])
    const refused = await supplierFileForOfficer(h.as('dealer-sales'), { supplierId }).then(
      () => 'ok',
      (error: unknown) => (error instanceof UseCaseError ? error.code : 'other'),
    )
    expect(refused).toBe('not_permitted')
  })
})
