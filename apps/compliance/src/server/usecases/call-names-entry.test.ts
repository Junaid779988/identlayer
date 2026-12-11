/**
 * A match call names the entry its officer read (leftovers pass, 11 December
 * 2026). Since the review of the calls pass the console and desk review send
 * the entry hash they drew, but a call sent without one (the seed, scripts)
 * was accepted and took whatever entry the latest screening held. The hash is
 * now required. Calls already on record are never rewritten: one that kept no
 * hash (made before the column existed) stands while the list version it was
 * made on is still the one on file, and needs a new call once the list has
 * moved on, since nothing says which entry the officer read (core
 * matchCallStanding).
 */
import type { CandidateMatch } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { readEntry } from '../../test/entry-read'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { dealerSaleForOfficer, matchesForOfficer, matchForReview, recordMatchDecision, UseCaseError, type RecordMatchDecisionInput } from './index'

const DEALER = DEMO_ORGS.dealer.id
const REFERENCE = 'DEMO-UN-UNNAMED-1'
const V1 = '1'.repeat(64)
const V2 = '2'.repeat(64)
const ENTRY = '7'.repeat(64)

const code = (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof UseCaseError ? error.code : 'other'),
  )

async function screen(h: Harness, partyId: string, version: string): Promise<string> {
  const match: CandidateMatch = { partyId, listId: 'demo-list', listVersionHash: version, listEntryRef: REFERENCE, listEntryHash: ENTRY, score: 0.84, nameScore: 0.84, band: 'possible', matchedPartyName: 'Demo', matchedEntryName: 'Demo Unnamed Entry', reasons: [] }
  const row = await h.host.store.screenings.insert(DEALER, { partyId, listId: 'demo-list', listVersionHash: version, result: 'possible_match', matches: [match] })
  await new Promise((resolve) => setTimeout(resolve, 5))
  return row.id
}

async function customer(h: Harness): Promise<string> {
  const sale = await dealerSaleForOfficer(h.as('dealer-officer'), { saleId: h.seed.dealer.saleEntityWire })
  return sale.customers[0]?.customerId ?? ''
}

const standingOf = async (h: Harness, partyId: string) => {
  const { waiting, decided } = await matchesForOfficer(h.as('dealer-officer'))
  return [...waiting, ...decided].find((item) => item.partyId === partyId && item.listEntryReference === REFERENCE)?.standing.state
}

describe('a match call names the entry its officer read (leftovers pass)', () => {
  it('refuses a call that names no entry, and writes nothing', async () => {
    const h = await seededHarness()
    const partyId = await customer(h)
    await screen(h, partyId, V1)
    const unnamed = { partyId, listEntryReference: REFERENCE, decision: 'false_positive', reason: 'Demo: sent by a script.' } as unknown as RecordMatchDecisionInput
    expect(await code(recordMatchDecision(h.as('dealer-officer'), unnamed))).toBe('invalid_input')
    expect((await h.host.store.matchDecisions.list(DEALER, { partyId })).filter((row) => row.listEntryReference === REFERENCE)).toEqual([])
    expect(await code(recordMatchDecision(h.as('dealer-officer'), await readEntry(h.as('dealer-officer'), { partyId, listEntryReference: REFERENCE, decision: 'false_positive', reason: 'Demo: read on the review.' })))).toBe('ok')
  })

  it('reads an older call that kept no entry hash as in force on its own list version, and as needing a new call once the list moved on, leaving the row as it was', async () => {
    const h = await seededHarness()
    const partyId = await customer(h)
    const screeningId = await screen(h, partyId, V1)
    /* An older call, written as it was before calls kept the entry hash. */
    const older = await h.host.store.matchDecisions.append(DEALER, { partyId, listEntryReference: REFERENCE, screeningId, decision: 'false_positive', reason: 'Demo: an older call.', decidedBy: 'user-demo-dealer-officer', decidedAt: h.now.toISOString(), listEntryHash: null })
    expect(await standingOf(h, partyId)).toBe('in_force')

    /* The same entry on a later list version: nothing says which entry the officer read. */
    await screen(h, partyId, V2)
    expect(await standingOf(h, partyId)).toBe('needs_new_call')
    const review = await matchForReview(h.as('dealer-officer'), { partyId, listEntryReference: REFERENCE })
    expect(review.history[0]).toMatchObject({ entryChanged: true, earlierListVersion: true })

    /* Append-only: the older call is untouched, and a new call on the review stands beside it. */
    expect((await h.host.store.matchDecisions.list(DEALER, { partyId })).find((row) => row.id === older.id)).toEqual(older)
    await recordMatchDecision(h.as('dealer-officer'), { partyId, listEntryReference: REFERENCE, listEntryHash: review.listEntryHash, decision: 'false_positive', reason: 'Demo: read again on the later list.' })
    expect(await standingOf(h, partyId)).toBe('in_force')
    expect((await h.host.store.matchDecisions.list(DEALER, { partyId })).filter((row) => row.listEntryReference === REFERENCE)).toHaveLength(2)
  })
})
