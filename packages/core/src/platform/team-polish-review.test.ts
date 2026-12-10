/**
 * Review of the team polish pass (10 December 2026). The local store and its
 * signed-in view follow the database:
 *  - memberships through a signed-in person's store follow the policies and
 *    20261210284000_team_polish_review.sql: the owner inserts an officer or
 *    deputy only, never turns one into another role, and an admin changes or
 *    removes agents and viewers only (open question 153);
 *  - an invitation is written only for a sender who may send it in that same
 *    step: the owner, or an admin for an agent or viewer.
 */
import { describe, expect, it } from 'vitest'
import { invitationEmailHash, invitationExpiry, invitationTokenHash, localInvitations, maySendInvitation, type NewInvitation } from './invitations'
import { createLocalStore } from './local-store'
import type { Caller } from './roles'
import { OrgAccessError, scopeStoreToCaller } from './scoped-store'

const ORG = 'org-demo-team-review'
const owner: Caller = { userId: 'user-demo-owner', orgId: ORG, role: 'owner', orgType: 'brokerage' }
const admin: Caller = { userId: 'user-demo-admin', orgId: ORG, role: 'admin', orgType: 'brokerage' }
const NOW = new Date('2026-12-10T09:00:00.000Z')

async function seeded() {
  const store = await createLocalStore({ now: () => NOW })
  await store.memberships.insert(ORG, { userId: owner.userId, role: 'owner', mfaRequired: true })
  const adminRow = await store.memberships.insert(ORG, { userId: admin.userId, role: 'admin', mfaRequired: true })
  const agentRow = await store.memberships.insert(ORG, { userId: 'user-demo-agent', role: 'agent', mfaRequired: false })
  const viewerRow = await store.memberships.insert(ORG, { userId: 'user-demo-viewer', role: 'viewer', mfaRequired: false })
  return { store, adminRow, agentRow, viewerRow }
}

const refused = async (work: Promise<unknown>): Promise<boolean> =>
  work.then(
    () => false,
    (error: unknown) => error instanceof OrgAccessError,
  )

describe('memberships through a signed-in store', () => {
  it('lets the owner name an officer or deputy, and nothing else, and keeps that row an officer role', async () => {
    const { store } = await seeded()
    const asOwner = scopeStoreToCaller(store, owner)
    for (const role of ['admin', 'agent', 'viewer', 'owner'] as const) {
      expect(await refused(asOwner.memberships.insert(ORG, { userId: `user-demo-new-${role}`, role, mfaRequired: true })), role).toBe(true)
    }
    const deputy = await asOwner.memberships.insert(ORG, { userId: 'user-demo-deputy', role: 'deputy_officer', mfaRequired: true })
    for (const role of ['admin', 'agent', 'viewer'] as const) expect(await refused(asOwner.memberships.update(ORG, deputy.id, { role })), role).toBe(true)
    expect((await asOwner.memberships.update(ORG, deputy.id, { role: 'officer' })).role).toBe('officer')
    expect((await store.memberships.get(ORG, deputy.id))?.role).toBe('officer')
  })

  it('lets an admin change and remove agents and viewers only, and insert nobody', async () => {
    const { store, adminRow, agentRow, viewerRow } = await seeded()
    const asAdmin = scopeStoreToCaller(store, admin)
    expect(await refused(asAdmin.memberships.insert(ORG, { userId: 'user-demo-x', role: 'agent', mfaRequired: false }))).toBe(true)
    expect(await refused(asAdmin.memberships.update(ORG, viewerRow.id, { role: 'admin', mfaRequired: true }))).toBe(true)
    expect(await refused(asAdmin.memberships.update(ORG, adminRow.id, { role: 'agent' }))).toBe(true)
    expect((await asAdmin.memberships.update(ORG, agentRow.id, { role: 'viewer' })).role).toBe('viewer')
    const ownerRow = (await store.memberships.list(ORG, { userId: owner.userId }))[0]
    expect(await refused(asAdmin.memberships.remove(ORG, ownerRow?.id ?? ''))).toBe(true)
    await asAdmin.memberships.remove(ORG, viewerRow.id)
    expect(await store.memberships.get(ORG, viewerRow.id)).toBeNull()
  })
})

describe('invitations in the local store', () => {
  const input = (invitedBy: string, role: NewInvitation['role'], n: number): NewInvitation => ({
    orgId: ORG,
    emailHash: invitationEmailHash(`demo.person${String(n)}@demo.invalid`),
    role,
    tokenHash: invitationTokenHash(`demo-token-${String(n)}`),
    invitedBy,
    seatLimit: null,
    expiresAt: invitationExpiry(NOW),
  })

  it('writes one only for a sender who may send it now', async () => {
    const { store, adminRow } = await seeded()
    const port = localInvitations(store)
    if (port === null) throw new Error('no local invitations')
    expect((await port.create(input('user-demo-agent', 'agent', 1), NOW)).result).toBe('not_inviter')
    expect((await port.create(input('user-demo-outsider', 'agent', 2), NOW)).result).toBe('not_inviter')
    expect((await port.create(input(admin.userId, 'admin', 3), NOW)).result).toBe('not_inviter')
    expect((await port.create(input(admin.userId, 'viewer', 4), NOW)).result).toBe('created')
    expect((await port.create(input(owner.userId, 'admin', 5), NOW)).result).toBe('created')
    expect((await port.create(input('system:demo', 'agent', 6), NOW)).result).toBe('created')
    /* Demoted: their next one is refused in the same step that would write it. */
    await store.memberships.update(ORG, adminRow.id, { role: 'agent' })
    expect((await port.create(input(admin.userId, 'agent', 7), NOW)).result).toBe('not_inviter')
    expect((await port.list(ORG)).filter((row) => row.status === 'pending').map((row) => row.invitedBy).sort()).toEqual(['system:demo', owner.userId])
  })

  it('follows the memberships policies for who sends what', () => {
    expect(maySendInvitation('owner', 'admin')).toBe(true)
    expect(maySendInvitation('admin', 'admin')).toBe(false)
    expect(maySendInvitation('admin', 'agent')).toBe(true)
    expect(maySendInvitation('officer', 'agent')).toBe(false)
    expect(maySendInvitation(null, 'viewer')).toBe(false)
  })
})
