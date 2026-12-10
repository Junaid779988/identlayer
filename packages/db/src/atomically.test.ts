/**
 * One database transaction around several store writes (integrity pass, 10
 * December 2026). Each store method runs in its own transaction; inside
 * `atomically(client, fn)` they all join one, so a failure in a later step
 * takes the earlier ones back with it. On PGlite, and on a real server when
 * IDENTLAYER_TEST_DATABASE_URL is set.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Store } from '@identlayer/core'
import { id, ORG, owner, seedContractFixture } from './contract'
import { createPostgresStore } from './postgres-store'
import { atomically } from './sql'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    let service: Store
    const person = id('user-atomic-officer')

    beforeEach(async () => {
      db = await open()
      service = createPostgresStore(db.client)
      await seedContractFixture({
        store: service,
        async addUsers(ids) {
          for (const userId of ids) await db.superuser(`insert into auth.users (id) values ($1::uuid) on conflict do nothing`, [userId])
        },
        close: async () => undefined,
      })
      await db.superuser(`insert into auth.users (id) values ($1::uuid) on conflict do nothing`, [person])
    })
    afterEach(async () => {
      await db.close()
    })

    const memberships = async () => (await service.memberships.list(ORG, { userId: person })).length

    it('commits every write together when nothing fails', async () => {
      await atomically(db.client, async () => {
        await service.memberships.insert(ORG, { userId: person, role: 'officer', mfaRequired: true })
        await service.events.append(ORG, { subjectType: 'membership', subjectId: person, kind: 'membership.added', actor: 'system:test', summary: 'Member added', payloadHash: '0'.repeat(64), officerOnly: false })
      })
      expect(await memberships()).toBe(1)
    })

    it('takes every earlier write back when a later one fails, events included', async () => {
      const before = (await service.events.list(owner, ORG)).length
      await expect(
        atomically(db.client, async () => {
          await service.memberships.insert(ORG, { userId: person, role: 'officer', mfaRequired: true })
          await service.events.append(ORG, { subjectType: 'membership', subjectId: person, kind: 'membership.added', actor: 'system:test', summary: 'Member added', payloadHash: '0'.repeat(64), officerOnly: false })
          /* Nobody in auth.users: the database refuses the row (a foreign key). */
          await service.officerApprovals.append(ORG, { userId: id('user-nobody-at-all'), kind: 'officer', outsourced: false, moetApprovalReference: null, documentPath: null, approvedAt: null })
        }),
      ).rejects.toThrow()
      expect(await memberships()).toBe(0)
      expect((await service.events.list(owner, ORG)).length).toBe(before)
      expect((await service.events.verify(ORG)).ok).toBe(true)
    })

    it('a failed statement inside does not poison the steps after it that catch it', async () => {
      await atomically(db.client, async () => {
        await service.officerApprovals.append(ORG, { userId: id('user-nobody-at-all'), kind: 'officer', outsourced: false, moetApprovalReference: null, documentPath: null, approvedAt: null }).catch(() => null)
        await service.memberships.insert(ORG, { userId: person, role: 'officer', mfaRequired: true })
      })
      expect(await memberships()).toBe(1)
    })

    it('runs writes started together inside one at a time, and outside it as before', async () => {
      await atomically(db.client, async () => {
        await Promise.all([
          service.memberships.insert(ORG, { userId: person, role: 'officer', mfaRequired: true }),
          service.events.append(ORG, { subjectType: 'membership', subjectId: person, kind: 'membership.added', actor: 'system:test', summary: 'Member added', payloadHash: '0'.repeat(64), officerOnly: false }),
        ])
      })
      expect(await memberships()).toBe(1)
      expect((await service.events.verify(ORG)).ok).toBe(true)
    })

    it('nested calls join the outer transaction', async () => {
      await expect(
        atomically(db.client, async () => {
          await atomically(db.client, async () => service.memberships.insert(ORG, { userId: person, role: 'officer', mfaRequired: true }))
          throw new Error('Demo failure after the inner block')
        }),
      ).rejects.toThrow('Demo failure')
      expect(await memberships()).toBe(0)
    })
  })
}

suite('atomically (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('atomically (Postgres server)', () => createServerTestDatabase(serverUrl))
