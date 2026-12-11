import { describe, expect, it } from 'vitest'
import { createLocalStore } from './local-store'
import { maskOfficerMaterial } from './officer-mask'
import type { Caller } from './roles'
import { OrgAccessError } from './scoped-store'
import type { Store } from './store'

const ORG = 'org-brokerage'
const officer: Caller = { userId: 'user-officer', orgId: ORG, role: 'officer', orgType: 'brokerage' }

async function seeded(): Promise<{ store: Store; ids: Record<string, string> }> {
  let tick = 0
  const store = await createLocalStore({ now: () => new Date(Date.parse('2026-12-09T09:00:00.000Z') + tick++ * 1000) })
  await store.memberships.insert(ORG, { userId: officer.userId, role: 'officer', mfaRequired: true })
  await store.officerApprovals.append(ORG, { userId: officer.userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-APPROVAL', documentPath: null, approvedAt: '2026-12-01T00:00:00.000Z' })
  await store.deals.insert(ORG, {
    id: 'deal-1', sector: 'real_estate', type: 'sale', emirate: null, community: null, unit: null,
    permitOrTitleReference: null, tenure: 'unknown', priceAed: null, status: 'open', agentUserId: null,
  })
  const screening = await store.screenings.insert(ORG, {
    partyId: 'party-1', listId: 'demo-list', listVersionHash: 'h', result: 'partial_match',
    matches: [{ reference: 'DEMO-L-1', name: 'Demo Listed Person', score: 0.9 }] as never,
  })
  await store.matchDecisions.append(ORG, {
    partyId: 'party-1', listEntryReference: 'DEMO-L-1', screeningId: screening.id, decision: 'false_positive' as never,
    reason: 'Different date of birth', decidedBy: officer.userId, decidedAt: '2026-12-09T09:00:00.000Z', listEntryHash: null,
  })
  const funds = await store.sourceOfFunds.insert(ORG, { partyId: 'party-1', dealId: 'deal-1', kind: 'funds', sourceType: 'salary', description: 'Demo salary', documentPaths: [], verifiedBy: null, verifiedAt: null })
  const wealth = await store.sourceOfFunds.insert(ORG, { partyId: 'party-1', dealId: null, kind: 'wealth', sourceType: 'business', description: 'Demo business sale', documentPaths: [], verifiedBy: null, verifiedAt: null })
  await store.riskAssessments.append(ORG, { subjectType: 'party', subjectId: 'party-1', score: 80, rating: 'high', factors: [], engineVersion: '1', packVersion: '1' })
  await store.enhancedChecks.insert(ORG, { subjectType: 'party', subjectId: 'party-1', measure: 'senior_approval', finding: 'Demo finding', recordedBy: officer.userId })
  await store.legalHolds.insert(ORG, { subjectType: 'party', subjectId: 'party-1', reason: 'Demo hold', placedBy: officer.userId, releasedAt: null })
  const exit = await store.decisions.append(officer, ORG, { subjectType: 'deal', subjectId: 'deal-1', decision: 'exit_relationship', reason: 'Suspicion on record' })
  const enhanced = await store.decisions.append(officer, ORG, { subjectType: 'deal', subjectId: 'deal-1', decision: 'proceed_after_enhanced_checks', reason: 'High rating, checks done' })
  return { store, ids: { screening: screening.id, funds: funds.id, wealth: wealth.id, exit: exit.id, enhanced: enhanced.id } }
}

describe('maskOfficerMaterial', () => {
  it('shows a screening as completed with no matches, on get, list, insert and update', async () => {
    const { store, ids } = await seeded()
    const masked = maskOfficerMaterial(store)
    expect(await masked.screenings.get(ORG, ids['screening']!)).toMatchObject({ result: 'completed', matches: [] })
    expect((await masked.screenings.list(ORG)).every((row) => row.result === 'completed' && row.matches.length === 0)).toBe(true)
    const inserted = await masked.screenings.insert(ORG, { partyId: 'party-2', listId: 'l', listVersionHash: 'h', result: 'match', matches: [{ reference: 'DEMO-L-2' }] as never })
    expect(inserted).toMatchObject({ result: 'completed', matches: [] })
    expect((await store.screenings.get(ORG, inserted.id))?.result).toBe('match')
    expect(await masked.screenings.update(ORG, inserted.id, { result: 'partial_match' })).toMatchObject({ result: 'completed', matches: [] })
    expect(await masked.screenings.get(ORG, 'nope')).toBeNull()
  })

  it('reads match decisions, risk assessments, enhanced checks and legal holds as empty', async () => {
    const { store } = await seeded()
    const masked = maskOfficerMaterial(store)
    expect(await masked.matchDecisions.list(ORG)).toEqual([])
    expect(await masked.riskAssessments.list(ORG)).toEqual([])
    expect(await masked.enhancedChecks.list(ORG)).toEqual([])
    expect(await masked.legalHolds.list(ORG)).toEqual([])
    const [decision] = await store.matchDecisions.list(ORG)
    expect(await masked.matchDecisions.get(ORG, decision!.id)).toBeNull()
  })

  it('refuses writes to risk assessments, enhanced checks and legal holds, and still lets a match decision be appended', async () => {
    const { store } = await seeded()
    const masked = maskOfficerMaterial(store)
    await expect(masked.riskAssessments.append(ORG, { subjectType: 'party', subjectId: 'p', score: 1, rating: 'low', factors: [], engineVersion: '1', packVersion: '1' })).rejects.toBeInstanceOf(OrgAccessError)
    await expect(masked.enhancedChecks.insert(ORG, { subjectType: 'party', subjectId: 'p', measure: 'm', finding: 'f', recordedBy: 'u' })).rejects.toBeInstanceOf(OrgAccessError)
    await expect(masked.legalHolds.insert(ORG, { subjectType: 'party', subjectId: 'p', reason: 'r', placedBy: 'u', releasedAt: null })).rejects.toBeInstanceOf(OrgAccessError)
    const [hold] = await store.legalHolds.list(ORG)
    await expect(masked.legalHolds.update(ORG, hold!.id, { releasedAt: 'now' })).rejects.toBeInstanceOf(OrgAccessError)
    await expect(masked.enhancedChecks.remove(ORG, 'x')).rejects.toBeInstanceOf(OrgAccessError)
    const before = (await store.matchDecisions.list(ORG)).length
    await masked.matchDecisions.append(ORG, { partyId: 'party-1', listEntryReference: 'DEMO-L-3', screeningId: null, decision: 'false_positive' as never, reason: 'r', decidedBy: officer.userId, decidedAt: '2026-12-09T09:00:00.000Z', listEntryHash: null })
    expect((await store.matchDecisions.list(ORG)).length).toBe(before + 1)
  })

  it('hides source of wealth and keeps source of funds', async () => {
    const { store, ids } = await seeded()
    const masked = maskOfficerMaterial(store)
    expect((await masked.sourceOfFunds.list(ORG)).map((row) => row.kind)).toEqual(['funds'])
    expect(await masked.sourceOfFunds.get(ORG, ids['wealth']!)).toBeNull()
    expect(await masked.sourceOfFunds.get(ORG, ids['funds']!)).toMatchObject({ kind: 'funds' })
  })

  it('shows which way a decision went, never why, and never which kind', async () => {
    const { store, ids } = await seeded()
    const masked = maskOfficerMaterial(store)
    expect(await masked.decisions.get(ORG, ids['exit']!)).toMatchObject({ decision: 'decline', reason: '' })
    expect(await masked.decisions.get(ORG, ids['enhanced']!)).toMatchObject({ decision: 'proceed', reason: '' })
    expect((await masked.decisions.list(ORG)).map((row) => [row.decision, row.reason])).toEqual([['decline', ''], ['proceed', '']])
    expect((await store.decisions.get(ORG, ids['exit']!))?.reason).toBe('Suspicion on record')
  })

  it('passes every other collection through unchanged', async () => {
    const { store } = await seeded()
    const masked = maskOfficerMaterial(store)
    for (const name of ['deals', 'parties', 'events', 'reports', 'payments', 'shares'] as const) expect(masked[name]).toBe(store[name])
    /* Files and the access log are wrapped only to hide inspection packs (inspection.test.ts); every other row passes through. */
    expect(await masked.files.list(ORG)).toEqual(await store.files.list(ORG))
    expect(await masked.accessLog.list(ORG)).toEqual(await store.accessLog.list(ORG))
  })
})
