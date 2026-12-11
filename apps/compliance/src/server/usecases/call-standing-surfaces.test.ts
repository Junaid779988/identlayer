/**
 * Calls pass, 11 December 2026: a call on a list entry that has since
 * changed reads the same on every surface that shows a call. The dealer
 * customer and supplier files read it through callStandingOf (_facts.ts), as
 * the console's match list, party page and review do, so their standing is
 * the console's own; the earlier call stays on record beside it. The
 * inspection pack counts those calls and marks each call row whose entry
 * changed since. Officers only: the sales desk reads none of it. The engine
 * still reads the earlier call (question 270).
 */
import { readZip, type CandidateMatch } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  dealerCustomerForOfficer,
  dealerSaleForOfficer,
  downloadInspectionPack,
  exportInspectionPack,
  inspectionPackForOfficer,
  matchesForOfficer,
  matchSummariesFor,
  openSupplierFile,
  recordMatchDecision,
  supplierFileForOfficer,
  UseCaseError,
} from './index'
import { readEntry } from '../../test/entry-read'

const DEALER = DEMO_ORGS.dealer.id
const REALTY = DEMO_ORGS.realty.id
const REFERENCE = 'DEMO-UN-CALLS-1'
const V1 = '3'.repeat(64)
const V2 = '4'.repeat(64)
const ENTRY_A = '5'.repeat(64)
const ENTRY_B = '6'.repeat(64)

const code = (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof UseCaseError ? error.code : 'other'),
  )

async function screen(h: Harness, orgId: string, partyId: string, reference: string, version: string, entryHash: string, listId = 'demo-list'): Promise<void> {
  const name = (await h.host.store.parties.get(orgId, partyId))?.displayName ?? ''
  const match: CandidateMatch = { partyId, listId, listVersionHash: version, listEntryRef: reference, listEntryHash: entryHash, score: 0.84, nameScore: 0.84, band: 'possible', matchedPartyName: name, matchedEntryName: 'Demo Calls Entry', reasons: [] }
  await h.host.store.screenings.insert(orgId, { partyId, listId, listVersionHash: version, result: 'possible_match', matches: [match] })
  await new Promise((resolve) => setTimeout(resolve, 5))
}

describe('the dealer files read a call on a changed entry as the console does', () => {
  it('customer file: "needs a new call" with the earlier call kept, the same standing as the console match list', async () => {
    const h = await seededHarness()
    const officer = h.as('dealer-officer')
    const sale = await dealerSaleForOfficer(officer, { saleId: h.seed.dealer.saleEntityWire })
    const customerId = sale.customers[0]?.customerId ?? ''
    await screen(h, DEALER, customerId, REFERENCE, V1, ENTRY_A)
    await recordMatchDecision(officer, await readEntry(officer, { partyId: customerId, listEntryReference: REFERENCE, decision: 'false_positive', reason: 'Demo: another date of birth.' }))

    const before = (await dealerCustomerForOfficer(officer, { customerId })).matches.find((row) => row.listEntryReference === REFERENCE)
    expect(before).toMatchObject({ decision: 'false_positive', standing: { state: 'in_force', earlierListVersion: false } })

    await screen(h, DEALER, customerId, REFERENCE, V2, ENTRY_B)
    const row = (await dealerCustomerForOfficer(officer, { customerId })).matches.find((item) => item.listEntryReference === REFERENCE)
    expect(row?.decision).toBe('false_positive')
    expect(row?.standing).toEqual({ state: 'needs_new_call', earlierListVersion: true, callListVersionHash: V1 })
    const consoleRow = (await matchesForOfficer(officer)).waiting.find((item) => item.partyId === customerId && item.listEntryReference === REFERENCE)
    expect(consoleRow?.standing).toEqual(row?.standing)
    const party = (await matchSummariesFor(officer, [customerId])).find((item) => item.listEntryReference === REFERENCE)
    expect(party?.standing).toEqual(row?.standing)

    /* The sales desk opens neither file (officer-only, as before). */
    expect(await code(dealerCustomerForOfficer(h.as('dealer-sales'), { customerId }))).not.toBe('ok')
  })

  it('supplier file: the same, and a new call puts it back in force', async () => {
    const h = await seededHarness()
    const officer = h.as('dealer-officer')
    const { supplierId } = await openSupplierFile(officer, { kind: 'company', displayName: 'Demo Calls Refiner Ltd', country: 'CH' })
    await screen(h, DEALER, supplierId, REFERENCE, V1, ENTRY_A)
    await recordMatchDecision(officer, await readEntry(officer, { partyId: supplierId, listEntryReference: REFERENCE, decision: 'partial', reason: 'Demo: the name is close.' }))
    await screen(h, DEALER, supplierId, REFERENCE, V2, ENTRY_B)

    const row = (await supplierFileForOfficer(officer, { supplierId })).matches.find((item) => item.listEntryReference === REFERENCE)
    expect(row).toMatchObject({ decision: 'partial', standing: { state: 'needs_new_call' } })
    const consoleRow = (await matchesForOfficer(officer)).waiting.find((item) => item.partyId === supplierId && item.listEntryReference === REFERENCE)
    expect(consoleRow?.standing).toEqual(row?.standing)
    expect(await code(supplierFileForOfficer(h.as('dealer-sales'), { supplierId }))).not.toBe('ok')

    await recordMatchDecision(officer, await readEntry(officer, { partyId: supplierId, listEntryReference: REFERENCE, decision: 'false_positive', reason: 'Demo: the amended entry names another country.' }))
    const after = (await supplierFileForOfficer(officer, { supplierId })).matches.find((item) => item.listEntryReference === REFERENCE)
    expect(after).toMatchObject({ decision: 'false_positive', standing: { state: 'in_force' } })
    /* Append-only: both calls are on record. */
    expect((await h.host.store.matchDecisions.list(DEALER, { partyId: supplierId })).filter((item) => item.listEntryReference === REFERENCE)).toHaveLength(2)
  })
})

describe('the inspection pack shows a call on a changed entry', () => {
  it('counts it on the party and marks the call row, keeping the earlier call', async () => {
    const h = await seededHarness()
    const officer = h.as('officer')
    const dealParties = await h.host.store.dealParties.list(REALTY, { dealId: h.seed.deals.declined })
    const buyerId = dealParties.find((row) => row.side === 'buyer')?.partyId ?? ''
    const [call] = (await h.host.store.matchDecisions.list(REALTY, { partyId: buyerId }))
    if (call === undefined) throw new Error('The seed has a partial call on the declined buyer')
    /* The same list as the call's own screening: a later version on which the entry changed. */
    const listId = (await h.host.store.screenings.list(REALTY, { partyId: buyerId })).find((row) => row.matches.some((match) => match.listEntryRef === call.listEntryReference))?.listId
    if (listId === undefined) throw new Error('The seed screened the declined buyer')
    await screen(h, REALTY, buyerId, call.listEntryReference, V2, ENTRY_B, listId)

    const exported = await exportInspectionPack(officer, { from: '2026-11-01', to: '2026-12-09', scope: 'all' })
    const index = (await inspectionPackForOfficer(officer, { packId: exported.packId })).index
    if (index === null) throw new Error('The pack has an index')
    const party = index.deals.flatMap((deal) => deal.parties).find((item) => item.partyId === buyerId)
    expect(party?.matchCalls).toBe(1)
    expect(party?.matchCallsNeedingNewCall).toBe(1)
    const others = index.deals.flatMap((deal) => deal.parties).filter((item) => item.partyId !== buyerId)
    expect(others.every((item) => item.matchCallsNeedingNewCall === 0)).toBe(true)

    /* The party's file in the pack keeps the earlier call and marks it. */
    const zip = await downloadInspectionPack(officer, { packId: exported.packId, format: 'zip' })
    const file = readZip(zip.bytes).find((entry) => entry.path === party?.path)
    const json = JSON.parse(new TextDecoder().decode(file?.bytes)) as { parties: Array<{ matchDecisions: Array<{ decision: string; entryChangedSince: boolean }> }> }
    const rows = json.parties.flatMap((item) => item.matchDecisions)
    expect(rows).toEqual([expect.objectContaining({ decision: 'partial', entryChangedSince: true })])
  })
})
