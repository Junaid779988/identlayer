/**
 * After a list entry changes (desk pass, 11 December 2026): the earlier call
 * is shown as made against the earlier list version (the screening it was
 * made on keeps that version's hash), the match needs a new call and waits
 * again, the earlier call stays on record (append-only), and only officers
 * read any of it.
 */
import type { CandidateMatch } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { matchesForOfficer, matchForReview, queueForOfficer, recordMatchDecision, UseCaseError } from './index'
import { readEntry } from '../../test/entry-read'

const REALTY = DEMO_ORGS.realty.id
const REFERENCE = 'DEMO-UN-STANDING-1'
const V1 = '1'.repeat(64)
const V2 = '2'.repeat(64)
const ENTRY_A = 'a'.repeat(64)
const ENTRY_B = 'b'.repeat(64)

const code = (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof UseCaseError ? error.code : 'other'),
  )

async function screen(h: Harness, partyId: string, version: string, entryHash: string): Promise<void> {
  const match: CandidateMatch = {
    partyId,
    listId: 'demo-list',
    listVersionHash: version,
    listEntryRef: REFERENCE,
    listEntryHash: entryHash,
    score: 0.86,
    nameScore: 0.86,
    band: 'possible',
    matchedPartyName: 'Demo Standing Person',
    matchedEntryName: 'Demo Standing Entry',
    reasons: [],
  }
  await h.host.store.screenings.insert(REALTY, { partyId, listId: 'demo-list', listVersionHash: version, result: 'possible_match', matches: [match] })
  /* Screenings are ordered by their time; the next one is a minute later. */
  await new Promise((resolve) => setTimeout(resolve, 5))
}

async function partyWithCall(h: Harness): Promise<string> {
  const party = await h.host.store.parties.insert(REALTY, { kind: 'individual', displayName: 'Demo Standing Person', residenceCountry: 'AE', nationalityCountry: 'AE', sumsubApplicantId: null, riskRating: null, status: 'in_progress' })
  await screen(h, party.id, V1, ENTRY_A)
  await recordMatchDecision(h.as('officer'), await readEntry(h.as('officer'), { partyId: party.id, listEntryReference: REFERENCE, decision: 'false_positive', reason: 'Demo: a different date of birth on the passport.' }))
  return party.id
}

const find = <T extends { partyId: string; listEntryReference: string }>(rows: readonly T[], partyId: string): T | undefined => rows.find((row) => row.partyId === partyId && row.listEntryReference === REFERENCE)

describe('a match call after the list changes', () => {
  it('keeps the call in force on a new list version when the entry is unchanged, named as made against the earlier version', async () => {
    const h = await seededHarness()
    const partyId = await partyWithCall(h)
    await screen(h, partyId, V2, ENTRY_A)
    const { waiting, decided } = await matchesForOfficer(h.as('officer'))
    expect(find(waiting, partyId)).toBeUndefined()
    expect(find(decided, partyId)?.standing).toEqual({ state: 'in_force', earlierListVersion: true, callListVersionHash: V1 })
    const review = await matchForReview(h.as('officer'), { partyId, listEntryReference: REFERENCE })
    expect(review.history).toHaveLength(1)
    expect(review.history[0]).toMatchObject({ decision: 'false_positive', listVersionHash: V1, earlierListVersion: true, entryChanged: false })
    expect(review.deadline.kind).toBe('none')
  })

  it('marks the match as needing a new call when the entry changed, puts it back in the queue, and keeps the earlier call', async () => {
    const h = await seededHarness()
    const partyId = await partyWithCall(h)
    await screen(h, partyId, V2, ENTRY_B)
    const { waiting, decided } = await matchesForOfficer(h.as('officer'))
    expect(find(decided, partyId)).toBeUndefined()
    const row = find(waiting, partyId)
    expect(row?.standing).toEqual({ state: 'needs_new_call', earlierListVersion: true, callListVersionHash: V1 })
    /* The earlier call is still the one on record, not wiped. */
    expect(row?.decision?.decision).toBe('false_positive')
    expect(row?.deadline.kind).toBe('not_confirmed')
    const queue = await queueForOfficer(h.as('officer'))
    expect(queue.some((item) => item.kind === 'match_review' && item.partyId === partyId && item.listEntryReference === REFERENCE)).toBe(true)
    const review = await matchForReview(h.as('officer'), { partyId, listEntryReference: REFERENCE })
    expect(review.standing.state).toBe('needs_new_call')
    expect(review.history[0]).toMatchObject({ listVersionHash: V1, earlierListVersion: true, entryChanged: true })
  })

  it('takes a new call as a new row: the earlier one stays on record and the match is in force again', async () => {
    const h = await seededHarness()
    const partyId = await partyWithCall(h)
    await screen(h, partyId, V2, ENTRY_B)
    await new Promise((resolve) => setTimeout(resolve, 5))
    h.now = new Date(h.now.getTime() + 60_000)
    await recordMatchDecision(h.as('officer'), await readEntry(h.as('officer'), { partyId, listEntryReference: REFERENCE, decision: 'false_positive', reason: 'Demo: the changed entry still names someone else.' }))
    const rows = await h.host.store.matchDecisions.list(REALTY, { partyId })
    expect(rows.filter((item) => item.listEntryReference === REFERENCE)).toHaveLength(2)
    const review = await matchForReview(h.as('officer'), { partyId, listEntryReference: REFERENCE })
    expect(review.standing).toEqual({ state: 'in_force', earlierListVersion: false, callListVersionHash: V2 })
    expect(review.history.map((item) => [item.listVersionHash, item.earlierListVersion, item.entryChanged])).toEqual([
      [V2, false, false],
      [V1, true, true],
    ])
    const queue = await queueForOfficer(h.as('officer'))
    expect(queue.some((item) => item.kind === 'match_review' && item.partyId === partyId)).toBe(false)
  })

  it('shows none of it to anyone but an officer', async () => {
    const h = await seededHarness()
    const partyId = await partyWithCall(h)
    await screen(h, partyId, V2, ENTRY_B)
    for (const persona of ['agent', 'viewer'] as const) {
      expect(await code(matchesForOfficer(h.as(persona))), persona).toBe('not_permitted')
      expect(await code(matchForReview(h.as(persona), { partyId, listEntryReference: REFERENCE })), persona).toBe('not_permitted')
    }
  })
})
