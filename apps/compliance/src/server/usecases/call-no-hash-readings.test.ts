/**
 * Review of the leftovers pass (11 December 2026): an older call that kept no
 * entry hash reads "needs a new call" once a screening of another list version
 * is on file (core matchCallStanding, question 302). Every reading of a call's
 * standing must agree with the surfaces: the officer's queue must hold the
 * match again, and the inspection pack must mark the call row, not only count
 * it. Before this review the queue (needsCall) and the pack's call rows read
 * the call without list versions, so they said the call stood while the match
 * list said it needed a new call.
 */
import { readZip, type CandidateMatch } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { downloadInspectionPack, exportInspectionPack, inspectionPackForOfficer, matchesForOfficer, queueForOfficer } from './index'

const REALTY = DEMO_ORGS.realty.id
const V2 = '9'.repeat(64)

async function rescreen(h: Harness, partyId: string, reference: string, version: string, entryHash: string, listId: string): Promise<void> {
  const name = (await h.host.store.parties.get(REALTY, partyId))?.displayName ?? ''
  const match: CandidateMatch = { partyId, listId, listVersionHash: version, listEntryRef: reference, listEntryHash: entryHash, score: 0.84, nameScore: 0.84, band: 'possible', matchedPartyName: name, matchedEntryName: 'Demo Older Call Entry', reasons: [] }
  await h.host.store.screenings.insert(REALTY, { partyId, listId, listVersionHash: version, result: 'possible_match', matches: [match] })
  await new Promise((resolve) => setTimeout(resolve, 5))
}

/** The declined buyer's seeded call, followed by an older-style call that kept no entry hash, then a later list version with the same entry. */
async function olderCallOnMovedList(h: Harness): Promise<{ buyerId: string; reference: string }> {
  const dealParties = await h.host.store.dealParties.list(REALTY, { dealId: h.seed.deals.declined })
  const buyerId = dealParties.find((row) => row.side === 'buyer')?.partyId ?? ''
  const [call] = await h.host.store.matchDecisions.list(REALTY, { partyId: buyerId })
  if (call === undefined) throw new Error('The seed has a call on the declined buyer')
  const screening = (await h.host.store.screenings.list(REALTY, { partyId: buyerId })).find((row) => row.matches.some((match) => match.listEntryRef === call.listEntryReference))
  const entry = screening?.matches.find((match) => match.listEntryRef === call.listEntryReference)
  if (screening === undefined || entry === undefined) throw new Error('The seed screened the declined buyer')
  await new Promise((resolve) => setTimeout(resolve, 5))
  await h.host.store.matchDecisions.append(REALTY, { partyId: buyerId, listEntryReference: call.listEntryReference, screeningId: screening.id, decision: 'false_positive', reason: 'Demo: an older call, kept before calls named their entry.', decidedBy: call.decidedBy, decidedAt: new Date(Date.parse(call.decidedAt) + 1000).toISOString(), listEntryHash: null })
  await rescreen(h, buyerId, call.listEntryReference, V2, entry.listEntryHash, screening.listId)
  return { buyerId, reference: call.listEntryReference }
}

describe('an older call with no entry hash on a moved list reads one way everywhere (review of the leftovers pass)', () => {
  it('is back in the officer queue, as the match list shows it', async () => {
    const h = await seededHarness()
    const { buyerId, reference } = await olderCallOnMovedList(h)
    const { waiting } = await matchesForOfficer(h.as('officer'))
    expect(waiting.find((row) => row.partyId === buyerId && row.listEntryReference === reference)?.standing.state).toBe('needs_new_call')
    const queue = await queueForOfficer(h.as('officer'))
    const items = JSON.stringify(queue)
    expect(items).toContain(`match:${buyerId}:${reference}`)
  })

  it('is marked on its row in the inspection pack, as the pack counts it', async () => {
    const h = await seededHarness()
    const { buyerId } = await olderCallOnMovedList(h)
    const officer = h.as('officer')
    const exported = await exportInspectionPack(officer, { from: '2026-11-01', to: '2026-12-09', scope: 'all' })
    const index = (await inspectionPackForOfficer(officer, { packId: exported.packId })).index
    if (index === null) throw new Error('The pack has an index')
    const party = index.deals.flatMap((deal) => deal.parties).find((item) => item.partyId === buyerId)
    expect(party?.matchCallsNeedingNewCall).toBe(1)
    const zip = await downloadInspectionPack(officer, { packId: exported.packId, format: 'zip' })
    const file = readZip(zip.bytes).find((entry) => entry.path === party?.path)
    const json = JSON.parse(new TextDecoder().decode(file?.bytes)) as { parties: Array<{ partyId: string; matchDecisions: Array<{ listEntryHash: string | null; entryChangedSince: boolean }> }> }
    const older = json.parties.find((item) => item.partyId === buyerId)?.matchDecisions.find((row) => row.listEntryHash === null)
    expect(older?.entryChangedSince).toBe(true)
  })
})
