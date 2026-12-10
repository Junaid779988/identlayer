/**
 * The API store's rules (packages/core/src/platform/api-store.ts is the
 * specification), run on the local store and on the Postgres store of
 * ./api-store.ts (PGlite with every migration, and a real server when
 * IDENTLAYER_TEST_DATABASE_URL is set), plus what only the database keeps:
 * nobody signed in reaches the tables, and the request log, keys, endpoints
 * and deliveries stay as written.
 */
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { ApiRowNotFoundError, createApiStore, hashApiKey, type ApiStore, type DeliveryAttempt } from '@identlayer/core'
import { createPostgresApiStore } from './api-store'
import { agent, officer, ORG, OTHER_ORG, owner, seedContractFixture } from './contract'
import { createPostgresStore } from './postgres-store'
import { sqlState, type SqlClient } from './sql'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

const T0 = new Date('2026-12-10T08:00:00.000Z')
const later = (minutes: number) => new Date(T0.getTime() + minutes * 60_000).toISOString()

const key = (orgId = ORG, name = 'Demo CRM') => ({
  orgId,
  name,
  prefix: `il_test_${name.length}`,
  hash: hashApiKey(`demo-token-${randomUUID()}`),
  scopes: ['deals:read' as const, 'deals:write' as const],
  mode: 'test' as const,
  createdBy: owner.userId,
  revokedAt: null,
  revokedBy: null,
  lastUsedAt: null,
})

const endpoint = (orgId = ORG) => ({
  orgId,
  url: 'https://crm.demo.example/webhooks',
  description: 'Demo CRM',
  events: ['deal.created' as const],
  secret: 'whsec_demo_secret_value_for_tests',
  createdBy: owner.userId,
  disabledAt: null,
  disabledBy: null,
})

const attempt = (status: number | null, at: string): DeliveryAttempt => ({ at, responseStatus: status, error: status === null ? 'network' : null, durationMs: 12, manual: false })

/** The rules every ApiStore keeps. `now` moves the store's clock. */
function rules(open: () => Promise<{ store: ApiStore; clock: { now: Date } }>) {
  it('keys: made, found by hash, listed newest first, revoked once', async () => {
    const { store, clock } = await open()
    const first = await store.keys.insert(key(ORG, 'First'))
    clock.now = new Date(T0.getTime() + 60_000)
    const second = await store.keys.insert(key(ORG, 'Second'))
    await store.keys.insert(key(OTHER_ORG, 'Elsewhere'))
    expect(first.createdAt).toBe(T0.toISOString())
    expect((await store.keys.list(ORG)).map((row) => row.name)).toEqual(['Second', 'First'])
    expect((await store.keys.byHash(second.hash))?.id).toBe(second.id)
    expect(await store.keys.get(OTHER_ORG, first.id)).toBeNull()
    expect(await store.keys.byHash(hashApiKey('not-a-key'))).toBeNull()
    const revoked = await store.keys.update(ORG, first.id, { revokedAt: later(5), revokedBy: owner.userId })
    expect(revoked).toMatchObject({ revokedAt: later(5), revokedBy: owner.userId, scopes: ['deals:read', 'deals:write'] })
    const used = await store.keys.update(ORG, second.id, { lastUsedAt: later(6) })
    expect(used.lastUsedAt).toBe(later(6))
    await expect(store.keys.update(OTHER_ORG, first.id, { lastUsedAt: later(7) })).rejects.toThrow(ApiRowNotFoundError)
  })

  it('rows written at the same time keep the order they were written in', async () => {
    const { store } = await open()
    for (const name of ['A', 'B', 'C']) await store.keys.insert(key(ORG, name))
    expect((await store.keys.list(ORG)).map((row) => row.name)).toEqual(['A', 'B', 'C'])
  })

  it('endpoints and deliveries: turned off, attempts added, work found', async () => {
    const { store } = await open()
    const on = await store.endpoints.insert(endpoint())
    const off = await store.endpoints.insert(endpoint(OTHER_ORG))
    await store.endpoints.update(OTHER_ORG, off.id, { disabledAt: later(1), disabledBy: owner.userId })
    expect(await store.endpoints.orgsEnabled()).toEqual([ORG])
    expect((await store.endpoints.get(ORG, on.id))?.secret).toBe('whsec_demo_secret_value_for_tests')

    const body = '{"id":"evt_demo","type":"deal.created","data":{"b":1,"a":2}}'
    const delivery = await store.deliveries.insert({ orgId: ORG, endpointId: on.id, eventId: randomUUID(), eventType: 'deal.created', body, state: 'pending', attempts: [], nextAttemptAt: later(0) })
    expect(await store.deliveries.orgsWithWork(new Date(later(1)))).toEqual([ORG])
    expect(await store.deliveries.orgsWithWork(new Date(later(-1)))).toEqual([])
    const retried = await store.deliveries.update(ORG, delivery.id, { state: 'retrying', attempts: [attempt(null, later(0))], nextAttemptAt: later(1) })
    expect(retried.attempts).toHaveLength(1)
    const done = await store.deliveries.update(ORG, delivery.id, { state: 'delivered', attempts: [...retried.attempts, attempt(204, later(1))], nextAttemptAt: null })
    expect(done).toMatchObject({ state: 'delivered', nextAttemptAt: null, body })
    expect(await store.deliveries.orgsWithWork(new Date(later(60)))).toEqual([])
    expect((await store.deliveries.list(ORG, { endpointId: on.id })).map((row) => row.id)).toEqual([delivery.id])
    expect(await store.deliveries.list(ORG, { endpointId: off.id })).toEqual([])
    expect(await store.deliveries.get(OTHER_ORG, delivery.id)).toBeNull()
  })

  it('deliveries: one lease at a time, taken once by two at once, ended by the next update', async () => {
    const { store } = await open()
    const on = await store.endpoints.insert(endpoint())
    const delivery = await store.deliveries.insert({ orgId: ORG, endpointId: on.id, eventId: randomUUID(), eventType: 'deal.created', body: '{}', state: 'pending', attempts: [], nextAttemptAt: later(0) })
    const now = new Date(later(1))
    const until = new Date(later(2))
    const both = await Promise.all([store.deliveries.lease(ORG, delivery.id, { now, until, due: true }), store.deliveries.lease(ORG, delivery.id, { now, until, due: true })])
    expect(both.filter((row) => row !== null)).toHaveLength(1)
    expect(both.find((row) => row !== null)).toMatchObject({ id: delivery.id, attempts: [] })
    /* Held: refused for the job and for a manual send alike; expired, it can be taken again. */
    expect(await store.deliveries.lease(ORG, delivery.id, { now, until, due: false })).toBeNull()
    expect(await store.deliveries.lease(ORG, delivery.id, { now: new Date(later(3)), until: new Date(later(4)), due: true })).not.toBeNull()
    /* Recording the attempt ends the lease; a delivery no longer due is not taken by the job, but can be sent by hand. */
    await store.deliveries.update(ORG, delivery.id, { state: 'delivered', attempts: [attempt(204, later(3))], nextAttemptAt: null })
    expect(await store.deliveries.lease(ORG, delivery.id, { now: new Date(later(3)), until: new Date(later(4)), due: true })).toBeNull()
    expect((await store.deliveries.lease(ORG, delivery.id, { now: new Date(later(3)), until: new Date(later(4)), due: false }))?.state).toBe('delivered')
    expect(await store.deliveries.lease(OTHER_ORG, delivery.id, { now: new Date(later(9)), until: new Date(later(10)), due: false })).toBeNull()
    expect(await store.deliveries.lease(ORG, 'not-a-uuid', { now, until, due: false })).toBeNull()
  })

  it('deliveries: an attempt is recorded only under the lease it was given, in one statement, and two records at once write once (dates and webhooks pass)', async () => {
    const { store } = await open()
    const on = await store.endpoints.insert(endpoint())
    const delivery = await store.deliveries.insert({ orgId: ORG, endpointId: on.id, eventId: randomUUID(), eventType: 'deal.created', body: '{}', state: 'pending', attempts: [], nextAttemptAt: later(0) })
    const held = new Date(later(2))
    expect(await store.deliveries.lease(ORG, delivery.id, { now: new Date(later(1)), until: held, due: true })).not.toBeNull()
    /* The lease ran out and another dispatch took it: the first one's record matches nothing. */
    const again = new Date(later(4))
    expect(await store.deliveries.lease(ORG, delivery.id, { now: new Date(later(3)), until: again, due: true })).not.toBeNull()
    const patch = (at: string) => ({ state: 'delivered' as const, attempts: [attempt(204, at)], nextAttemptAt: null })
    const both = await Promise.all([
      store.deliveries.recordAttempt(ORG, delivery.id, { held, patch: patch(later(1)) }),
      store.deliveries.recordAttempt(ORG, delivery.id, { held: again, patch: patch(later(3)) }),
      store.deliveries.recordAttempt(ORG, delivery.id, { held: again, patch: patch(later(3)) }),
    ])
    expect(both[0]).toBeNull()
    expect(both.filter((row) => row !== null)).toHaveLength(1)
    expect(both.find((row) => row !== null)).toMatchObject({ id: delivery.id, state: 'delivered', nextAttemptAt: null, attempts: [{ at: later(3) }] })
    /* The record ended the lease: a manual send may take it now, and no renewal of the old lease works. */
    expect(await store.deliveries.renewLease(ORG, delivery.id, { held: again, until: new Date(later(6)) })).toBe(false)
    expect(await store.deliveries.lease(ORG, delivery.id, { now: new Date(later(3)), until: new Date(later(5)), due: false })).not.toBeNull()
    expect(await store.deliveries.recordAttempt(OTHER_ORG, delivery.id, { held: new Date(later(5)), patch: patch(later(4)) })).toBeNull()
    expect(await store.deliveries.recordAttempt(ORG, 'not-a-uuid', { held, patch: patch(later(4)) })).toBeNull()
    expect((await store.deliveries.get(ORG, delivery.id))?.attempts).toHaveLength(1)
  })

  it('deliveries: a lease is renewed only from the end it was given, and never after it was taken again (console pass)', async () => {
    const { store } = await open()
    const on = await store.endpoints.insert(endpoint())
    const delivery = await store.deliveries.insert({ orgId: ORG, endpointId: on.id, eventId: randomUUID(), eventType: 'deal.created', body: '{}', state: 'pending', attempts: [], nextAttemptAt: later(0) })
    const held = new Date(later(2))
    expect(await store.deliveries.lease(ORG, delivery.id, { now: new Date(later(1)), until: held, due: true })).not.toBeNull()
    /* Renewed from its own end: the lease now runs to later(5), so a dispatch at later(3) cannot take it. */
    const renewed = new Date(later(5))
    expect(await store.deliveries.renewLease(ORG, delivery.id, { held, until: renewed })).toBe(true)
    expect(await store.deliveries.lease(ORG, delivery.id, { now: new Date(later(3)), until: new Date(later(4)), due: true })).toBeNull()
    /* The old end no longer matches; two renewals from the same end at once: one wins. */
    expect(await store.deliveries.renewLease(ORG, delivery.id, { held, until: new Date(later(6)) })).toBe(false)
    const both = await Promise.all([store.deliveries.renewLease(ORG, delivery.id, { held: renewed, until: new Date(later(7)) }), store.deliveries.renewLease(ORG, delivery.id, { held: renewed, until: new Date(later(8)) })])
    expect(both.filter(Boolean)).toHaveLength(1)
    const current = new Date(both[0] ? later(7) : later(8))
    /* Once it ran out and another dispatch took it, the first cannot renew it. */
    expect(await store.deliveries.lease(ORG, delivery.id, { now: new Date(later(9)), until: new Date(later(10)), due: true })).not.toBeNull()
    expect(await store.deliveries.renewLease(ORG, delivery.id, { held: current, until: new Date(later(11)) })).toBe(false)
    /* An update ends the lease, and with it any renewal. */
    await store.deliveries.update(ORG, delivery.id, { state: 'delivered', attempts: [attempt(204, later(9))], nextAttemptAt: null })
    expect(await store.deliveries.renewLease(ORG, delivery.id, { held: new Date(later(10)), until: new Date(later(12)) })).toBe(false)
    expect(await store.deliveries.renewLease(OTHER_ORG, delivery.id, { held: new Date(later(10)), until: new Date(later(12)) })).toBe(false)
    expect(await store.deliveries.renewLease(ORG, 'not-a-uuid', { held, until: renewed })).toBe(false)
  })

  it('idempotency: the answer is kept byte for byte, replaced for the same key, gone after a day', async () => {
    const { store, clock } = await open()
    const body = { deal: { id: 'deal_demo', b: 1, a: 2 } }
    await store.idempotency.put({ orgId: ORG, key: 'k1', fingerprint: 'f1', state: 'running', createdAt: T0.toISOString(), status: null, body: null })
    await store.idempotency.put({ orgId: ORG, key: 'k1', fingerprint: 'f1', state: 'done', createdAt: T0.toISOString(), status: 201, body })
    const kept = await store.idempotency.get(ORG, 'k1')
    expect(kept).toMatchObject({ state: 'done', status: 201 })
    expect(JSON.stringify(kept?.body)).toBe(JSON.stringify(body))
    expect(await store.idempotency.get(OTHER_ORG, 'k1')).toBeNull()
    clock.now = new Date(T0.getTime() + 25 * 60 * 60 * 1000)
    await store.idempotency.put({ orgId: ORG, key: 'k2', fingerprint: 'f2', state: 'running', createdAt: clock.now.toISOString(), status: null, body: null })
    expect(await store.idempotency.get(ORG, 'k1')).toBeNull()
  })

  it('idempotency: a key is claimed by one request only, against what it read', async () => {
    const { store } = await open()
    const running = (createdAt: string) => ({ orgId: ORG, key: 'k3', fingerprint: 'f3', state: 'running' as const, createdAt, status: null, body: null })
    const both = await Promise.all([store.idempotency.claim(running(T0.toISOString()), null), store.idempotency.claim(running(T0.toISOString()), null)])
    expect(both.filter(Boolean)).toHaveLength(1)
    const seen = await store.idempotency.get(ORG, 'k3')
    expect(seen).toMatchObject({ state: 'running' })
    /* A stale lock is taken over once: the second request read the same row and finds it gone. */
    const again = await Promise.all([store.idempotency.claim(running(later(5)), seen), store.idempotency.claim(running(later(5)), seen)])
    expect(again.filter(Boolean)).toHaveLength(1)
    expect(await store.idempotency.claim(running(later(6)), null)).toBe(false)
    expect(await store.idempotency.get(ORG, 'k3')).toMatchObject({ createdAt: later(5) })
  })

  it('the request log: appended, listed newest first, limited and filtered by key', async () => {
    const { store } = await open()
    const k1 = await store.keys.insert(key(ORG, 'One'))
    const k2 = await store.keys.insert(key(ORG, 'Two'))
    for (const [n, k] of [[1, k1], [2, k2], [3, k1]] as const) {
      await store.requests.append({ orgId: ORG, keyId: k.id, keyPrefix: k.prefix, method: 'GET', route: '/v1/deals', status: 200, requestId: `req_${n}`, at: later(n), replayed: n === 3 })
    }
    expect((await store.requests.list(ORG)).map((row) => row.requestId)).toEqual(['req_3', 'req_2', 'req_1'])
    expect((await store.requests.list(ORG, { limit: 2 })).map((row) => row.requestId)).toEqual(['req_3', 'req_2'])
    expect((await store.requests.list(ORG, { keyId: k1.id })).map((row) => row.replayed)).toEqual([true, false])
    expect(await store.requests.list(OTHER_ORG)).toEqual([])
  })

  it('snapshots: one per organisation, replaced by the next', async () => {
    const { store } = await open()
    expect(await store.snapshots.get(ORG)).toBeNull()
    await store.snapshots.put(ORG, { deals: {} })
    await store.snapshots.put(ORG, { deals: { d1: { status: 'with_compliance', parties: {}, payments: 0 } as never } })
    expect(Object.keys((await store.snapshots.get(ORG))?.deals ?? {})).toEqual(['d1'])
    expect(await store.snapshots.get(OTHER_ORG)).toBeNull()
  })

  it('snapshots: moved from what was read, with its deliveries, by one dispatch only', async () => {
    const { store } = await open()
    const made = await store.endpoints.insert(endpoint())
    const delivery = (eventId: string) => ({ orgId: ORG, endpointId: made.id, eventId, eventType: 'deal.created' as const, body: '{}', state: 'pending' as const, attempts: [], nextAttemptAt: later(0) })
    const next = { deals: { d1: { status: 'with_compliance', parties: {}, payments: 0 } as never } }
    const both = await Promise.all([store.snapshots.advance(ORG, null, next, [delivery('evt_a')]), store.snapshots.advance(ORG, null, next, [delivery('evt_b')])])
    expect(both.filter(Boolean)).toHaveLength(1)
    expect((await store.deliveries.list(ORG)).map((row) => row.eventId)).toHaveLength(1)
    const seen = await store.snapshots.get(ORG)
    const after = { deals: {} }
    expect(await store.snapshots.advance(ORG, { deals: {} }, after, [delivery('evt_c')])).toBe(false)
    expect(await store.snapshots.advance(ORG, seen, after, [delivery('evt_d')])).toBe(true)
    expect((await store.deliveries.list(ORG)).map((row) => row.eventId).sort()).toEqual([both[0] ? 'evt_a' : 'evt_b', 'evt_d'].sort())
  })
}

describe('API store rules (local store)', () => {
  rules(async () => {
    const clock = { now: T0 }
    return { store: await createApiStore({ now: () => clock.now }), clock }
  })
})

async function asRole(client: SqlClient, claims: Record<string, string>, role: string, sql: string): Promise<string> {
  return client
    .transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', $2::text, true)`, [JSON.stringify(claims), role])
      await tx.query(sql)
      return 'succeeded'
    })
    .catch((error: unknown) => sqlState(error) ?? String(error))
}

function postgresSuite(name: string, openDb: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null

    async function open() {
      db = await openDb()
      const database = db
      await seedContractFixture({
        store: createPostgresStore(database.client),
        async addUsers(ids) {
          for (const userId of ids) await database.superuser(`insert into auth.users (id) values ($1::uuid) on conflict do nothing`, [userId])
        },
        close: async () => undefined,
      })
      const clock = { now: T0 }
      return { store: createPostgresApiStore(database.client, { now: () => clock.now }), clock, db: database }
    }

    afterEach(async () => {
      await db?.close()
      db = null
    })

    rules(open)

    it('nobody signed in reads or writes the API tables, at any level, whatever their role', async () => {
      const { store, db } = await open()
      const k = await store.keys.insert(key())
      await store.endpoints.insert(endpoint())
      for (const caller of [owner, officer, agent]) {
        const claims = { sub: caller.userId, role: 'authenticated', aal: 'aal2' }
        for (const table of ['keys', 'webhook_endpoints', 'webhook_deliveries', 'idempotency', 'requests', 'snapshots']) {
          expect(await asRole(db.client, claims, 'authenticated', `select * from api_records.${table}`), `${caller.role} ${table}`).toBe('42501')
        }
        expect(await asRole(db.client, claims, 'authenticated', `update api_records.keys set revoked_at = now(), revoked_by = 'x' where id = '${k.id}'`)).toBe('42501')
      }
      expect(await asRole(db.client, {}, 'anon', 'select * from api_records.webhook_endpoints')).toBe('42501')
      expect((await store.keys.get(ORG, k.id))?.revokedAt).toBeNull()
    })

    it('the request log, keys, endpoints and deliveries stay as written, even for the service role', async () => {
      const { store, db } = await open()
      const k = await store.keys.insert(key())
      const e = await store.endpoints.insert(endpoint())
      const d = await store.deliveries.insert({ orgId: ORG, endpointId: e.id, eventId: randomUUID(), eventType: 'deal.created', body: '{}', state: 'pending', attempts: [attempt(500, later(0))], nextAttemptAt: later(1) })
      const r = await store.requests.append({ orgId: ORG, keyId: k.id, keyPrefix: k.prefix, method: 'POST', route: '/v1/deals', status: 201, requestId: 'req_demo', at: later(0), replayed: false })
      const service = { role: 'service_role' }
      const refusals: Array<[string, string]> = [
        [`update api_records.requests set status = 200 where id = '${r.id}'`, 'the request log cannot be changed'],
        [`delete from api_records.requests where id = '${r.id}'`, 'nor a line removed'],
        [`update api_records.keys set scopes = '{deals:read}' where id = '${k.id}'`, 'a key keeps its scopes'],
        [`update api_records.keys set hash = repeat('0', 64) where id = '${k.id}'`, 'and its hash'],
        [`delete from api_records.keys where id = '${k.id}'`, 'a key is never deleted'],
        [`update api_records.webhook_endpoints set secret = 'whsec_other_secret_value' where id = '${e.id}'`, 'an endpoint keeps its secret'],
        [`update api_records.webhook_endpoints set url = 'https://other.demo.example' where id = '${e.id}'`, 'and its address'],
        [`update api_records.webhook_deliveries set body = '{"x":1}' where id = '${d.id}'`, 'a delivery keeps what it sends'],
        [`update api_records.webhook_deliveries set attempts = '[]' where id = '${d.id}'`, 'and its attempts are never taken away'],
        [`update api_records.webhook_deliveries set attempts = jsonb_build_array(jsonb_build_object('at', 'x')) where id = '${d.id}'`, 'or rewritten'],
      ]
      for (const [sql, label] of refusals) {
        /* The service role holds no delete anywhere and no update on the request log (42501); the trigger refuses everyone else, the table owner included. */
        expect(await asRole(db.client, service, 'service_role', sql), label).toMatch(sql.includes('api_records.requests') || sql.startsWith('delete') ? /^(IL001|42501)$/ : /^IL001$/)
        const owner = await db.superuser(sql).then(() => 'succeeded').catch((error: unknown) => sqlState(error) ?? String(error))
        expect(owner, `${label}, not even by the table owner`).toBe('IL001')
      }
      expect(await asRole(db.client, service, 'service_role', `update api_records.keys set org_id = '${OTHER_ORG}' where id = '${k.id}'`)).toBe('IL004')
      await store.keys.update(ORG, k.id, { revokedAt: later(2), revokedBy: owner.userId })
      expect(await asRole(db.client, service, 'service_role', `update api_records.keys set revoked_at = null, revoked_by = null where id = '${k.id}'`), 'a revoked key stays revoked').toBe('IL001')
      await store.endpoints.update(ORG, e.id, { disabledAt: later(2), disabledBy: owner.userId })
      expect(await asRole(db.client, service, 'service_role', `update api_records.webhook_endpoints set disabled_at = null, disabled_by = null where id = '${e.id}'`), 'an endpoint turned off stays off').toBe('IL001')
      expect(await asRole(db.client, service, 'service_role', `truncate api_records.requests`)).toMatch(/^(IL001|42501)$/)
      expect((await store.requests.list(ORG)).map((row) => row.status)).toEqual([201])
    })

    it('refuses ids that are not uuids on write and finds nothing for them on read', async () => {
      const { store } = await open()
      await expect(store.keys.insert({ ...key(), orgId: 'org-demo-realty' })).rejects.toThrow(/uuid/)
      expect(await store.keys.list('org-demo-realty')).toEqual([])
      expect(await store.keys.get(ORG, 'key-1')).toBeNull()
      await expect(store.keys.update(ORG, 'key-1', { lastUsedAt: later(1) })).rejects.toThrow(ApiRowNotFoundError)
    })
  })
}

postgresSuite('API store (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) postgresSuite('API store (Postgres server)', () => createServerTestDatabase(serverUrl))
