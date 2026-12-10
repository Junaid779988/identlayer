/**
 * The local store's transaction (localStoreAtomically) and its one waiting
 * officer approval per organisation (writes pass, 10 December 2026).
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { approvedRowId, OFFICER_APPROVAL_EVENT, returnEventKind, waitingOfficerUploads } from './account'
import { createLocalStore, localStoreAtomically } from './local-store'
import type { Caller } from './roles'
import { OfficerApprovalWaitingError, type OfficerApprovalRow, type Store } from './store'

const ORG = 'org-demo-writes'
const owner: Caller = { userId: 'user-demo-owner', orgId: ORG, role: 'owner', orgType: 'brokerage' }

const upload = (userId = 'user-demo-officer') => ({ userId, kind: 'officer' as const, outsourced: false, moetApprovalReference: 'DEMO-MOET-1201', documentPath: `uploads/${ORG}/officer/demo.pdf`, approvedAt: null })

const event = (kind: string, subjectId: string) => ({ subjectType: 'officer_approval', subjectId, kind, actor: 'system:test', summary: 'Demo event', payloadHash: 'a'.repeat(64), officerOnly: false })

async function store(path?: string): Promise<{ store: Store; atomically: NonNullable<ReturnType<typeof localStoreAtomically>> }> {
  const made = await createLocalStore(path === undefined ? {} : { path })
  await made.organisations.insert({ id: ORG, type: 'brokerage', name: 'Demo Writes Realty', slug: 'demo-writes', tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
  await made.memberships.insert(ORG, { userId: owner.userId, role: 'owner', mfaRequired: true })
  const atomically = localStoreAtomically(made)
  if (atomically === null) throw new Error('The local store has no transaction')
  return { store: made, atomically }
}

describe('local store transactions', () => {
  it('keeps every write of a transaction that succeeds', async () => {
    const { store: local, atomically } = await store()
    await atomically(async () => {
      await local.parties.insert(ORG, { kind: 'individual', fullName: 'Demo Kept Party' } as never)
      await local.events.append(ORG, event('party.created', 'party-demo'))
    })
    expect(await local.parties.list(ORG)).toHaveLength(1)
    expect((await local.events.verify(ORG)).ok).toBe(true)
  })

  it('takes back every row and event when the transaction fails', async () => {
    const { store: local, atomically } = await store()
    const eventsBefore = (await local.events.list(owner, ORG)).length
    await expect(
      atomically(async () => {
        const membership = await local.memberships.insert(ORG, { userId: 'user-demo-second', role: 'officer', mfaRequired: true })
        await local.memberships.update(ORG, membership.id, { mfaRequired: false })
        await local.organisations.update(ORG, { name: 'Demo Renamed Realty' })
        await local.events.append(ORG, event('membership.added', membership.id))
        throw new Error('Demo fault after the writes')
      }),
    ).rejects.toThrow('Demo fault after the writes')
    expect((await local.memberships.list(ORG)).map((row) => row.userId)).toEqual([owner.userId])
    expect((await local.organisations.get(ORG))?.name).toBe('Demo Writes Realty')
    expect((await local.events.list(owner, ORG)).length).toBe(eventsBefore)
    expect((await local.events.verify(ORG)).ok).toBe(true)
  })

  it('makes a write from outside wait until the transaction ends, so a rollback takes back only its own writes', async () => {
    const { store: local, atomically } = await store()
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const failing = atomically(async () => {
      await local.memberships.insert(ORG, { userId: 'user-demo-inside', role: 'agent', mfaRequired: false })
      await gate
      throw new Error('Demo fault inside')
    }).catch((error: unknown) => (error as Error).message)
    /* Started while the transaction is open: it waits. */
    const outside = local.memberships.insert(ORG, { userId: 'user-demo-outside', role: 'agent', mfaRequired: false })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect((await local.memberships.list(ORG)).map((row) => row.userId)).not.toContain('user-demo-outside')
    release()
    expect(await failing).toBe('Demo fault inside')
    await outside
    expect((await local.memberships.list(ORG)).map((row) => row.userId).sort()).toEqual([owner.userId, 'user-demo-outside'].sort())
  })

  it('runs two transactions one after the other and joins a nested one to the outer', async () => {
    const { store: local, atomically } = await store()
    const order: string[] = []
    await Promise.all([
      atomically(async () => {
        order.push('first start')
        await atomically(async () => local.memberships.insert(ORG, { userId: 'user-demo-a', role: 'agent', mfaRequired: false }))
        await new Promise((resolve) => setTimeout(resolve, 10))
        order.push('first end')
      }),
      atomically(async () => {
        order.push('second start')
        await local.memberships.insert(ORG, { userId: 'user-demo-b', role: 'agent', mfaRequired: false })
        order.push('second end')
      }),
    ])
    expect(order).toEqual(['first start', 'first end', 'second start', 'second end'])
    expect(await local.memberships.list(ORG)).toHaveLength(3)
  })

  it('writes the file once, at the commit, and not at all after a rollback', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'identlayer-local-tx-'))
    try {
      const path = join(dir, 'local.json')
      const { store: local, atomically } = await store(path)
      const before = await readFile(path, 'utf8')
      await atomically(async () => {
        await local.memberships.insert(ORG, { userId: 'user-demo-gone', role: 'agent', mfaRequired: false })
        expect(await readFile(path, 'utf8')).toBe(before)
        throw new Error('Demo fault')
      }).catch(() => undefined)
      expect(await readFile(path, 'utf8')).toBe(before)
      await atomically(async () => local.memberships.insert(ORG, { userId: 'user-demo-kept', role: 'agent', mfaRequired: false }))
      const reopened = await createLocalStore({ path })
      expect((await reopened.memberships.list(ORG)).map((row) => row.userId).sort()).toEqual([owner.userId, 'user-demo-kept'].sort())
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('is null for a store that is not the local store', () => {
    expect(localStoreAtomically({} as Store)).toBeNull()
  })
})

describe('one waiting officer approval per organisation', () => {
  it('refuses a second upload while the first waits, and two uploads at the same moment give one', async () => {
    const { store: local } = await store()
    const outcomes = await Promise.allSettled(Array.from({ length: 6 }, (_, index) => local.officerApprovals.append(ORG, upload(`user-demo-officer-${String(index)}`))))
    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1)
    for (const outcome of outcomes) if (outcome.status === 'rejected') expect(outcome.reason).toBeInstanceOf(OfficerApprovalWaitingError)
    expect(await local.officerApprovals.list(ORG)).toHaveLength(1)
  })

  it('takes a new upload once the waiting one is accepted or returned', async () => {
    const { store: local } = await store()
    const first = await local.officerApprovals.append(ORG, upload())
    await local.officerApprovals.append(ORG, { ...upload(), id: approvedRowId(first.id), approvedAt: '2026-12-10T09:00:00.000Z' })
    const second = await local.officerApprovals.append(ORG, upload())
    await expect(local.officerApprovals.append(ORG, upload())).rejects.toThrow(OfficerApprovalWaitingError)
    await local.events.append(ORG, event(returnEventKind('unreadable'), second.id))
    await local.officerApprovals.append(ORG, upload())
    /* A deputy's upload is not the officer's and is not held by it. */
    await local.officerApprovals.append(ORG, { ...upload('user-demo-deputy'), kind: 'deputy' })
    expect(await local.officerApprovals.list(ORG)).toHaveLength(5)
  })

  it('waitingOfficerUploads leaves out accepted and returned uploads and deputies', () => {
    const row = (id: string, extra: Partial<OfficerApprovalRow> = {}): OfficerApprovalRow => ({ id, orgId: ORG, createdAt: '2026-12-10T09:00:00.000Z', ...upload(), ...extra })
    const rows = [row('u1'), row(approvedRowId('u1'), { approvedAt: '2026-12-10T10:00:00.000Z' }), row('u2'), row('u3'), row('d1', { kind: 'deputy' })]
    expect(waitingOfficerUploads(rows, new Set(['u2'])).map((item) => item.id)).toEqual(['u3'])
    expect(OFFICER_APPROVAL_EVENT.returnedPrefix).toBe('officer_approval.returned.')
  })
})
