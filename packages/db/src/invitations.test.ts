/**
 * Team invitations in the database (app.invitations,
 * 20261210260000_team_invitations_and_org_states.sql) through
 * createPostgresInvitations: the seat lock under invitations sent at the same
 * moment, one pending invitation per address, one close of two at once, and
 * the seat freed by a withdrawal. On PGlite with every migration, and on a
 * real server (separate connections, real concurrency) when
 * IDENTLAYER_TEST_DATABASE_URL is set.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { invitationEmailHash, invitationExpiry, invitationTokenHash, type InvitationsPort, type NewInvitation, type Store } from '@identlayer/core'
import { createPostgresInvitations } from './invitations'
import { createPostgresStore } from './postgres-store'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

const ORG = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f'
const OWNER = '4d5e6f7a-8b9c-4d0e-8f1a-2b3c4d5e6f7a'
const AGENT = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b'

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    let store: Store
    let port: InvitationsPort
    const now = new Date()
    const input = (n: number, over: Partial<NewInvitation> = {}): NewInvitation => ({
      orgId: ORG,
      emailHash: invitationEmailHash(`demo.person${String(n)}@demo.invalid`),
      role: 'agent',
      tokenHash: invitationTokenHash(`token-${String(n)}-${String(Math.random())}`),
      invitedBy: OWNER,
      seatLimit: null,
      expiresAt: invitationExpiry(now),
      ...over,
    })

    beforeEach(async () => {
      db = await open()
      store = createPostgresStore(db.client)
      for (const user of [OWNER, AGENT]) await db.superuser(`insert into auth.users (id) values ($1::uuid)`, [user])
      await store.organisations.insert({ id: ORG, type: 'brokerage', name: 'Demo Invite Realty', slug: 'demo-invite-realty', tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
      await store.memberships.insert(ORG, { userId: OWNER, role: 'owner', mfaRequired: true })
      port = createPostgresInvitations(() => db.client)
    })

    afterEach(async () => {
      await db.close()
    })

    it('never lets invitations sent at once take more seats than are left', async () => {
      /* One member, a limit of three: two seats left, six invitations at once. */
      const results = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => port.create(input(n, { seatLimit: 3 }), now)))
      expect(results.filter((item) => item.result === 'created')).toHaveLength(2)
      expect(results.filter((item) => item.result === 'seats_full')).toHaveLength(4)
      expect((await port.list(ORG)).filter((row) => row.status === 'pending')).toHaveLength(2)
    })

    it('frees the seat when an invitation is withdrawn, and keeps one pending invitation per address', async () => {
      const first = await port.create(input(1, { seatLimit: 2 }), now)
      if (first.result !== 'created') throw new Error(first.result)
      expect((await port.create(input(2, { seatLimit: 2 }), now)).result).toBe('seats_full')
      expect((await port.create(input(1), now)).result).toBe('already_invited')
      expect(await port.close(ORG, first.invitation.id, { status: 'withdrawn', by: OWNER, at: now })).toBe('closed')
      expect((await port.create(input(2, { seatLimit: 2 }), now)).result).toBe('created')
      const withdrawn = (await port.list(ORG)).find((row) => row.id === first.invitation.id)
      expect(withdrawn?.status).toBe('withdrawn')
      expect(withdrawn?.closedAt).not.toBeNull()
    })

    it('closes one of two acceptances at once, and finds the invitation by its token hash only', async () => {
      const tokenHash = invitationTokenHash('the-one-token')
      const made = await port.create(input(1, { tokenHash }), now)
      if (made.result !== 'created') throw new Error(made.result)
      const closes = await Promise.all([1, 2].map(() => port.close(ORG, made.invitation.id, { status: 'accepted', by: AGENT, at: now })))
      expect([...closes].sort()).toEqual(['closed', 'not_pending'])
      expect((await port.byTokenHash(tokenHash))?.status).toBe('accepted')
      expect(await port.byTokenHash(invitationTokenHash('another-token'))).toBeNull()
      expect(await port.close(ORG, made.invitation.id, { status: 'withdrawn', by: OWNER, at: now })).toBe('not_pending')
    })

    it('refuses an acceptance after the invitation ends, and marks it expired on the next invitation', async () => {
      const made = await port.create(input(1, { expiresAt: new Date(Date.now() + 300).toISOString() }), now)
      if (made.result !== 'created') throw new Error(made.result)
      await new Promise((resolve) => setTimeout(resolve, 400))
      expect(await port.close(ORG, made.invitation.id, { status: 'accepted', by: AGENT, at: new Date() })).toBe('not_pending')
      expect((await port.create(input(1), new Date())).result).toBe('created')
      expect((await port.list(ORG)).map((row) => row.status).sort()).toEqual(['expired', 'pending'])
    })

    it('withdraws, with an event, the invitations of a sender who loses the right to invite or leaves (team polish pass)', async () => {
      const ADMIN = '6f7a8b9c-0d1e-4f2a-8b3c-4d5e6f7a8b9c'
      await db.superuser(`insert into auth.users (id) values ($1::uuid)`, [ADMIN])
      const membership = await store.memberships.insert(ORG, { userId: ADMIN, role: 'admin', mfaRequired: true })
      const theirs = await port.create(input(1, { invitedBy: ADMIN }), now)
      const owners = await port.create(input(2), now)
      if (theirs.result !== 'created' || owners.result !== 'created') throw new Error('not created')
      const withdrawals = async () =>
        (await db.superuser(`select subject_id::text as id, actor from public.events where org_id = $1::uuid and kind = 'member.invitation_withdrawn' order by seq`, [ORG])) as Array<{ id: string; actor: string }>

      /* Admin to owner keeps the right: nothing changes. */
      await store.memberships.update(ORG, membership.id, { role: 'owner' })
      expect((await port.list(ORG)).every((row) => row.status === 'pending')).toBe(true)
      await store.memberships.update(ORG, membership.id, { role: 'agent' })
      const after = await port.list(ORG)
      expect(after.find((row) => row.id === theirs.invitation.id)).toMatchObject({ status: 'withdrawn', closedBy: 'system:database' })
      expect(after.find((row) => row.id === owners.invitation.id)?.status).toBe('pending')
      expect(await withdrawals()).toEqual([{ id: theirs.invitation.id, actor: 'system:database' }])

      /* The owner leaves: theirs go too. */
      const ownerRow = (await store.memberships.list(ORG, { userId: OWNER }))[0]
      if (ownerRow === undefined) throw new Error('no owner')
      await store.memberships.remove(ORG, ownerRow.id)
      expect((await port.list(ORG)).find((row) => row.id === owners.invitation.id)?.status).toBe('withdrawn')
      expect((await withdrawals()).map((row) => row.id)).toEqual([theirs.invitation.id, owners.invitation.id])
      expect(await store.events.verify(ORG)).toMatchObject({ ok: true })
    })

    it('writes one only for a sender who may send it now, and a demotion at the same moment leaves none waiting (review of the team polish pass)', async () => {
      const ADMIN = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d'
      await db.superuser(`insert into auth.users (id) values ($1::uuid)`, [ADMIN])
      const membership = await store.memberships.insert(ORG, { userId: ADMIN, role: 'admin', mfaRequired: true })
      expect((await port.create(input(1, { invitedBy: AGENT }), now)).result).toBe('not_inviter')
      expect((await port.create(input(2, { invitedBy: ADMIN, role: 'admin' }), now)).result).toBe('not_inviter')
      expect((await port.create(input(3, { invitedBy: ADMIN, role: 'viewer' }), now)).result).toBe('created')
      /* The admin sends four while the owner makes them an agent. */
      const [, ...sent] = await Promise.all([
        store.memberships.update(ORG, membership.id, { role: 'agent', mfaRequired: false }),
        ...[4, 5, 6, 7].map((n) => port.create(input(n, { invitedBy: ADMIN }), now)),
      ])
      expect(sent.every((made) => made.result === 'created' || made.result === 'not_inviter')).toBe(true)
      expect((await port.list(ORG)).filter((row) => row.invitedBy === ADMIN && row.status === 'pending')).toEqual([])
    })
  })
}

suite('team invitations (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('team invitations (Postgres server)', () => createServerTestDatabase(serverUrl))
