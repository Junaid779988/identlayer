/**
 * The API's own records on Postgres: the ApiStore of
 * packages/core/src/platform/api-store.ts (its specification) on the tables of
 * supabase/migrations/20261210201000_api_records.sql. Closes open question 75.
 *
 * Every statement runs as `service_role`, as the API does (apiCtxBase in
 * apps/compliance/src/server/api/deps.ts): the tables are closed to everyone
 * signed in, so the settings page reaches them only through the use-cases,
 * after requireApiAdmin has checked the person on their own store.
 *
 * Differences from the local store, each one a rule the database keeps:
 *  - ids and organisation ids are uuids; reading one that is not finds nothing,
 *    writing one throws StoreValueError;
 *  - the request log cannot be changed or removed (IL001), a key is revoked
 *    once, an endpoint turned off once, and a delivery's attempts are only
 *    added to.
 * Lists come newest first; rows written at the same time keep the order they
 * were written in, as in the local store.
 */
import { randomUUID } from 'node:crypto'
import {
  ApiRowNotFoundError,
  type ApiKeyRow,
  type ApiRequestRow,
  type ApiStore,
  type IdempotencyRow,
  type WebhookDeliveryRow,
  type WebhookEndpointRow,
  type WebhookSnapshot,
} from '@identlayer/core'
import { StoreValueError } from './postgres-store'
import { isUuid, type SqlClient, type SqlParam, type SqlTx } from './sql'

export interface PostgresApiStoreOptions {
  /** The clock for rows written without a time, and for the 24 hour idempotency window. Default: the database's own clock for rows, Date for the window. */
  now?: () => Date
  newId?: () => string
}

const TS = (col: string, alias: string) => `to_char(${col} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "${alias}"`

const KEY_SELECT = [
  'id::text as "id"',
  'org_id::text as "orgId"',
  'name as "name"',
  'prefix as "prefix"',
  'hash as "hash"',
  'to_jsonb(scopes)::text as "scopes"',
  'mode as "mode"',
  'created_by as "createdBy"',
  TS('created_at', 'createdAt'),
  TS('revoked_at', 'revokedAt'),
  'revoked_by as "revokedBy"',
  TS('last_used_at', 'lastUsedAt'),
].join(', ')

const ENDPOINT_SELECT = [
  'id::text as "id"',
  'org_id::text as "orgId"',
  'url as "url"',
  'description as "description"',
  'to_jsonb(events)::text as "events"',
  'secret as "secret"',
  'created_by as "createdBy"',
  TS('created_at', 'createdAt'),
  TS('disabled_at', 'disabledAt'),
  'disabled_by as "disabledBy"',
].join(', ')

const DELIVERY_SELECT = [
  'id::text as "id"',
  'org_id::text as "orgId"',
  'endpoint_id::text as "endpointId"',
  'event_id as "eventId"',
  'event_type as "eventType"',
  'body as "body"',
  TS('created_at', 'createdAt'),
  'state as "state"',
  'attempts::text as "attempts"',
  TS('next_attempt_at', 'nextAttemptAt'),
].join(', ')

const REQUEST_SELECT = [
  'id::text as "id"',
  'org_id::text as "orgId"',
  'key_id::text as "keyId"',
  'key_prefix as "keyPrefix"',
  'method as "method"',
  'route as "route"',
  'status::text as "status"',
  'request_id as "requestId"',
  TS('at', 'at'),
  'replayed::text as "replayed"',
].join(', ')

type Raw = Record<string, unknown>

const str = (value: unknown): string | null => (value === null || value === undefined ? null : String(value))
const json = <T>(value: unknown): T => JSON.parse(String(value)) as T

function keyRow(raw: Raw): ApiKeyRow {
  return {
    id: String(raw['id']),
    orgId: String(raw['orgId']),
    name: String(raw['name']),
    prefix: String(raw['prefix']),
    hash: String(raw['hash']),
    scopes: json(raw['scopes']),
    mode: String(raw['mode']) as ApiKeyRow['mode'],
    createdBy: String(raw['createdBy']),
    createdAt: String(raw['createdAt']),
    revokedAt: str(raw['revokedAt']),
    revokedBy: str(raw['revokedBy']),
    lastUsedAt: str(raw['lastUsedAt']),
  }
}

function endpointRow(raw: Raw): WebhookEndpointRow {
  return {
    id: String(raw['id']),
    orgId: String(raw['orgId']),
    url: String(raw['url']),
    description: str(raw['description']),
    events: json(raw['events']),
    secret: String(raw['secret']),
    createdBy: String(raw['createdBy']),
    createdAt: String(raw['createdAt']),
    disabledAt: str(raw['disabledAt']),
    disabledBy: str(raw['disabledBy']),
  }
}

function deliveryRow(raw: Raw): WebhookDeliveryRow {
  return {
    id: String(raw['id']),
    orgId: String(raw['orgId']),
    endpointId: String(raw['endpointId']),
    eventId: String(raw['eventId']),
    eventType: String(raw['eventType']) as WebhookDeliveryRow['eventType'],
    body: String(raw['body']),
    createdAt: String(raw['createdAt']),
    state: String(raw['state']) as WebhookDeliveryRow['state'],
    attempts: json(raw['attempts']),
    nextAttemptAt: str(raw['nextAttemptAt']),
  }
}

function requestRow(raw: Raw): ApiRequestRow {
  return {
    id: String(raw['id']),
    orgId: String(raw['orgId']),
    keyId: String(raw['keyId']),
    keyPrefix: String(raw['keyPrefix']),
    method: String(raw['method']),
    route: String(raw['route']),
    status: Number(raw['status']),
    requestId: String(raw['requestId']),
    at: String(raw['at']),
    replayed: raw['replayed'] === 'true' || raw['replayed'] === true,
  }
}

function uuidOrThrow(value: unknown, what: string): string {
  if (!isUuid(value)) throw new StoreValueError(`${what} must be a uuid in the Postgres API store`)
  return value.toLowerCase()
}

/** A JSON value as text for a jsonb parameter. `undefined` (a body never set) is stored as null. */
const jsonParam = (value: unknown): SqlParam => (value === undefined ? null : JSON.stringify(value))

export function createPostgresApiStore(client: SqlClient, options: PostgresApiStoreOptions = {}): ApiStore {
  const newId = options.newId ?? randomUUID
  const clock = options.now

  async function run<T>(fn: (tx: SqlTx) => Promise<T>): Promise<T> {
    return client.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'service_role', true)`, [JSON.stringify({ role: 'service_role' })])
      return fn(tx)
    })
  }

  const query = (text: string, params: SqlParam[] = []) => run((tx) => tx.query(text, params))

  /** The time a new row is written at: the given one, the store's clock, or the database's. */
  const at = (given: string | undefined): SqlParam => given ?? clock?.().toISOString() ?? null
  const atSql = (n: number) => `coalesce($${n}::text::timestamptz, now())`

  async function one<T>(rows: Raw[], map: (raw: Raw) => T): Promise<T | null> {
    const [row] = rows
    return row === undefined ? null : map(row)
  }

  async function changed<T>(rows: Raw[], map: (raw: Raw) => T): Promise<T> {
    const [row] = rows
    if (row === undefined) throw new ApiRowNotFoundError()
    return map(row)
  }

  /** One delivery row, in the transaction given. */
  async function insertDelivery(tx: SqlTx, row: Parameters<ApiStore['deliveries']['insert']>[0]): Promise<WebhookDeliveryRow> {
    const rows = await tx.query(
          `insert into api_records.webhook_deliveries (id, org_id, endpoint_id, event_id, event_type, body, created_at, state, attempts, next_attempt_at)
           values ($1::text::uuid, $2::text::uuid, $3::text::uuid, $4, $5, $6, ${atSql(7)}, $8, $9::text::jsonb, $10::text::timestamptz)
           returning ${DELIVERY_SELECT}`,
          [
            uuidOrThrow(row.id ?? newId(), 'A delivery id'),
            uuidOrThrow(row.orgId, 'An organisation id'),
            uuidOrThrow(row.endpointId, 'An endpoint id'),
            row.eventId,
            row.eventType,
            row.body,
            at(row.createdAt),
            row.state,
            JSON.stringify(row.attempts),
            row.nextAttemptAt,
          ],
        )
    return changed(rows, deliveryRow)
  }

  /** Sets only the fields given; a field given as null is set to null. */
  function setList(patch: Record<string, unknown>, columns: Record<string, { col: string; cast: string }>, params: SqlParam[]): string[] {
    const sets: string[] = []
    for (const [field, value] of Object.entries(patch)) {
      const column = columns[field]
      if (column === undefined || value === undefined) continue
      params.push(column.cast === 'jsonb' ? jsonParam(value) : value === null ? null : String(value))
      sets.push(`${column.col} = $${params.length}::text::${column.cast}`)
    }
    return sets
  }

  async function update<T>(table: string, select: string, orgId: string, id: string, sets: string[], params: SqlParam[], map: (raw: Raw) => T): Promise<T> {
    if (!isUuid(orgId) || !isUuid(id)) throw new ApiRowNotFoundError()
    const n = params.length
    const statement =
      sets.length === 0
        ? `select ${select} from api_records.${table} where id = $${n + 1}::text::uuid and org_id = $${n + 2}::text::uuid`
        : `update api_records.${table} set ${sets.join(', ')} where id = $${n + 1}::text::uuid and org_id = $${n + 2}::text::uuid returning ${select}`
    return changed(await query(statement, [...params, id, orgId]), map)
  }

  return {
    keys: {
      async insert(row) {
        const params: SqlParam[] = [
          uuidOrThrow(row.id ?? newId(), 'A key id'),
          uuidOrThrow(row.orgId, 'An organisation id'),
          row.name,
          row.prefix,
          row.hash,
          JSON.stringify(row.scopes),
          row.mode,
          row.createdBy,
          at(row.createdAt),
          row.revokedAt,
          row.revokedBy,
          row.lastUsedAt,
        ]
        const rows = await query(
          `insert into api_records.keys (id, org_id, name, prefix, hash, scopes, mode, created_by, created_at, revoked_at, revoked_by, last_used_at)
           values ($1::text::uuid, $2::text::uuid, $3, $4, $5, array(select jsonb_array_elements_text($6::text::jsonb)), $7, $8, ${atSql(9)}, $10::text::timestamptz, $11, $12::text::timestamptz)
           returning ${KEY_SELECT}`,
          params,
        )
        return changed(rows, keyRow)
      },
      async get(orgId, id) {
        if (!isUuid(orgId) || !isUuid(id)) return null
        return one(await query(`select ${KEY_SELECT} from api_records.keys where id = $1::text::uuid and org_id = $2::text::uuid`, [id, orgId]), keyRow)
      },
      async byHash(hash) {
        return one(await query(`select ${KEY_SELECT} from api_records.keys where hash = $1::text`, [hash]), keyRow)
      },
      async list(orgId) {
        if (!isUuid(orgId)) return []
        return (await query(`select ${KEY_SELECT} from api_records.keys where org_id = $1::text::uuid order by created_at desc, ord`, [orgId])).map(keyRow)
      },
      async update(orgId, id, patch) {
        const params: SqlParam[] = []
        const sets = setList(patch, { revokedAt: { col: 'revoked_at', cast: 'timestamptz' }, revokedBy: { col: 'revoked_by', cast: 'text' }, lastUsedAt: { col: 'last_used_at', cast: 'timestamptz' } }, params)
        return update('keys', KEY_SELECT, orgId, id, sets, params, keyRow)
      },
    },
    endpoints: {
      async insert(row) {
        const rows = await query(
          `insert into api_records.webhook_endpoints (id, org_id, url, description, events, secret, created_by, created_at, disabled_at, disabled_by)
           values ($1::text::uuid, $2::text::uuid, $3, $4, array(select jsonb_array_elements_text($5::text::jsonb)), $6, $7, ${atSql(8)}, $9::text::timestamptz, $10)
           returning ${ENDPOINT_SELECT}`,
          [
            uuidOrThrow(row.id ?? newId(), 'An endpoint id'),
            uuidOrThrow(row.orgId, 'An organisation id'),
            row.url,
            row.description,
            JSON.stringify(row.events),
            row.secret,
            row.createdBy,
            at(row.createdAt),
            row.disabledAt,
            row.disabledBy,
          ],
        )
        return changed(rows, endpointRow)
      },
      async get(orgId, id) {
        if (!isUuid(orgId) || !isUuid(id)) return null
        return one(await query(`select ${ENDPOINT_SELECT} from api_records.webhook_endpoints where id = $1::text::uuid and org_id = $2::text::uuid`, [id, orgId]), endpointRow)
      },
      async list(orgId) {
        if (!isUuid(orgId)) return []
        return (await query(`select ${ENDPOINT_SELECT} from api_records.webhook_endpoints where org_id = $1::text::uuid order by created_at desc, ord`, [orgId])).map(endpointRow)
      },
      async update(orgId, id, patch) {
        const params: SqlParam[] = []
        const sets = setList(patch, { disabledAt: { col: 'disabled_at', cast: 'timestamptz' }, disabledBy: { col: 'disabled_by', cast: 'text' } }, params)
        return update('webhook_endpoints', ENDPOINT_SELECT, orgId, id, sets, params, endpointRow)
      },
      async orgsEnabled() {
        return (await query(`select distinct org_id::text as "orgId" from api_records.webhook_endpoints where disabled_at is null order by 1`)).map((row) => String(row['orgId']))
      },
    },
    deliveries: {
      async insert(row) {
        return run((tx) => insertDelivery(tx, row))
      },
      async get(orgId, id) {
        if (!isUuid(orgId) || !isUuid(id)) return null
        return one(await query(`select ${DELIVERY_SELECT} from api_records.webhook_deliveries where id = $1::text::uuid and org_id = $2::text::uuid`, [id, orgId]), deliveryRow)
      },
      async list(orgId, where) {
        if (!isUuid(orgId)) return []
        if (where?.endpointId !== undefined && !isUuid(where.endpointId)) return []
        const params: SqlParam[] = [orgId]
        let filter = ''
        if (where?.endpointId !== undefined) {
          params.push(where.endpointId)
          filter = ` and endpoint_id = $2::text::uuid`
        }
        return (await query(`select ${DELIVERY_SELECT} from api_records.webhook_deliveries where org_id = $1::text::uuid${filter} order by created_at desc, ord`, params)).map(deliveryRow)
      },
      async update(orgId, id, patch) {
        const params: SqlParam[] = []
        const sets = setList(
          patch,
          { state: { col: 'state', cast: 'text' }, attempts: { col: 'attempts', cast: 'jsonb' }, nextAttemptAt: { col: 'next_attempt_at', cast: 'timestamptz' } },
          params,
        )
        /* Recording an attempt, or any other change, ends the lease (20261210254000_webhook_delivery_lease.sql). */
        sets.push('lease_until = null')
        return update('webhook_deliveries', DELIVERY_SELECT, orgId, id, sets, params, deliveryRow)
      },
      async lease(orgId, id, options) {
        if (!isUuid(orgId) || !isUuid(id)) return null
        /*
         * One conditional update: under read committed a second dispatch
         * waits for the row lock, then reads the new lease_until and matches
         * nothing.
         */
        const rows = await query(
          `update api_records.webhook_deliveries set lease_until = $3::text::timestamptz
           where id = $1::text::uuid and org_id = $2::text::uuid
             and (lease_until is null or lease_until <= $4::text::timestamptz)
             and (not $5::text::boolean or (state in ('pending', 'retrying') and next_attempt_at is not null and next_attempt_at <= $4::text::timestamptz))
           returning ${DELIVERY_SELECT}`,
          [id, orgId, options.until.toISOString(), options.now.toISOString(), String(options.due)],
        )
        return one(rows, deliveryRow)
      },
      async renewLease(orgId, id, options) {
        if (!isUuid(orgId) || !isUuid(id)) return false
        /* Extends only the lease this dispatch was given: a row whose lease ended or was taken again matches nothing. */
        const rows = await query(
          `update api_records.webhook_deliveries set lease_until = $3::text::timestamptz
           where id = $1::text::uuid and org_id = $2::text::uuid and lease_until = $4::text::timestamptz
           returning id::text as id`,
          [id, orgId, options.until.toISOString(), options.held.toISOString()],
        )
        return rows.length === 1
      },
      async recordAttempt(orgId, id, options) {
        if (!isUuid(orgId) || !isUuid(id)) return null
        /*
         * The lease check and the record are one conditional update returning
         * the row: under read committed a dispatch that took the delivery
         * after this lease ran out holds a different lease_until, so this
         * matches nothing. It also ends the lease.
         */
        const rows = await query(
          `update api_records.webhook_deliveries
           set attempts = $4::text::jsonb, state = $5::text, next_attempt_at = $6::text::timestamptz, lease_until = null
           where id = $1::text::uuid and org_id = $2::text::uuid and lease_until = $3::text::timestamptz
           returning ${DELIVERY_SELECT}`,
          [id, orgId, options.held.toISOString(), JSON.stringify(options.patch.attempts), options.patch.state, options.patch.nextAttemptAt],
        )
        return one(rows, deliveryRow)
      },
      async orgsWithWork(now) {
        const rows = await query(
          `select distinct org_id::text as "orgId" from api_records.webhook_deliveries
           where state in ('pending', 'retrying') and next_attempt_at is not null and next_attempt_at <= $1::text::timestamptz order by 1`,
          [now.toISOString()],
        )
        return rows.map((row) => String(row['orgId']))
      },
    },
    idempotency: {
      async get(orgId, key) {
        if (!isUuid(orgId)) return null
        const rows = await query(
          `select org_id::text as "orgId", key, fingerprint, state, status::text as status, body, ${TS('created_at', 'createdAt')}
           from api_records.idempotency where org_id = $1::text::uuid and key = $2::text`,
          [orgId, key],
        )
        return one(rows, (raw): IdempotencyRow => ({
          orgId: String(raw['orgId']),
          key: String(raw['key']),
          fingerprint: String(raw['fingerprint']),
          state: String(raw['state']) as IdempotencyRow['state'],
          status: raw['status'] === null || raw['status'] === undefined ? null : Number(raw['status']),
          body: raw['body'] === null || raw['body'] === undefined ? null : (JSON.parse(String(raw['body'])) as unknown),
          createdAt: String(raw['createdAt']),
        }))
      },
      async put(row) {
        const orgId = uuidOrThrow(row.orgId, 'An organisation id')
        const cutoff = new Date((clock?.() ?? new Date()).getTime() - 24 * 60 * 60 * 1000).toISOString()
        await run(async (tx) => {
          /* As the local store: the answer for this key replaces the last one, and answers older than a day go. */
          await tx.query(`delete from api_records.idempotency where (org_id = $1::text::uuid and key = $2::text) or created_at < $3::text::timestamptz`, [orgId, row.key, cutoff])
          await tx.query(
            `insert into api_records.idempotency (org_id, key, fingerprint, state, status, body, created_at)
             values ($1::text::uuid, $2::text, $3::text, $4::text, $5::text::integer, $6::text, $7::text::timestamptz)`,
            [orgId, row.key, row.fingerprint, row.state, row.status === null ? null : String(row.status), jsonParam(row.body), row.createdAt],
          )
        })
      },
      async claim(row, seen) {
        const orgId = uuidOrThrow(row.orgId, 'An organisation id')
        const values = [orgId, row.key, row.fingerprint, row.state, row.status === null ? null : String(row.status), jsonParam(row.body), row.createdAt]
        /*
         * One statement decides: an insert that does nothing when the key is
         * taken, or an update only of the row `seen` read. A second request
         * waits for the first's row and then finds it changed (Postgres reads
         * the newest row again before an update, and an insert on conflict
         * waits for the other insert), so exactly one of them gets the row.
         */
        const rows =
          seen === null
            ? await query(
                `insert into api_records.idempotency (org_id, key, fingerprint, state, status, body, created_at)
                 values ($1::text::uuid, $2::text, $3::text, $4::text, $5::text::integer, $6::text, $7::text::timestamptz)
                 on conflict (org_id, key) do nothing returning 1 as claimed`,
                values,
              )
            : await query(
                `update api_records.idempotency
                 set fingerprint = $3::text, state = $4::text, status = $5::text::integer, body = $6::text, created_at = $7::text::timestamptz
                 where org_id = $1::text::uuid and key = $2::text
                   and created_at = $8::text::timestamptz and state = $9::text and fingerprint = $10::text
                 returning 1 as claimed`,
                [...values, seen.createdAt, seen.state, seen.fingerprint],
              )
        return rows.length === 1
      },
    },
    requests: {
      async append(row) {
        const rows = await query(
          `insert into api_records.requests (id, org_id, key_id, key_prefix, method, route, status, request_id, at, replayed)
           values ($1::text::uuid, $2::text::uuid, $3::text::uuid, $4, $5, $6, $7::text::integer, $8, $9::text::timestamptz, $10::text::boolean)
           returning ${REQUEST_SELECT}`,
          [
            uuidOrThrow(row.id ?? newId(), 'A request id'),
            uuidOrThrow(row.orgId, 'An organisation id'),
            uuidOrThrow(row.keyId, 'A key id'),
            row.keyPrefix,
            row.method,
            row.route,
            String(row.status),
            row.requestId,
            row.at,
            String(row.replayed),
          ],
        )
        return changed(rows, requestRow)
      },
      async list(orgId, options = {}) {
        if (!isUuid(orgId)) return []
        if (options.keyId !== undefined && !isUuid(options.keyId)) return []
        const params: SqlParam[] = [orgId]
        let filter = ''
        if (options.keyId !== undefined) {
          params.push(options.keyId)
          filter = ` and key_id = $${params.length}::text::uuid`
        }
        let limit = ''
        if (options.limit !== undefined) {
          params.push(String(Math.max(0, Math.floor(options.limit))))
          limit = ` limit $${params.length}::text::integer`
        }
        return (await query(`select ${REQUEST_SELECT} from api_records.requests where org_id = $1::text::uuid${filter} order by at desc, ord${limit}`, params)).map(requestRow)
      },
    },
    snapshots: {
      async get(orgId) {
        if (!isUuid(orgId)) return null
        return one(await query(`select snapshot::text as snapshot from api_records.snapshots where org_id = $1::text::uuid`, [orgId]), (raw) => JSON.parse(String(raw['snapshot'])) as WebhookSnapshot)
      },
      async put(orgId, snapshot) {
        await query(
          `insert into api_records.snapshots (org_id, snapshot, updated_at) values ($1::text::uuid, $2::text::jsonb, now())
           on conflict (org_id) do update set snapshot = excluded.snapshot, updated_at = excluded.updated_at`,
          [uuidOrThrow(orgId, 'An organisation id'), JSON.stringify(snapshot)],
        )
      },
      async advance(orgId, seen, next, deliveries) {
        const org = uuidOrThrow(orgId, 'An organisation id')
        return run(async (tx) => {
          /*
           * Moved only from the snapshot that was read: an insert that does
           * nothing when one exists, or an update only while the stored one
           * equals `seen` (jsonb equality). A second dispatch waits for the
           * first's row and then finds it changed, so it queues nothing.
           */
          const moved =
            seen === null
              ? await tx.query(
                  `insert into api_records.snapshots (org_id, snapshot, updated_at) values ($1::text::uuid, $2::text::jsonb, now())
                   on conflict (org_id) do nothing returning 1 as moved`,
                  [org, JSON.stringify(next)],
                )
              : await tx.query(
                  `update api_records.snapshots set snapshot = $2::text::jsonb, updated_at = now()
                   where org_id = $1::text::uuid and snapshot = $3::text::jsonb returning 1 as moved`,
                  [org, JSON.stringify(next), JSON.stringify(seen)],
                )
          if (moved.length !== 1) return false
          for (const row of deliveries) await insertDelivery(tx, { ...row, orgId: org })
          return true
        })
      },
    },
  }
}
