/**
 * Where the API keeps its own records: keys, webhook endpoints, deliveries,
 * idempotency answers, the request log and the last webhook snapshot.
 *
 * In memory, with optional JSON persistence for the `local` data mode, like
 * ./local-store.ts. The request log is append-only: there is no update or
 * remove for it. Keys and endpoints are never deleted: revoking or turning
 * one off sets a time, so the record of who made and stopped it stays.
 *
 * A Postgres version belongs with the Supabase store (docs/SCHEMA_PROPOSAL.md
 * and docs/API.md): this module is its specification.
 */
import { randomUUID } from 'node:crypto'
import type { ApiKeyMode, ApiScope } from './api-keys'
import type { IdempotencyRecord } from './api-idempotency'
import type { DeliveryAttempt, DeliveryState } from './webhook-delivery'
import type { WebhookEventType, WebhookSnapshot } from './webhook-events'

export interface ApiKeyRow {
  id: string
  orgId: string
  name: string
  prefix: string
  /** SHA-256 of the key. The key itself is never stored. */
  hash: string
  scopes: ApiScope[]
  mode: ApiKeyMode
  createdBy: string
  createdAt: string
  revokedAt: string | null
  revokedBy: string | null
  lastUsedAt: string | null
}

export interface WebhookEndpointRow {
  id: string
  orgId: string
  url: string
  description: string | null
  events: WebhookEventType[]
  /** Needed to sign each delivery, so it is kept. Shown once, when the endpoint is made. */
  secret: string
  createdBy: string
  createdAt: string
  disabledAt: string | null
  disabledBy: string | null
}

export interface WebhookDeliveryRow {
  id: string
  orgId: string
  endpointId: string
  eventId: string
  eventType: WebhookEventType
  /** The exact JSON sent, so a redelivery sends the same bytes under a fresh signature. */
  body: string
  createdAt: string
  state: DeliveryState
  attempts: DeliveryAttempt[]
  nextAttemptAt: string | null
}

export interface ApiRequestRow {
  id: string
  orgId: string
  keyId: string
  keyPrefix: string
  method: string
  /** The route as documented, for example `/v1/deals/{dealId}`. Never a query string. */
  route: string
  status: number
  requestId: string
  at: string
  /** True when the answer was an idempotent replay. */
  replayed: boolean
}

export interface IdempotencyRow extends IdempotencyRecord {
  orgId: string
  key: string
}

type New<T> = Omit<T, 'id' | 'createdAt'> & { id?: string; createdAt?: string }

export interface ApiStore {
  keys: {
    insert(row: New<ApiKeyRow>): Promise<ApiKeyRow>
    get(orgId: string, id: string): Promise<ApiKeyRow | null>
    byHash(hash: string): Promise<ApiKeyRow | null>
    list(orgId: string): Promise<ApiKeyRow[]>
    update(orgId: string, id: string, patch: Partial<Pick<ApiKeyRow, 'revokedAt' | 'revokedBy' | 'lastUsedAt'>>): Promise<ApiKeyRow>
  }
  endpoints: {
    insert(row: New<WebhookEndpointRow>): Promise<WebhookEndpointRow>
    get(orgId: string, id: string): Promise<WebhookEndpointRow | null>
    list(orgId: string): Promise<WebhookEndpointRow[]>
    update(orgId: string, id: string, patch: Partial<Pick<WebhookEndpointRow, 'disabledAt' | 'disabledBy'>>): Promise<WebhookEndpointRow>
    /** Organisations with at least one endpoint turned on. For the webhook job. */
    orgsEnabled(): Promise<string[]>
  }
  deliveries: {
    insert(row: New<WebhookDeliveryRow>): Promise<WebhookDeliveryRow>
    get(orgId: string, id: string): Promise<WebhookDeliveryRow | null>
    list(orgId: string, where?: { endpointId?: string }): Promise<WebhookDeliveryRow[]>
    update(orgId: string, id: string, patch: Partial<Pick<WebhookDeliveryRow, 'state' | 'attempts' | 'nextAttemptAt'>>): Promise<WebhookDeliveryRow>
    /** Organisations with a delivery waiting at or before `now`. */
    orgsWithWork(now: Date): Promise<string[]>
    /**
     * Takes the delivery for one attempt, in one step: the row as it stands
     * now, or null when another dispatch holds an unexpired lease on it, or
     * (with `due`) when it is no longer waiting at `now`. The lease lasts
     * until `until` and ends with the next `update` of the row. Two
     * dispatches at once must never send one delivery twice (hardening,
     * 10 December 2026).
     */
    lease(orgId: string, id: string, options: { now: Date; until: Date; due: boolean }): Promise<WebhookDeliveryRow | null>
    /**
     * Extends a lease this dispatch still holds, in one step: moves it from
     * `held` (the end it was given) to `until`. False when the lease is no
     * longer `held`: it ended with an update, or another dispatch took the
     * delivery after it ran out. A dispatch renews while its send is in
     * flight, so a send slower than the lease is not taken by a second
     * dispatch and sent twice (console pass, 10 December 2026).
     */
    renewLease(orgId: string, id: string, options: { held: Date; until: Date }): Promise<boolean>
    /**
     * Records an attempt only while the lease is still `held`, in one step:
     * the check and the write are one conditional update that returns the
     * row, and it ends the lease. Null when the lease was lost (it ran out
     * and another dispatch took the delivery). A lost-lease send that checked
     * first and wrote second could record over the dispatch that now holds
     * the delivery (dates and webhooks pass, 10 December 2026).
     */
    recordAttempt(
      orgId: string,
      id: string,
      options: { held: Date; patch: Pick<WebhookDeliveryRow, 'state' | 'attempts' | 'nextAttemptAt'> },
    ): Promise<WebhookDeliveryRow | null>
  }
  idempotency: {
    get(orgId: string, key: string): Promise<IdempotencyRow | null>
    put(row: IdempotencyRow): Promise<void>
    /**
     * Writes `row` only if the stored answer for its key is still `seen` (what
     * `get` returned, or null for none), in one step. False when another
     * request wrote first: two requests sent at once with the same key must
     * not both run (review, 10 December 2026).
     */
    claim(row: IdempotencyRow, seen: IdempotencyRow | null): Promise<boolean>
  }
  /** Append-only. */
  requests: {
    append(row: Omit<ApiRequestRow, 'id'> & { id?: string }): Promise<ApiRequestRow>
    list(orgId: string, options?: { limit?: number; keyId?: string }): Promise<ApiRequestRow[]>
  }
  snapshots: {
    get(orgId: string): Promise<WebhookSnapshot | null>
    put(orgId: string, snapshot: WebhookSnapshot): Promise<void>
    /**
     * Moves the snapshot from `seen` (what `get` returned, or null for none)
     * to `next` and queues `deliveries`, in one step. False, with nothing
     * written, when another dispatch moved it first: two dispatches at once
     * must not queue the same change twice under two event ids (review,
     * 10 December 2026).
     */
    advance(orgId: string, seen: WebhookSnapshot | null, next: WebhookSnapshot, deliveries: Array<New<WebhookDeliveryRow>>): Promise<boolean>
  }
}

export class ApiRowNotFoundError extends Error {
  constructor() {
    super('Not found')
    this.name = 'ApiRowNotFoundError'
  }
}

export const API_STORE_VERSION = 1

interface ApiStoreFile {
  version: number
  keys: ApiKeyRow[]
  endpoints: WebhookEndpointRow[]
  deliveries: WebhookDeliveryRow[]
  idempotency: IdempotencyRow[]
  requests: ApiRequestRow[]
  snapshots: Record<string, WebhookSnapshot>
  /** Delivery id to the end of its lease. Absent in files written before leases. */
  leases?: Record<string, string>
}

const copy = <T>(value: T): T => structuredClone(value)
const newestFirst = <T extends { createdAt?: string; at?: string }>(a: T, b: T): number => {
  const left = a.createdAt ?? a.at ?? ''
  const right = b.createdAt ?? b.at ?? ''
  return left < right ? 1 : left > right ? -1 : 0
}

export async function createApiStore(options: { path?: string; now?: () => Date; newId?: () => string } = {}): Promise<ApiStore> {
  const now = options.now ?? (() => new Date())
  const newId = options.newId ?? randomUUID
  const data: ApiStoreFile = { version: API_STORE_VERSION, keys: [], endpoints: [], deliveries: [], idempotency: [], requests: [], snapshots: {} }
  const path = options.path
  let writes: Promise<void> = Promise.resolve()

  if (path !== undefined) {
    const fs = await import('node:fs/promises')
    let text: string | null = null
    try {
      text = await fs.readFile(/*turbopackIgnore: true*/ path, 'utf8')
    } catch (error) {
      if ((error as { code?: string }).code !== 'ENOENT') throw error
    }
    if (text !== null && text.trim().length > 0) {
      const file = JSON.parse(text) as ApiStoreFile
      if (file.version !== API_STORE_VERSION) throw new Error('The API store file has an unknown version')
      Object.assign(data, file)
    }
  }

  function save(): Promise<void> {
    if (path === undefined) return Promise.resolve()
    const snapshot = JSON.stringify(data)
    const next = writes.then(async () => {
      const fs = await import('node:fs/promises')
      const temp = `${path}.tmp`
      await fs.writeFile(/*turbopackIgnore: true*/ temp, snapshot, 'utf8')
      await fs.rename(/*turbopackIgnore: true*/ temp, path)
    })
    writes = next.catch(() => undefined)
    return next
  }

  function stamp<T extends { id: string; createdAt: string }>(row: New<T>): T {
    return { ...copy(row), id: row.id ?? newId(), createdAt: row.createdAt ?? now().toISOString() } as T
  }

  function find<T extends { orgId: string; id: string }>(rows: T[], orgId: string, id: string): T | undefined {
    return rows.find((row) => row.orgId === orgId && row.id === id)
  }

  async function patch<T extends { orgId: string; id: string }>(rows: T[], orgId: string, id: string, changes: Partial<T>): Promise<T> {
    const row = find(rows, orgId, id)
    if (row === undefined) throw new ApiRowNotFoundError()
    Object.assign(row, copy(changes))
    await save()
    return copy(row)
  }

  return {
    keys: {
      async insert(row) {
        const stored = stamp<ApiKeyRow>(row)
        data.keys.push(stored)
        await save()
        return copy(stored)
      },
      get: async (orgId, id) => copy(find(data.keys, orgId, id) ?? null),
      byHash: async (hash) => copy(data.keys.find((row) => row.hash === hash) ?? null),
      list: async (orgId) => copy(data.keys.filter((row) => row.orgId === orgId).sort(newestFirst)),
      update: (orgId, id, changes) => patch<ApiKeyRow>(data.keys, orgId, id, changes),
    },
    endpoints: {
      async insert(row) {
        const stored = stamp<WebhookEndpointRow>(row)
        data.endpoints.push(stored)
        await save()
        return copy(stored)
      },
      get: async (orgId, id) => copy(find(data.endpoints, orgId, id) ?? null),
      list: async (orgId) => copy(data.endpoints.filter((row) => row.orgId === orgId).sort(newestFirst)),
      update: (orgId, id, changes) => patch<WebhookEndpointRow>(data.endpoints, orgId, id, changes),
      orgsEnabled: async () => [...new Set(data.endpoints.filter((row) => row.disabledAt === null).map((row) => row.orgId))],
    },
    deliveries: {
      async insert(row) {
        const stored = stamp<WebhookDeliveryRow>(row)
        data.deliveries.push(stored)
        await save()
        return copy(stored)
      },
      get: async (orgId, id) => copy(find(data.deliveries, orgId, id) ?? null),
      list: async (orgId, where) =>
        copy(data.deliveries.filter((row) => row.orgId === orgId && (where?.endpointId === undefined || row.endpointId === where.endpointId)).sort(newestFirst)),
      async update(orgId, id, changes) {
        /* Recording an attempt, or any other change, ends the lease. */
        if (find(data.deliveries, orgId, id) !== undefined && data.leases !== undefined) delete data.leases[id]
        return patch<WebhookDeliveryRow>(data.deliveries, orgId, id, changes)
      },
      async lease(orgId, id, options) {
        /* Check and take with no await between them, so nothing else runs in the middle. */
        const row = find(data.deliveries, orgId, id)
        if (row === undefined) return null
        const leases = (data.leases ??= {})
        const held = leases[id]
        if (held !== undefined && Date.parse(held) > options.now.getTime()) return null
        if (options.due && !((row.state === 'pending' || row.state === 'retrying') && row.nextAttemptAt !== null && Date.parse(row.nextAttemptAt) <= options.now.getTime())) return null
        leases[id] = options.until.toISOString()
        await save()
        return copy(row)
      },
      async renewLease(orgId, id, options) {
        /* Compare and extend with no await between them, so nothing else runs in the middle. */
        if (find(data.deliveries, orgId, id) === undefined || data.leases === undefined) return false
        if (data.leases[id] !== options.held.toISOString()) return false
        data.leases[id] = options.until.toISOString()
        await save()
        return true
      },
      async recordAttempt(orgId, id, options) {
        /* Compare, write and end the lease with no await between them, so nothing else runs in the middle. */
        const row = find(data.deliveries, orgId, id)
        if (row === undefined || data.leases === undefined || data.leases[id] !== options.held.toISOString()) return null
        delete data.leases[id]
        Object.assign(row, copy(options.patch))
        await save()
        return copy(row)
      },
      async orgsWithWork(at) {
        const due = data.deliveries.filter((row) => (row.state === 'pending' || row.state === 'retrying') && row.nextAttemptAt !== null && Date.parse(row.nextAttemptAt) <= at.getTime())
        return [...new Set(due.map((row) => row.orgId))]
      },
    },
    idempotency: {
      get: async (orgId, key) => copy(data.idempotency.find((row) => row.orgId === orgId && row.key === key) ?? null),
      async put(row) {
        const cutoff = now().getTime() - 24 * 60 * 60 * 1000
        data.idempotency = data.idempotency.filter((item) => !(item.orgId === row.orgId && item.key === row.key) && Date.parse(item.createdAt) >= cutoff)
        data.idempotency.push(copy(row))
        await save()
      },
      async claim(row, seen) {
        /* Compare and write with no await between them, so nothing else runs in the middle. */
        const current = data.idempotency.find((item) => item.orgId === row.orgId && item.key === row.key) ?? null
        const same =
          current === null || seen === null
            ? current === seen
            : current.createdAt === seen.createdAt && current.state === seen.state && current.fingerprint === seen.fingerprint && current.status === seen.status
        if (!same) return false
        const cutoff = now().getTime() - 24 * 60 * 60 * 1000
        data.idempotency = data.idempotency.filter((item) => !(item.orgId === row.orgId && item.key === row.key) && Date.parse(item.createdAt) >= cutoff)
        data.idempotency.push(copy(row))
        await save()
        return true
      },
    },
    requests: {
      async append(row) {
        const stored: ApiRequestRow = { ...copy(row), id: row.id ?? newId() }
        data.requests.push(stored)
        await save()
        return copy(stored)
      },
      async list(orgId, options = {}) {
        const rows = data.requests.filter((row) => row.orgId === orgId && (options.keyId === undefined || row.keyId === options.keyId)).sort(newestFirst)
        return copy(options.limit === undefined ? rows : rows.slice(0, options.limit))
      },
    },
    snapshots: {
      get: async (orgId) => copy(data.snapshots[orgId] ?? null),
      async put(orgId, snapshot) {
        data.snapshots[orgId] = copy(snapshot)
        await save()
      },
      async advance(orgId, seen, next, deliveries) {
        /* Compare and write with no await between them. */
        const current = data.snapshots[orgId] ?? null
        if (JSON.stringify(current) !== JSON.stringify(seen)) return false
        data.snapshots[orgId] = copy(next)
        for (const row of deliveries) data.deliveries.push(stamp<WebhookDeliveryRow>(row))
        await save()
        return true
      },
    },
  }
}
