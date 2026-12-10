/**
 * The whole API suite of ./api.test.ts again, with the API's own records
 * (keys, endpoints, deliveries, idempotency answers, the request log,
 * snapshots) in the Postgres API store that supabase mode uses
 * (packages/db/src/api-store.ts, supabase/migrations/20261210201000_api_records.sql).
 * Open question 75.
 *
 * The rest of each world is the seeded local demo, whose organisation ids are
 * not uuids. The Postgres tables key every row to a uuid organisation, so a
 * thin layer gives each demo organisation a uuid, adds it to
 * `organisations`, and maps the ids back on the way out. Everything else the
 * API store does runs on Postgres unchanged.
 *
 * On PGlite with every migration, or on the throwaway server named by
 * IDENTLAYER_TEST_DATABASE_URL when it is set.
 */
import { createHash } from 'node:crypto'
import type { ApiStore } from '@identlayer/core'
import { createPostgresApiStore, isUuid } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterAll, describe, expect, it } from 'vitest'

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
const openDatabase = serverUrl !== undefined && serverUrl.length > 0 ? () => createServerTestDatabase(serverUrl) : createTestDatabase
const opened: TestDatabase[] = []

afterAll(async () => {
  for (const db of opened.splice(0)) await db.close()
})

const uuidOf = (orgId: string) => {
  const hex = createHash('sha256').update(`identlayer-api-test:${orgId}`).digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

/** The Postgres API store, with the demo's organisation ids mapped to uuids and back. */
function orgMapped(inner: ApiStore, db: TestDatabase): ApiStore {
  const back = new Map<string, string>()
  const added = new Set<string>()
  async function to(orgId: string): Promise<string> {
    if (isUuid(orgId)) return orgId
    const id = uuidOf(orgId)
    back.set(id, orgId)
    if (!added.has(id)) {
      const slug = `api-test-${id.slice(0, 8)}`
      await db.superuser(`insert into public.organisations (id, type, name, slug) values ($1::uuid, 'brokerage', 'Demo API test organisation', $2) on conflict do nothing`, [id, slug])
      added.add(id)
    }
    return id
  }
  const from = (id: string) => back.get(id) ?? id
  const out = <T extends { orgId: string } | null>(row: T): T => (row === null ? row : { ...row, orgId: from(row.orgId) })
  const outAll = <T extends { orgId: string }>(rows: T[]): T[] => rows.map((row) => out(row))
  return {
    keys: {
      insert: async (row) => out(await inner.keys.insert({ ...row, orgId: await to(row.orgId) })),
      get: async (orgId, id) => out(await inner.keys.get(await to(orgId), id)),
      byHash: async (hash) => out(await inner.keys.byHash(hash)),
      list: async (orgId) => outAll(await inner.keys.list(await to(orgId))),
      update: async (orgId, id, patch) => out(await inner.keys.update(await to(orgId), id, patch)),
    },
    endpoints: {
      insert: async (row) => out(await inner.endpoints.insert({ ...row, orgId: await to(row.orgId) })),
      get: async (orgId, id) => out(await inner.endpoints.get(await to(orgId), id)),
      list: async (orgId) => outAll(await inner.endpoints.list(await to(orgId))),
      update: async (orgId, id, patch) => out(await inner.endpoints.update(await to(orgId), id, patch)),
      orgsEnabled: async () => (await inner.endpoints.orgsEnabled()).map(from),
    },
    deliveries: {
      insert: async (row) => out(await inner.deliveries.insert({ ...row, orgId: await to(row.orgId) })),
      get: async (orgId, id) => out(await inner.deliveries.get(await to(orgId), id)),
      list: async (orgId, where) => outAll(await inner.deliveries.list(await to(orgId), where)),
      update: async (orgId, id, patch) => out(await inner.deliveries.update(await to(orgId), id, patch)),
      orgsWithWork: async (now) => (await inner.deliveries.orgsWithWork(now)).map(from),
      lease: async (orgId, id, options) => out(await inner.deliveries.lease(await to(orgId), id, options)),
      renewLease: async (orgId, id, options) => inner.deliveries.renewLease(await to(orgId), id, options),
      recordAttempt: async (orgId, id, options) => out(await inner.deliveries.recordAttempt(await to(orgId), id, options)),
    },
    idempotency: {
      get: async (orgId, key) => out(await inner.idempotency.get(await to(orgId), key)),
      put: async (row) => inner.idempotency.put({ ...row, orgId: await to(row.orgId) }),
      claim: async (row, seen) => inner.idempotency.claim({ ...row, orgId: await to(row.orgId) }, seen === null ? null : { ...seen, orgId: await to(seen.orgId) }),
    },
    requests: {
      append: async (row) => out(await inner.requests.append({ ...row, orgId: await to(row.orgId) })),
      list: async (orgId, options) => outAll(await inner.requests.list(await to(orgId), options)),
    },
    snapshots: {
      get: async (orgId) => inner.snapshots.get(await to(orgId)),
      put: async (orgId, snapshot) => inner.snapshots.put(await to(orgId), snapshot),
      advance: async (orgId, seen, next, deliveries) => {
        const id = await to(orgId)
        return inner.snapshots.advance(id, seen, next, deliveries.map((row) => ({ ...row, orgId: id })))
      },
    },
  }
}

;(globalThis as { [key: symbol]: unknown })[Symbol.for('identlayer.apiTestStore')] = async (now: () => Date): Promise<ApiStore> => {
  const db = await openDatabase()
  opened.push(db)
  return orgMapped(createPostgresApiStore(db.client, { now }), db)
}

await import('./api.test')

describe('the Postgres API store under the suite', () => {
  /* Opens a migrated database inside the test, which alone can take longer than vitest's 5 second default under a full parallel run on a server (as in billing, sumsub, settings-lock and list-snapshots). */
  it('keeps the rows in api_records, keyed to a uuid organisation', async () => {
    const factory = (globalThis as { [key: symbol]: unknown })[Symbol.for('identlayer.apiTestStore')] as (now: () => Date) => Promise<ApiStore>
    const store = await factory(() => new Date('2026-12-10T08:00:00.000Z'))
    const db = opened[opened.length - 1]!
    await store.keys.insert({ orgId: 'org-demo-realty', name: 'Demo CRM', prefix: 'il_test_demo', hash: 'a'.repeat(64), scopes: ['deals:read'], mode: 'test', createdBy: 'user-demo-owner', revokedAt: null, revokedBy: null, lastUsedAt: null })
    const rows = await db.superuser(`select org_id::text as org, name from api_records.keys`)
    expect(rows).toEqual([{ org: uuidOf('org-demo-realty'), name: 'Demo CRM' }])
    expect((await store.keys.list('org-demo-realty')).map((row) => row.orgId)).toEqual(['org-demo-realty'])
  }, 120_000)
})
