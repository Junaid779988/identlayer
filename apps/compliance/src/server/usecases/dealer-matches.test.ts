/**
 * Matches pass (10 December 2026, critic findings 2 and 3): on the dealer
 * officer's customer and supplier files, two parties (the file's own party and
 * someone recorded beneath it) can match the same list entry. Each row says
 * which party matched and the call in force (brief 6.2.4), and the console's
 * match review opens for each party and entry under the same officer-only
 * gate. The sales desk gets neither.
 */
import type { CandidateMatch } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { dealerCustomerForOfficer, dealerSaleForOfficer, matchForReview, openSupplierFile, recordMatchDecision, supplierFileForOfficer, UseCaseError, type Ctx } from './index'
import { readEntry } from '../../test/entry-read'

/** No call yet: the standing every surface reads (calls pass, callStandingOf). */
const NO_CALL = { state: 'none', earlierListVersion: false, callListVersionHash: null }

const DEALER = DEMO_ORGS.dealer.id
const officer = (h: Harness): Ctx => h.as('dealer-officer')
const REFERENCE = 'DEMO-UN-SHARED-1'

const code = (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof UseCaseError ? error.code : 'other'),
  )

/** A screening on `partyId` with one possible match on the shared entry. Written to the store: the demo lists hold no entry near these names. */
async function screenedOnShared(h: Harness, partyId: string, name: string): Promise<void> {
  const match: CandidateMatch = {
    partyId,
    listId: 'demo-list',
    listVersionHash: 'e'.repeat(64),
    listEntryRef: REFERENCE,
    listEntryHash: 'f'.repeat(64),
    score: 0.84,
    nameScore: 0.84,
    band: 'possible',
    matchedPartyName: name,
    matchedEntryName: 'Demo Shared Entry',
    reasons: [],
  }
  await h.host.store.screenings.insert(DEALER, { partyId, listId: 'demo-list', listVersionHash: 'e'.repeat(64), result: 'possible_match', matches: [match] })
}

/** An owner recorded beneath `parentId`, as the dealer files read them (partyLinks). */
async function ownerBeneath(h: Harness, parentId: string, displayName: string): Promise<string> {
  const owner = await h.host.store.parties.insert(DEALER, { kind: 'individual', displayName, residenceCountry: 'AE', nationalityCountry: 'AE', sumsubApplicantId: null, riskRating: null, status: 'invited' })
  await h.host.store.partyLinks.insert(DEALER, { parentPartyId: parentId, childPartyId: owner.id, role: 'owner', ownershipPercent: 100, controlBasis: 'shares', isNominee: false })
  return owner.id
}

describe('two parties matching one list entry on a dealer file', () => {
  it('lists both on the customer file, each with its party, and the review opens for each', async () => {
    const h = await seededHarness()
    const sale = await dealerSaleForOfficer(officer(h), { saleId: h.seed.dealer.saleEntityWire })
    const customerId = sale.customers[0]?.customerId ?? ''
    const customerName = (await h.host.store.parties.get(DEALER, customerId))?.displayName ?? ''
    const ownerId = await ownerBeneath(h, customerId, 'Demo Shared Owner')
    await screenedOnShared(h, customerId, customerName)
    await screenedOnShared(h, ownerId, 'Demo Shared Owner')

    const view = await dealerCustomerForOfficer(officer(h), { customerId })
    const shared = view.matches.filter((item) => item.listEntryReference === REFERENCE)
    expect(shared).toEqual([
      { partyId: customerId, partyName: customerName, listEntryReference: REFERENCE, decision: null, standing: NO_CALL },
      { partyId: ownerId, partyName: 'Demo Shared Owner', listEntryReference: REFERENCE, decision: null, standing: NO_CALL },
    ])
    /* The page keys rows by party plus reference: no two alike. */
    expect(new Set(view.matches.map((item) => `${item.partyId}:${item.listEntryReference}`)).size).toBe(view.matches.length)

    /* The console review opens for each party, under the same officer gate. */
    expect((await matchForReview(officer(h), { partyId: customerId, listEntryReference: REFERENCE })).partyName).toBe(customerName)
    expect((await matchForReview(officer(h), { partyId: ownerId, listEntryReference: REFERENCE })).partyName).toBe('Demo Shared Owner')

    /* A call on the owner names the call on the owner's row only. */
    await recordMatchDecision(officer(h), await readEntry(officer(h), { partyId: ownerId, listEntryReference: REFERENCE, decision: 'false_positive', reason: 'Demo: a different date of birth on the passport.' }))
    const after = (await dealerCustomerForOfficer(officer(h), { customerId })).matches.filter((item) => item.listEntryReference === REFERENCE)
    expect(after.map((item) => [item.partyId, item.decision])).toEqual([
      [customerId, null],
      [ownerId, 'false_positive'],
    ])

    expect(await code(dealerCustomerForOfficer(h.as('dealer-sales'), { customerId }))).toBe('not_permitted')
    expect(await code(matchForReview(h.as('dealer-sales'), { partyId: ownerId, listEntryReference: REFERENCE }))).toBe('not_permitted')
  })

  it('lists both on the supplier file, each with its party, and the review opens for each', async () => {
    const h = await seededHarness()
    const { supplierId } = await openSupplierFile(officer(h), { kind: 'company', displayName: 'Demo Shared Refiner Ltd', country: 'ch' })
    const ownerId = await ownerBeneath(h, supplierId, 'Demo Shared Refiner Owner')
    await screenedOnShared(h, supplierId, 'Demo Shared Refiner Ltd')
    await screenedOnShared(h, ownerId, 'Demo Shared Refiner Owner')

    const file = await supplierFileForOfficer(officer(h), { supplierId })
    expect(file.matches).toEqual([
      { partyId: supplierId, partyName: 'Demo Shared Refiner Ltd', listEntryReference: REFERENCE, decision: null, standing: NO_CALL },
      { partyId: ownerId, partyName: 'Demo Shared Refiner Owner', listEntryReference: REFERENCE, decision: null, standing: NO_CALL },
    ])
    expect((await matchForReview(officer(h), { partyId: supplierId, listEntryReference: REFERENCE })).partyName).toBe('Demo Shared Refiner Ltd')
    expect((await matchForReview(officer(h), { partyId: ownerId, listEntryReference: REFERENCE })).partyName).toBe('Demo Shared Refiner Owner')

    await recordMatchDecision(officer(h), await readEntry(officer(h), { partyId: supplierId, listEntryReference: REFERENCE, decision: 'confirmed', reason: 'Demo: the same company on the list entry.' }))
    expect((await supplierFileForOfficer(officer(h), { supplierId })).matches.map((item) => item.decision)).toEqual(['confirmed', null])

    expect(await code(supplierFileForOfficer(h.as('dealer-sales'), { supplierId }))).toBe('not_permitted')
    expect(await code(matchForReview(h.as('dealer-sales'), { partyId: supplierId, listEntryReference: REFERENCE }))).toBe('not_permitted')
  })
})
