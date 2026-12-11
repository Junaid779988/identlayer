/**
 * The local store keeps an officer's hold off the status, as the database
 * does (supabase/migrations/20261210200000_hold_kept_from_status.sql and
 * packages/db status-holds tests). Hardening, 10 December 2026.
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createLocalStore, LOCAL_STORE_VERSION, localStoreAtomically } from './local-store'
import type { Caller } from './roles'
import { OrgAccessError, scopeStoreToCaller } from './scoped-store'
import { localStatusHolds, statusNeedsDecision, StatusNeedsDecisionError } from './status-holds'
import { scopeStoreToEmergencyAccess } from './emergency-access'
import type { Store } from './store'

const ORG = 'org-hold-a'
const OTHER = 'org-hold-b'
const MANAGED = 'org-hold-managed'
const who = (userId: string, orgId: string, role: Caller['role'], orgType: Caller['orgType'] = 'brokerage'): Caller => ({ userId, orgId, role, orgType })
const officer = who('hold-officer', ORG, 'officer')
const owner = who('hold-owner', ORG, 'owner')
const admin = who('hold-admin', ORG, 'admin')
const viewer = who('hold-viewer', ORG, 'viewer')
const agent = who('hold-agent', ORG, 'agent')
const outsider = who('hold-outsider', OTHER, 'officer')
const namedManaged = who('hold-managed-named', MANAGED, 'officer', 'managed_service')
const assignedManaged = who('hold-managed-assigned', MANAGED, 'deputy_officer', 'managed_service')

const party = { id: 'party-hold', kind: 'individual' as const, displayName: 'Demo Held Buyer', residenceCountry: null, nationalityCountry: null, sumsubApplicantId: null, riskRating: null, status: 'approved' }
const deal = { id: 'deal-hold', sector: 'real_estate', type: 'sale' as const, emirate: null, community: null, unit: 'Demo 1', permitOrTitleReference: null, tenure: 'freehold' as const, priceAed: 1, status: 'in_progress', agentUserId: 'hold-agent' }

async function world(path?: string): Promise<Store> {
  const store = await createLocalStore(path === undefined ? {} : { path })
  for (const [id, type] of [[ORG, 'brokerage'], [OTHER, 'brokerage'], [MANAGED, 'managed_service']] as const) {
    await store.organisations.insert({ id, type, name: `Demo ${id}`, slug: id, tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
  }
  for (const caller of [officer, owner, admin, viewer, agent, outsider, namedManaged, assignedManaged]) {
    await store.memberships.insert(caller.orgId, { userId: caller.userId, role: caller.role, mfaRequired: true })
  }
  await store.managedAssignments.insert(MANAGED, { clientOrgId: ORG, userId: namedManaged.userId, namedAsOfficer: true })
  await store.managedAssignments.insert(MANAGED, { clientOrgId: ORG, userId: assignedManaged.userId, namedAsOfficer: false })
  /* The accepted officer approval names the brokerage's officer: core decidersOf (writes pass). */
  await store.officerApprovals.append(ORG, { userId: officer.userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-APPROVAL', documentPath: null, approvedAt: '2026-12-01T00:00:00.000Z' })
  /* The party reaches its outcome the way the database allows it: a proceed decision first (app.status_needs_decision). */
  await store.parties.insert(ORG, { ...party, status: 'submitted' })
  await store.decisions.append(officer, ORG, { subjectType: 'party', subjectId: party.id, decision: 'proceed', reason: 'Demo reason for the hold tests' })
  await store.parties.update(ORG, party.id, { status: party.status })
  await store.deals.insert(ORG, deal)
  return store
}

describe('local store: a hold is kept off the status (hardening)', () => {
  it('stores a hold apart, keeps the visible word, and turns an outcome into with_compliance', async () => {
    const store = await world()
    const holds = localStatusHolds(store)
    expect(holds).not.toBeNull()
    await scopeStoreToCaller(store, officer).parties.update(ORG, party.id, { status: 'on_hold' })
    await scopeStoreToCaller(store, officer).deals.update(ORG, deal.id, { status: 'on_hold' })
    expect((await holds?.stored.parties.get(ORG, party.id))?.status).toBe('with_compliance')
    expect((await holds?.stored.deals.get(ORG, deal.id))?.status).toBe('in_progress')
    expect((await holds?.list(ORG))?.map((row) => row.subjectType).sort()).toEqual(['deal', 'party'])
    /* The server's view (the bare store) reads the hold, and so does a filter on it. */
    expect((await store.parties.get(ORG, party.id))?.status).toBe('on_hold')
    expect((await store.deals.list(ORG, { status: 'on_hold' })).map((row) => row.id)).toEqual([deal.id])
  })

  it('shows on_hold only to those who read decisions, and the stored word to everyone else, filters included', async () => {
    const store = await world()
    await scopeStoreToCaller(store, officer).deals.update(ORG, deal.id, { status: 'on_hold' })
    for (const reader of [officer, owner, admin, viewer, namedManaged, assignedManaged]) {
      expect((await scopeStoreToCaller(store, reader).deals.get(ORG, deal.id))?.status, reader.userId).toBe('on_hold')
    }
    const asAgent = scopeStoreToCaller(store, agent)
    expect((await asAgent.deals.get(ORG, deal.id))?.status).toBe('in_progress')
    expect((await asAgent.deals.list(ORG)).map((row) => row.status)).toEqual(['in_progress'])
    expect(await asAgent.deals.list(ORG, { status: 'on_hold' })).toEqual([])
    expect((await asAgent.deals.list(ORG, { status: 'in_progress' })).map((row) => row.id)).toEqual([deal.id])
    expect(await scopeStoreToCaller(store, outsider).deals.get(ORG, deal.id)).toBeNull()
  })

  it('lets only someone who may decide place a hold, with a refusal that says nothing about holds', async () => {
    const store = await world()
    /* The desk names namedManaged, but until an accepted approval names them they do not decide (core decidersOf, writes pass). */
    for (const caller of [agent, admin, owner, assignedManaged, namedManaged]) {
      await expect(scopeStoreToCaller(store, caller).deals.update(ORG, deal.id, { status: 'on_hold' }), caller.userId).rejects.toBeInstanceOf(OrgAccessError)
      await expect(scopeStoreToCaller(store, caller).parties.insert(ORG, { ...party, id: `party-${caller.userId}`, status: 'on_hold' })).rejects.toBeInstanceOf(OrgAccessError)
    }
    expect(await localStatusHolds(store)?.list(ORG)).toEqual([])
    await store.officerApprovals.append(ORG, { userId: namedManaged.userId, kind: 'officer', outsourced: true, moetApprovalReference: 'DEMO-APPROVAL-DESK', documentPath: null, approvedAt: '2026-12-02T00:00:00.000Z' })
    await scopeStoreToCaller(store, namedManaged).deals.update(ORG, deal.id, { status: 'on_hold' })
    expect(await localStatusHolds(store)?.list(ORG)).toHaveLength(1)
    /* A second hold refused for an agent the same way: the answer does not tell them one exists. */
    await expect(scopeStoreToCaller(store, agent).deals.update(ORG, deal.id, { status: 'on_hold' })).rejects.toBeInstanceOf(OrgAccessError)
  })

  it('an agent who writes a new word keeps the hold; an officer or the server ends it', async () => {
    const store = await world()
    const holds = localStatusHolds(store)
    await scopeStoreToCaller(store, officer).deals.update(ORG, deal.id, { status: 'on_hold' })
    const written = await scopeStoreToCaller(store, agent).deals.update(ORG, deal.id, { status: 'documents_requested' })
    expect(written.status).toBe('documents_requested')
    expect(await holds?.list(ORG)).toHaveLength(1)
    expect((await scopeStoreToCaller(store, officer).deals.get(ORG, deal.id))?.status).toBe('on_hold')
    /* An admin reads holds but may not decide: the write keeps the hold and they read it back as held. */
    expect((await scopeStoreToCaller(store, admin).deals.update(ORG, deal.id, { unit: 'Demo 2' })).status).toBe('on_hold')
    await scopeStoreToCaller(store, officer).deals.update(ORG, deal.id, { status: 'in_progress' })
    expect(await holds?.list(ORG)).toEqual([])
    await store.deals.update(ORG, deal.id, { status: 'on_hold' })
    await store.deals.update(ORG, deal.id, { status: 'in_progress' })
    expect(await holds?.list(ORG)).toEqual([])
  })

  it('never lets a held deal or party be removed, by an agent or by the server, so the hold cannot be dropped with it (review)', async () => {
    const store = await world()
    const holds = localStatusHolds(store)
    await scopeStoreToCaller(store, officer).deals.update(ORG, deal.id, { status: 'on_hold' })
    await scopeStoreToCaller(store, officer).parties.update(ORG, party.id, { status: 'on_hold' })
    /* The database refuses a delete of a record with evidence (app.reject_delete_with_evidence), and a hold always comes with a decision. */
    await expect(scopeStoreToCaller(store, agent).deals.remove(ORG, deal.id)).rejects.toBeInstanceOf(OrgAccessError)
    await expect(store.deals.remove(ORG, deal.id)).rejects.toThrow()
    await expect(store.parties.remove(ORG, party.id)).rejects.toThrow()
    expect(await holds?.list(ORG)).toHaveLength(2)
    expect((await scopeStoreToCaller(store, officer).deals.get(ORG, deal.id))?.status).toBe('on_hold')
    /* A record with no hold: the agent is refused in the same way (the refusal tells them nothing), the server removes it. */
    await store.deals.insert(ORG, { ...deal, id: 'deal-not-held' })
    await expect(scopeStoreToCaller(store, agent).deals.remove(ORG, 'deal-not-held')).rejects.toBeInstanceOf(OrgAccessError)
    await store.deals.remove(ORG, 'deal-not-held')
    expect(await store.deals.get(ORG, 'deal-not-held')).toBeNull()
  })

  it('refuses exited from someone who may not decide, as the database does', async () => {
    const store = await world()
    await expect(scopeStoreToCaller(store, agent).deals.update(ORG, deal.id, { status: 'exited' })).rejects.toBeInstanceOf(OrgAccessError)
    /* The officer's exit follows their recorded decision, as app.status_needs_decision requires. */
    await store.decisions.append(officer, ORG, { subjectType: 'deal', subjectId: deal.id, decision: 'exit_relationship', reason: 'Demo reason to exit' })
    expect((await scopeStoreToCaller(store, officer).deals.update(ORG, deal.id, { status: 'exited' })).status).toBe('exited')
  })

  it('applies app.status_needs_decision to every writer, the server included (console pass)', async () => {
    const store = await world()
    const server = store.deals
    /* No decision: an outcome word is refused on insert and on update, whoever writes it. */
    await expect(server.insert(ORG, { ...deal, id: 'deal-hold-new', status: 'cleared' })).rejects.toBeInstanceOf(StatusNeedsDecisionError)
    await expect(server.update(ORG, deal.id, { status: 'approved' })).rejects.toBeInstanceOf(StatusNeedsDecisionError)
    await expect(scopeStoreToCaller(store, officer).deals.update(ORG, deal.id, { status: 'declined' })).rejects.toBeInstanceOf(StatusNeedsDecisionError)
    /* A word that is not an outcome moves freely. */
    expect((await server.update(ORG, deal.id, { status: 'with_compliance' })).status).toBe('with_compliance')
    /* After a decline only declined may be written, by anyone, until another decision. */
    await store.decisions.append(officer, ORG, { subjectType: 'deal', subjectId: deal.id, decision: 'decline', reason: 'Demo reason to decline' })
    expect((await server.update(ORG, deal.id, { status: 'declined' })).status).toBe('declined')
    const agentWords = await expect(scopeStoreToCaller(store, agent).deals.update(ORG, deal.id, { status: 'in_progress' })).rejects
    await agentWords.toBeInstanceOf(StatusNeedsDecisionError)
    await agentWords.toThrow('The status changes only when an officer records another decision')
    await expect(server.update(ORG, deal.id, { status: 'cleared' })).rejects.toBeInstanceOf(StatusNeedsDecisionError)
    /* Writing the same word again is not a change, as new.status = old.status skips the trigger. */
    expect((await server.update(ORG, deal.id, { status: 'declined' })).status).toBe('declined')
    /* After an exit: exited or declined, nothing else. The message is the decline's, word for word. */
    await store.decisions.append(officer, ORG, { subjectType: 'deal', subjectId: deal.id, decision: 'exit_relationship', reason: 'Demo reason to exit' })
    expect((await server.update(ORG, deal.id, { status: 'exited' })).status).toBe('exited')
    await expect(server.update(ORG, deal.id, { status: 'with_compliance' })).rejects.toThrow('The status changes only when an officer records another decision')
    /* A later proceed decision opens the outcome words again; a hold turns the outcome into with_compliance, which is allowed. */
    await store.decisions.append(officer, ORG, { subjectType: 'deal', subjectId: deal.id, decision: 'proceed', reason: 'Demo reason to proceed' })
    expect((await server.update(ORG, deal.id, { status: 'cleared' })).status).toBe('cleared')
    expect((await scopeStoreToCaller(store, officer).deals.update(ORG, deal.id, { status: 'on_hold' })).status).toBe('on_hold')
    expect((await localStatusHolds(store)?.stored.deals.get(ORG, deal.id))?.status).toBe('with_compliance')
    /* The pure rule, as the trigger states it. */
    expect(statusNeedsDecision('approved', 'proceed_after_enhanced_checks')).toBeNull()
    expect(statusNeedsDecision('declined', 'exit_relationship')).toBeNull()
    expect(statusNeedsDecision('exited', 'decline')).not.toBeNull()
    expect(statusNeedsDecision('submitted', 'hold')).toBeNull()
    expect(statusNeedsDecision('cleared', null)).toBe('Status cleared needs a recorded decision that matches it')
  })

  it('shows on_hold to a platform admin reading under a live emergency grant, as Postgres does (console pass)', async () => {
    const store = await world()
    const PLATFORM = 'org-hold-platform'
    const staff = who('hold-platform-admin', PLATFORM, 'admin', 'platform')
    await store.organisations.insert({ id: PLATFORM, type: 'platform', name: 'Demo platform', slug: PLATFORM, tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
    await store.memberships.insert(PLATFORM, { userId: staff.userId, role: 'admin', mfaRequired: true })
    await scopeStoreToCaller(store, officer).deals.update(ORG, deal.id, { status: 'on_hold' })
    const at = new Date()
    await store.emergencyAccess.append(ORG, { platformUserId: staff.userId, reason: 'Demo reason for emergency access', grantedAt: at.toISOString(), expiresAt: new Date(at.getTime() + 60 * 60 * 1000).toISOString() })
    const reader = scopeStoreToEmergencyAccess(store, staff, ORG, { now: () => new Date(at.getTime() + 60_000) })
    /* status_holds_select allows app.can_read_org, which a live grant opens; app.status_as_seen then gives on_hold. */
    expect((await reader.deals.get(ORG, deal.id))?.status).toBe('on_hold')
    expect((await reader.deals.list(ORG, { status: 'on_hold' })).map((row) => row.id)).toEqual([deal.id])
    expect((await reader.parties.get(ORG, party.id))?.status).toBe('approved')
    /* The stored word stays as the agent reads it. */
    expect((await scopeStoreToCaller(store, agent).deals.get(ORG, deal.id))?.status).toBe('in_progress')
  })

  it('takes the hold back with the row when a transaction fails, and keeps it in the file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'identlayer-holds-'))
    try {
      const path = join(dir, 'store.json')
      const store = await world(path)
      const atomically = localStoreAtomically(store)
      await expect(
        atomically?.(async () => {
          await scopeStoreToCaller(store, officer).parties.update(ORG, party.id, { status: 'on_hold' })
          throw new Error('Demo failure')
        }),
      ).rejects.toThrow('Demo failure')
      expect(await localStatusHolds(store)?.list(ORG)).toEqual([])
      expect((await store.parties.get(ORG, party.id))?.status).toBe('approved')
      await scopeStoreToCaller(store, officer).deals.update(ORG, deal.id, { status: 'on_hold' })
      const reopened = await createLocalStore({ path })
      expect((await reopened.deals.get(ORG, deal.id))?.status).toBe('on_hold')
      expect((await scopeStoreToCaller(reopened, agent).deals.get(ORG, deal.id))?.status).toBe('in_progress')
      const raw = JSON.parse(await readFile(path, 'utf8')) as { collections: Record<string, { status?: string }[]> }
      expect(raw.collections['deals']?.every((row) => row.status !== 'on_hold')).toBe(true)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('moves an on_hold status in a file written before holds were kept apart', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'identlayer-holds-'))
    try {
      const path = join(dir, 'store.json')
      const store = await world(path)
      await store.deals.update(ORG, deal.id, { unit: 'Demo 1' })
      const raw = JSON.parse(await readFile(path, 'utf8')) as { version: number; collections: Record<string, Record<string, unknown>[]> }
      expect(raw.version).toBe(LOCAL_STORE_VERSION)
      for (const row of raw.collections['parties'] ?? []) row['status'] = 'on_hold'
      delete raw.collections['statusHolds']
      await writeFile(path, JSON.stringify(raw), 'utf8')
      const reopened = await createLocalStore({ path })
      expect((await scopeStoreToCaller(reopened, agent).parties.get(ORG, party.id))?.status).toBe('with_compliance')
      expect((await scopeStoreToCaller(reopened, officer).parties.get(ORG, party.id))?.status).toBe('on_hold')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
