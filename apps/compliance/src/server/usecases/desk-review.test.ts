/**
 * Review of the desk pass (11 December 2026).
 *
 * 1. A dealer's party page (kept for the desk's client console) offered every
 *    observation the whole ae.dpms pack reads, so a customer was offered the
 *    supplier groups of the responsible sourcing regulations and a supplier
 *    the customer factors; assessPartyRisk took them too. The dealer's own
 *    files offer only the factors of the file's context (core
 *    dealerObservations, AE_DPMS_RULE_CONTEXT). The party page now does the
 *    same: a supplier is a party with a supplier file, everyone else a
 *    customer.
 * 2. A call made before the list entry changed still counted as made on the
 *    dealer queue and the provider engagement pages, while the match list and
 *    the console queue showed it as needing a new call. Each now counts it as
 *    waiting (needsCall), and the earlier call stays on record.
 */
import { dealerObservations, type CandidateMatch } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { assessPartyRisk, dealerQueue, dealerSaleForOfficer, engagementForOfficer, engagementsForOfficer, openSupplierFile, packPartyOffer, recordMatchDecision, UseCaseError } from './index'
import { readEntry } from '../../test/entry-read'

const DEALER = DEMO_ORGS.dealer.id
const CSP = DEMO_ORGS.csp.id
const REFERENCE = 'DEMO-UN-REVIEW-1'
const V1 = '3'.repeat(64)
const V2 = '4'.repeat(64)
const ENTRY_A = 'c'.repeat(64)
const ENTRY_B = 'd'.repeat(64)

const code = (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof UseCaseError ? error.code : 'other'),
  )

const codes = (context: 'customer' | 'supplier'): string[] => dealerObservations(context).map((item) => item.code)

async function screen(h: Harness, orgId: string, partyId: string, version: string, entryHash: string): Promise<void> {
  const match: CandidateMatch = {
    partyId,
    listId: 'demo-list',
    listVersionHash: version,
    listEntryRef: REFERENCE,
    listEntryHash: entryHash,
    score: 0.86,
    nameScore: 0.86,
    band: 'possible',
    matchedPartyName: 'Demo Review Person',
    matchedEntryName: 'Demo Review Entry',
    reasons: [],
  }
  await h.host.store.screenings.insert(orgId, { partyId, listId: 'demo-list', listVersionHash: version, result: 'possible_match', matches: [match] })
  await new Promise((resolve) => setTimeout(resolve, 5))
}

describe('the dealer party page offers the factors of the file it is', () => {
  it('offers a customer the customer factors only, and assessPartyRisk refuses a supplier group', async () => {
    const h = await seededHarness()
    const sale = await dealerSaleForOfficer(h.as('dealer-officer'), { saleId: h.seed.dealer.saleEntityWire })
    const customerId = sale.customers[0]?.customerId ?? ''
    const customer = await h.host.store.parties.get(DEALER, customerId)
    const offer = await packPartyOffer(h.as('dealer-officer'), customer?.kind ?? 'company', customerId)
    expect(offer.observations.map((item) => item.code)).toEqual(codes('customer'))
    expect(offer.observations.map((item) => item.code)).not.toContain('supply_chain_counterparty_risk')
    expect(await code(assessPartyRisk(h.as('dealer-officer'), { partyId: customerId, observations: [{ code: 'supply_chain_counterparty_risk' }] }))).toBe('invalid_input')
    expect(await code(assessPartyRisk(h.as('dealer-officer'), { partyId: customerId, observations: [{ code: codes('customer')[0] ?? '' }] }))).toBe('ok')
  })

  it('offers a supplier the supplier factors only', async () => {
    const h = await seededHarness()
    const { supplierId } = await openSupplierFile(h.as('dealer-officer'), { kind: 'company', displayName: 'Demo Review Refinery', country: 'AE' })
    const offer = await packPartyOffer(h.as('dealer-officer'), 'company', supplierId)
    expect(offer.observations.map((item) => item.code)).toEqual(codes('supplier'))
    expect(offer.observations.map((item) => item.code)).toContain('supply_chain_counterparty_risk')
    const customerOnly = codes('customer').find((item) => !codes('supplier').includes(item))
    if (customerOnly !== undefined) expect(await code(assessPartyRisk(h.as('dealer-officer'), { partyId: supplierId, observations: [{ code: customerOnly }] }))).toBe('invalid_input')
  })
})

describe('a call on a changed entry counts as waiting on the sector pages too', () => {
  it('puts the customer back in the dealer queue as having a match waiting, and keeps the earlier call', async () => {
    const h = await seededHarness()
    const sale = await dealerSaleForOfficer(h.as('dealer-officer'), { saleId: h.seed.dealer.saleEntityWire })
    const customerId = sale.customers[0]?.customerId ?? ''
    await screen(h, DEALER, customerId, V1, ENTRY_A)
    await recordMatchDecision(h.as('dealer-officer'), await readEntry(h.as('dealer-officer'), { partyId: customerId, listEntryReference: REFERENCE, decision: 'false_positive', reason: 'Demo: a different date of birth.' }))
    const waitingBefore = (await dealerQueue(h.as('dealer-officer'))).customersWaiting.find((item) => item.customerId === customerId)
    await screen(h, DEALER, customerId, V2, ENTRY_A)
    expect((await dealerQueue(h.as('dealer-officer'))).customersWaiting.find((item) => item.customerId === customerId)?.matchesWaiting).toBe(waitingBefore?.matchesWaiting)
    await screen(h, DEALER, customerId, V2, ENTRY_B)
    const after = (await dealerQueue(h.as('dealer-officer'))).customersWaiting.find((item) => item.customerId === customerId)
    expect(after?.matchesWaiting).toBe((waitingBefore?.matchesWaiting ?? 0) + 1)
    expect((await h.host.store.matchDecisions.list(DEALER, { partyId: customerId })).filter((row) => row.listEntryReference === REFERENCE)).toHaveLength(1)
  })

  it('counts it as undecided on the provider engagement list and page', async () => {
    const h = await seededHarness()
    const engagementId = h.seed.engagements.csp.engagementId
    const before = await engagementForOfficer(h.as('csp-officer'), { engagementId })
    const clientId = before.parties[0]?.partyId ?? ''
    await screen(h, CSP, clientId, V1, ENTRY_A)
    await recordMatchDecision(h.as('csp-officer'), await readEntry(h.as('csp-officer'), { partyId: clientId, listEntryReference: REFERENCE, decision: 'false_positive', reason: 'Demo: a different date of birth.' }))
    const decided = (await engagementForOfficer(h.as('csp-officer'), { engagementId })).parties[0]?.undecidedMatches ?? 0
    await screen(h, CSP, clientId, V2, ENTRY_B)
    expect((await engagementForOfficer(h.as('csp-officer'), { engagementId })).parties[0]?.undecidedMatches).toBe(decided + 1)
    const row = (await engagementsForOfficer(h.as('csp-officer'))).engagements.find((item) => item.engagementId === engagementId)
    expect(row?.undecidedMatches).toBeGreaterThanOrEqual(decided + 1)
  })
})
