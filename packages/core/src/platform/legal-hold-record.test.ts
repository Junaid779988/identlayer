/**
 * Review of the writes pass (11 December 2026). The database keeps a legal
 * hold as evidence: never deleted, placed live, released once as a second
 * step, its placing never rewritten, and the release in the signed-in
 * person's own name (app.legal_holds_guard,
 * supabase/migrations/20261210210000_retention_and_jobs.sql; placed_by =
 * auth.uid() in legal_holds_insert). An event the decider rule guards names
 * the signed-in person (events_insert: actor = auth.uid()). The writes pass
 * sent holds, deciding events and pack files through the decider rule in the local and scoped
 * stores, but left a hold deletable and rewritable there, and let a decider
 * write a hold or a decision event in another person's name.
 */
import { describe, expect, it } from 'vitest'
import { hashCanonical } from './hash'
import { createLocalStore } from './local-store'
import type { Caller } from './roles'
import { OrgAccessError, scopeStoreToCaller } from './scoped-store'
import { LegalHoldRecordError, type Store } from './store'

const ORG = 'org-hold-record'
const who = (userId: string, role: Caller['role']): Caller => ({ userId, orgId: ORG, role, orgType: 'brokerage' })
const officer = who('hold-officer', 'officer')
const deputy = who('hold-deputy', 'deputy_officer')
const other = who('hold-other', 'officer')

async function world(): Promise<Store> {
  const store = await createLocalStore({ now: () => new Date('2026-12-11T08:00:00.000Z') })
  await store.organisations.insert({ id: ORG, type: 'brokerage', name: 'Demo Hold Brokerage', slug: ORG, tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
  for (const caller of [officer, deputy, other]) await store.memberships.insert(ORG, { userId: caller.userId, role: caller.role, mfaRequired: true })
  await store.officerApprovals.append(ORG, { userId: officer.userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-APPROVAL', documentPath: null, approvedAt: '2026-12-01T00:00:00.000Z' })
  return store
}

const live = (placedBy: string) => ({ subjectType: 'party', subjectId: 'party-hold', reason: 'Demo order', placedBy, releasedAt: null })
const release = (releasedBy: string) => ({ releasedAt: '2026-12-11T09:00:00.000Z', releasedBy, releaseReason: 'Demo order lifted' })

describe('a legal hold is kept as evidence in the local store', () => {
  it('is never removed', async () => {
    const store = await world()
    const hold = await store.legalHolds.insert(ORG, live(officer.userId))
    await expect(store.legalHolds.remove(ORG, hold.id)).rejects.toBeInstanceOf(LegalHoldRecordError)
    expect(await store.legalHolds.get(ORG, hold.id)).not.toBeNull()
  })

  it('is placed live, with a reason and the person who placed it', async () => {
    const store = await world()
    await expect(store.legalHolds.insert(ORG, { ...live(officer.userId), releasedAt: '2026-12-11T08:00:00.000Z' })).rejects.toBeInstanceOf(LegalHoldRecordError)
    await expect(store.legalHolds.insert(ORG, { ...live(officer.userId), releasedBy: officer.userId } as never)).rejects.toBeInstanceOf(LegalHoldRecordError)
    expect(await store.legalHolds.list(ORG)).toHaveLength(0)
  })

  it('records only its release, once, with a reason', async () => {
    const store = await world()
    const hold = await store.legalHolds.insert(ORG, live(officer.userId))
    await expect(store.legalHolds.update(ORG, hold.id, { reason: 'Rewritten' })).rejects.toBeInstanceOf(LegalHoldRecordError)
    await expect(store.legalHolds.update(ORG, hold.id, { placedBy: other.userId })).rejects.toBeInstanceOf(LegalHoldRecordError)
    await expect(store.legalHolds.update(ORG, hold.id, { releaseReason: 'No release' })).rejects.toBeInstanceOf(LegalHoldRecordError)
    await expect(store.legalHolds.update(ORG, hold.id, { ...release(officer.userId), releaseReason: '   ' })).rejects.toBeInstanceOf(LegalHoldRecordError)
    const released = await store.legalHolds.update(ORG, hold.id, release(officer.userId))
    expect(released.releasedBy).toBe(officer.userId)
    await expect(store.legalHolds.update(ORG, hold.id, release(deputy.userId))).rejects.toBeInstanceOf(LegalHoldRecordError)
    expect((await store.legalHolds.get(ORG, hold.id))?.releasedBy).toBe(officer.userId)
  })
})

describe('a decider writes guarded rows in their own name only (scoped store)', () => {
  it('places a hold only in their own name, and never removes one', async () => {
    const store = await world()
    const scoped = scopeStoreToCaller(store, deputy)
    await expect(scoped.legalHolds.insert(ORG, live(other.userId))).rejects.toBeInstanceOf(OrgAccessError)
    const hold = await scoped.legalHolds.insert(ORG, live(deputy.userId))
    await expect(scoped.legalHolds.remove(ORG, hold.id)).rejects.toBeInstanceOf(OrgAccessError)
    expect(await store.legalHolds.get(ORG, hold.id)).not.toBeNull()
  })

  it('records the release in the signed-in decider\'s name, whoever the patch names', async () => {
    const store = await world()
    const hold = await scopeStoreToCaller(store, officer).legalHolds.insert(ORG, live(officer.userId))
    const released = await scopeStoreToCaller(store, deputy).legalHolds.update(ORG, hold.id, release(other.userId))
    expect(released.releasedBy).toBe(deputy.userId)
  })

  it('writes a decision event or the pack\'s export event only in their own name', async () => {
    const store = await world()
    const scoped = scopeStoreToCaller(store, deputy)
    const event = (kind: string, actor: string) => ({ subjectType: 'party', subjectId: 'party-hold', kind, actor, summary: 'Demo event', payloadHash: hashCanonical({ kind, actor }), officerOnly: true })
    await expect(scoped.events.append(ORG, event('decision.recorded', other.userId))).rejects.toBeInstanceOf(OrgAccessError)
    await expect(scoped.events.append(ORG, event('inspection.exported', other.userId))).rejects.toBeInstanceOf(OrgAccessError)
    await scoped.events.append(ORG, event('decision.recorded', deputy.userId))
    await scoped.events.append(ORG, event('inspection.exported', deputy.userId))
  })
})
