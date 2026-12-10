/**
 * The operator queue on the Postgres store, on PGlite with every migration
 * and, when IDENTLAYER_TEST_DATABASE_URL names a throwaway Postgres server,
 * on that server too. A task is recorded by the system port on the
 * platform's chain; a platform admin signed in on a bound store lists it and
 * records it as done, which is a new event (the service role writes it) and
 * leaves the task's own event as it was. Local mode:
 * ./usecases/operatorQueue.test.ts.
 */
import type { Caller, OrgType, Store } from '@identlayer/core'
import { atomically, createPostgresStore } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL } from '../test/harness'
import { storeBoundToPerson } from './auth/bound-store'
import { buildUserCtx } from './ctx-factory'
import { createMemoryGateways } from './gateways'
import { createSystemPort } from './system'
import { OPERATOR_TASK_DONE_EVENT } from './system-account'
import { markOperatorTaskDone, operatorQueueForPlatform, UseCaseError, type Ctx } from './usecases'

const ORG = '4f5a6b7c-8d9e-4f0a-8b1c-2d3e4f5a6b7c'
const PLATFORM = '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c8d'
const person = (n: number) => `6b7c8d9e-0f1a-4b2c-8d3e-${String(n).padStart(12, '0')}`
const OWNER: Caller = { userId: person(1), orgId: ORG, role: 'owner', orgType: 'brokerage' }
const ADMIN: Caller = { userId: person(2), orgId: PLATFORM, role: 'admin', orgType: 'platform' }
const LEFT = person(3)

const organisation = (id: string, slug: string, type: OrgType) => ({
  id,
  type,
  name: `Demo ${slug}`,
  slug,
  tradeLicenceNumber: null,
  licensingAuthority: null,
  jurisdictionKind: null,
  goamlOrgReference: null,
  branding: {},
  sectorPackIds: [],
  plan: null,
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return error instanceof Error ? error.message : 'error'
  }
}

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    async function setUp() {
      db = await open()
      const opened = db
      const bare: Store = createPostgresStore(opened.client)
      for (const who of [OWNER, ADMIN]) await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [who.userId])
      await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [LEFT])
      await bare.organisations.insert(organisation(ORG, 'operator-realty', 'brokerage'))
      await bare.organisations.insert(organisation(PLATFORM, 'operator-platform', 'platform'))
      for (const who of [OWNER, ADMIN]) await bare.memberships.insert(who.orgId, { userId: who.userId, role: who.role, mfaRequired: true })
      const system = createSystemPort(bare, { atomically: (fn) => atomically(opened.client, fn) })
      const base = { gateways: createMemoryGateways(), baseUrl: TEST_BASE_URL, now: new Date(), system }
      const asAt = (who: Caller, now: Date = new Date()): Ctx => buildUserCtx({ ...base, now, store: storeBoundToPerson(opened.client, { userId: who.userId, aal: 'aal2' }) }, who)
      return { bare, system, asAt, opened: () => opened }
    }

    it('lists a recorded task, and records it as done with a new event that leaves the task as it was', async () => {
      const { bare, system, asAt } = await setUp()
      expect(await system.recordOperatorTask({ kind: 'remove_account', orgId: null, userId: LEFT, at: new Date(), tries: 3 })).toBe('recorded')
      await system.recordOperatorTask({ kind: 'remove_membership', orgId: ORG, userId: OWNER.userId, at: new Date(), tries: 0 })

      const queue = await operatorQueueForPlatform(asAt(ADMIN))
      expect(queue.map((item) => [item.kind, item.tries, item.organisations, item.done])).toEqual([
        ['remove_account', 3, [], null],
        ['remove_membership', 0, ['Demo operator-realty'], null],
      ])
      const before = await bare.events.list(ADMIN, PLATFORM)
      const [task] = queue
      if (task === undefined) throw new Error('expected a task')

      expect(await code(markOperatorTaskDone(asAt(ADMIN), { taskId: task.id }))).toBe('ok')
      const after = await bare.events.list(ADMIN, PLATFORM)
      expect(after.slice(0, before.length)).toEqual(before)
      expect(after.slice(before.length)).toEqual([expect.objectContaining({ kind: OPERATOR_TASK_DONE_EVENT, subjectId: task.id, actor: ADMIN.userId })])
      expect((await bare.events.verify(PLATFORM)).ok).toBe(true)

      const [done, waiting] = [(await operatorQueueForPlatform(asAt(ADMIN))).find((item) => item.id === task.id), (await operatorQueueForPlatform(asAt(ADMIN)))[0]]
      expect(done?.done?.actor).toBe(ADMIN.userId)
      expect(waiting?.kind).toBe('remove_membership')
      expect(await code(markOperatorTaskDone(asAt(ADMIN), { taskId: task.id }))).toBe('conflict')
      expect(await bare.events.list(ADMIN, PLATFORM)).toHaveLength(after.length)
    }, 120_000)

    it('writes one "done" when several operators record the same task at the same moment', async () => {
      const { bare, system, asAt } = await setUp()
      await system.recordOperatorTask({ kind: 'remove_account', orgId: null, userId: LEFT, at: new Date(), tries: 3 })
      const [task] = await system.operatorTasks()
      if (task === undefined) throw new Error('expected a task')
      const outcomes = await Promise.all(Array.from({ length: 4 }, () => code(markOperatorTaskDone(asAt(ADMIN), { taskId: task.id }))))
      expect(outcomes.filter((outcome) => outcome === 'ok')).toHaveLength(1)
      expect(outcomes.filter((outcome) => outcome === 'conflict')).toHaveLength(3)
      expect((await bare.events.list(ADMIN, PLATFORM)).filter((event) => event.kind === OPERATOR_TASK_DONE_EVENT)).toHaveLength(1)
    }, 120_000)

    it('refuses a platform admin writing an operator event in their own name, as through the Data API', async () => {
      const { bare, system, opened } = await setUp()
      await system.recordOperatorTask({ kind: 'remove_account', orgId: null, userId: LEFT, at: new Date(), tries: 3 })
      const [task] = await system.operatorTasks()
      if (task === undefined) throw new Error('expected a task')
      const count = (await bare.events.list(ADMIN, PLATFORM)).length
      /* As the Data API runs a signed-in person's insert: role authenticated, their claims, past the second factor. */
      const forged = (kind: string, subjectType: string, subjectId: string) =>
        code(
          opened().client.transaction(async (tx) => {
            await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'authenticated', true)`, [JSON.stringify({ sub: ADMIN.userId, role: 'authenticated', aal: 'aal2' })])
            return tx.query(
              `insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values ($1::uuid, $2, $3::uuid, $4, $5, 'Demo forged entry', $6, false)`,
              [PLATFORM, subjectType, subjectId, kind, ADMIN.userId, 'a'.repeat(64)],
            )
          }),
        )
      expect(await forged('note.added', 'organisation', PLATFORM)).toBe('ok')
      expect(await forged(OPERATOR_TASK_DONE_EVENT, 'operator_task', task.id)).not.toBe('ok')
      expect(await forged('operator.remove_account', 'account', OWNER.userId)).not.toBe('ok')
      expect(await forged('operator.remove_membership', 'account', OWNER.userId)).not.toBe('ok')
      expect(await forged('note.added', 'operator_task', task.id)).not.toBe('ok')
      expect(await bare.events.list(ADMIN, PLATFORM)).toHaveLength(count + 1)
      expect((await system.operatorTasks())[0]?.done).toBeNull()
      expect(await system.operatorTasks()).toHaveLength(1)
    }, 120_000)

    it('is closed to the owner of a brokerage, who writes nothing', async () => {
      const { bare, system, asAt } = await setUp()
      await system.recordOperatorTask({ kind: 'remove_account', orgId: null, userId: LEFT, at: new Date(), tries: 3 })
      const [task] = await system.operatorTasks()
      if (task === undefined) throw new Error('expected a task')
      const count = (await bare.events.list(ADMIN, PLATFORM)).length
      expect(await code(operatorQueueForPlatform(asAt(OWNER)))).toBe('not_permitted')
      expect(await code(markOperatorTaskDone(asAt(OWNER), { taskId: task.id }))).toBe('not_permitted')
      expect(await bare.events.list(ADMIN, PLATFORM)).toHaveLength(count)
    }, 120_000)
  })
}

suite('the operator queue (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('the operator queue (Postgres server)', () => createServerTestDatabase(serverUrl))
