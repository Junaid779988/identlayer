/**
 * Review of the calls pass, 11 December 2026. A call is kept with the hash of
 * the list entry as it was, and "Needs a new call" reads off that hash. The
 * use-case took the hash from the latest screening when the call was sent,
 * not from the page the officer read: a list change landing while the review
 * was open, or a form sent again from a tab opened before the change, put the
 * new entry's hash on a call made on the old one. The match then read "in
 * force" though no officer had seen the changed entry (CLAUDE.md rule 1, a
 * named officer decides).
 *
 * The review now sends the entry hash it showed (`listEntryHash`); a call on
 * an entry that has changed since is refused (`conflict`), nothing is
 * written, and the match keeps reading as waiting.
 */
import { type CandidateMatch } from '@identlayer/core'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { dealerSaleForOfficer, matchForReview, matchesForOfficer, recordMatchDecision, UseCaseError } from './index'

const DEALER = DEMO_ORGS.dealer.id
const REFERENCE = 'DEMO-UN-STALE-1'
const V1 = '3'.repeat(64)
const V2 = '4'.repeat(64)
const ENTRY_A = '5'.repeat(64)
const ENTRY_B = '6'.repeat(64)

const code = (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof UseCaseError ? error.code : 'other'),
  )

async function screen(h: Harness, partyId: string, version: string, entryHash: string): Promise<void> {
  const name = (await h.host.store.parties.get(DEALER, partyId))?.displayName ?? ''
  const match: CandidateMatch = { partyId, listId: 'demo-list', listVersionHash: version, listEntryRef: REFERENCE, listEntryHash: entryHash, score: 0.84, nameScore: 0.84, band: 'possible', matchedPartyName: name, matchedEntryName: 'Demo Stale Entry', reasons: [] }
  await h.host.store.screenings.insert(DEALER, { partyId, listId: 'demo-list', listVersionHash: version, result: 'possible_match', matches: [match] })
  await new Promise((resolve) => setTimeout(resolve, 5))
}

async function customer(h: Harness): Promise<string> {
  const sale = await dealerSaleForOfficer(h.as('dealer-officer'), { saleId: h.seed.dealer.saleEntityWire })
  return sale.customers[0]?.customerId ?? ''
}

const callsOn = async (h: Harness, partyId: string) => (await h.host.store.matchDecisions.list(DEALER, { partyId })).filter((row) => row.listEntryReference === REFERENCE)

describe('a call is made on the entry the officer read (review of the calls pass)', () => {
  it('a first call on an entry that changed while the review was open is refused, and the match still waits', async () => {
    const h = await seededHarness()
    const officer = h.as('dealer-officer')
    const partyId = await customer(h)
    await screen(h, partyId, V1, ENTRY_A)
    const opened = await matchForReview(officer, { partyId, listEntryReference: REFERENCE })
    expect(opened.listEntryHash).toBe(ENTRY_A)

    await screen(h, partyId, V2, ENTRY_B)
    expect(await code(recordMatchDecision(officer, { partyId, listEntryReference: REFERENCE, listEntryHash: opened.listEntryHash, decision: 'false_positive', reason: 'Demo: read on the earlier entry.' }))).toBe('conflict')
    expect(await callsOn(h, partyId)).toEqual([])
    const row = (await matchesForOfficer(officer)).waiting.find((item) => item.partyId === partyId && item.listEntryReference === REFERENCE)
    expect(row?.standing.state).toBe('none')
  })

  it('a form sent again from before the change does not clear "Needs a new call"; the review of the changed entry does', async () => {
    const h = await seededHarness()
    const officer = h.as('dealer-officer')
    const partyId = await customer(h)
    await screen(h, partyId, V1, ENTRY_A)
    const first = { partyId, listEntryReference: REFERENCE, listEntryHash: ENTRY_A, decision: 'false_positive' as const, reason: 'Demo: another date of birth.' }
    expect(await code(recordMatchDecision(officer, first))).toBe('ok')
    await screen(h, partyId, V2, ENTRY_B)

    /* The same post again, from the tab opened on the earlier entry. */
    expect(await code(recordMatchDecision(officer, first))).toBe('conflict')
    expect(await callsOn(h, partyId)).toHaveLength(1)
    const waiting = (await matchesForOfficer(officer)).waiting.find((item) => item.partyId === partyId && item.listEntryReference === REFERENCE)
    expect(waiting?.standing.state).toBe('needs_new_call')

    /* Made on the review of the changed entry, the new call stands and the earlier one stays on record. */
    const reread = await matchForReview(officer, { partyId, listEntryReference: REFERENCE })
    expect(await code(recordMatchDecision(officer, { ...first, listEntryHash: reread.listEntryHash, reason: 'Demo: the amended entry names another country.' }))).toBe('ok')
    expect(await callsOn(h, partyId)).toHaveLength(2)
    const decided = (await matchesForOfficer(officer)).decided.find((item) => item.partyId === partyId && item.listEntryReference === REFERENCE)
    expect(decided?.standing.state).toBe('in_force')
  })

  it('the review page sends the entry hash it showed, on the console and the desk', () => {
    const src = path.resolve(import.meta.dirname, '../..')
    const read = (file: string) => fs.readFileSync(path.join(src, file), 'utf8')
    expect(read('components/console/screens/MatchScreen.tsx')).toMatch(/recordMatchDecision\.bind\(null, match\.partyId, match\.listEntryReference, match\.deal\?\.dealId \?\? null, match\.listEntryHash\)/)
    for (const file of ['app/console/(main)/matches/actions.ts', 'app/desk/console/actions.ts']) expect(read(file), file).toMatch(/listEntryHash: string, values: FormValues\)[\s\S]*?listEntryHash,/)
    expect(read('components/console/scope.ts')).toContain('recordMatchDecision: (partyId: string, listEntryReference: string, dealId: string | null, listEntryHash: string, values: FormValues) => Result')
  })
})
