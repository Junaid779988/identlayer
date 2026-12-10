/**
 * Our billing records (BillingRecords in ./types.ts). Append-only: there is
 * no update and no remove. Each record has a source id (the Stripe event id,
 * or the identifier of a usage report) that is unique across all records, so
 * the same delivery or report is recorded once however often it arrives.
 *
 *  - memory: tests.
 *  - file: local mode, `billing.json` in the data directory.
 *  - Postgres: supabase mode, `app.billing_records`
 *    (supabase/migrations/20261210200100_billing_records.sql). Every call runs
 *    as the service role and joins an open `atomically`, so a record and its
 *    event are written together or not at all.
 */
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { BillingRecord, NewBillingRecord } from '@identlayer/core'
import { sqlState, type SqlClient } from '@identlayer/db'
import type { BillingRecords } from './types'

function fromRows(load: () => BillingRecord[], save: (rows: BillingRecord[]) => void, now: () => Date): BillingRecords {
  /* One write at a time in this process, so two deliveries of the same event cannot both pass the check. */
  let queue: Promise<unknown> = Promise.resolve()
  return {
    append(row: NewBillingRecord) {
      const run = queue.then(() => {
        const rows = load()
        if (rows.some((existing) => existing.sourceId === row.sourceId)) return 'duplicate' as const
        save([...rows, { ...row, id: randomUUID(), recordedAt: now().toISOString() } as BillingRecord])
        return 'recorded' as const
      })
      queue = run.catch(() => undefined)
      return run
    },
    async list(orgId) {
      return load().filter((row) => row.orgId === orgId)
    },
    async orgIds() {
      return [...new Set(load().filter((row) => row.kind === 'subscription').map((row) => row.orgId))]
    },
    async orgOfCustomer(customerId) {
      return load().find((row) => (row.kind === 'subscription' || row.kind === 'usage_reported') && row.customerId === customerId)?.orgId ?? null
    },
  }
}

export function createMemoryBillingRecords(now: () => Date = () => new Date()): BillingRecords {
  let rows: BillingRecord[] = []
  return fromRows(
    () => rows,
    (next) => {
      rows = next
    },
    now,
  )
}

export function createFileBillingRecords(file: string, now: () => Date = () => new Date()): BillingRecords {
  return fromRows(
    () => {
      try {
        const rows = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ file, 'utf8')) as BillingRecord[]
        /* Rows written before snapshots carried the time they were fetched: the time written is the nearest there is. */
        return rows.map((row) => (row.kind === 'subscription' && typeof row.observedAt !== 'string' ? { ...row, observedAt: row.recordedAt } : row))
      } catch {
        return []
      }
    },
    (rows) => {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      const temporary = `${file}.${process.pid}.tmp`
      fs.writeFileSync(temporary, JSON.stringify(rows, null, 2), 'utf8')
      fs.renameSync(temporary, file)
    },
    now,
  )
}

const COLUMNS = `id::text, org_id::text, kind, source_id, customer_id, subscription_id, status, plan_id, quantity::text, managed_service::text,
  to_char(period_start at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as period_start,
  to_char(period_end at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as period_end,
  value::text, to_char(expires_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as expires_at, to_char(observed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as observed_at,
  to_char(recorded_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as recorded_at,
  checkout_key, reason, event_id, event_type, livemode::text`

const text = (raw: unknown): string | null => (raw === null || raw === undefined ? null : String(raw))

function decode(row: Record<string, unknown>): BillingRecord {
  if (row['kind'] === 'checkout_closed') {
    return {
      kind: 'checkout_closed',
      id: String(row['id']),
      orgId: String(row['org_id']),
      sourceId: String(row['source_id']),
      checkoutKey: String(row['checkout_key']),
      reason: row['reason'] === 'cancelled' ? 'cancelled' : 'expired',
      recordedAt: String(row['recorded_at']),
    }
  }
  if (row['kind'] === 'webhook_unmatched') {
    return {
      kind: 'webhook_unmatched',
      id: String(row['id']),
      orgId: String(row['org_id']),
      sourceId: String(row['source_id']),
      eventId: String(row['event_id']),
      eventType: String(row['event_type']),
      livemode: row['livemode'] === 'true',
      reason: String(row['reason']) as 'no_organisation' | 'unknown_organisation' | 'malformed_organisation_id',
      recordedAt: String(row['recorded_at']),
    }
  }
  if (row['kind'] === 'checkout_started') {
    return {
      kind: 'checkout_started',
      id: String(row['id']),
      orgId: String(row['org_id']),
      sourceId: String(row['source_id']),
      customerId: text(row['customer_id']),
      planId: String(row['plan_id']),
      quantity: Number(row['quantity']),
      expiresAt: String(row['expires_at']),
      recordedAt: String(row['recorded_at']),
    }
  }
  const base = {
    id: String(row['id']),
    orgId: String(row['org_id']),
    sourceId: String(row['source_id']),
    customerId: String(row['customer_id']),
    subscriptionId: String(row['subscription_id']),
    recordedAt: String(row['recorded_at']),
  }
  if (row['kind'] === 'usage_reported') {
    return { ...base, kind: 'usage_reported', periodStart: String(row['period_start']), periodEnd: String(row['period_end']), value: Number(row['value']) }
  }
  const quantity = text(row['quantity'])
  return {
    ...base,
    kind: 'subscription',
    status: String(row['status']),
    planId: text(row['plan_id']),
    quantity: quantity === null ? null : Number(quantity),
    managedService: row['managed_service'] === 'true',
    periodStart: text(row['period_start']),
    periodEnd: text(row['period_end']),
    observedAt: String(row['observed_at']),
  }
}

const AS_SERVICE = `select set_config('request.jwt.claims', $1::text, true), set_config('role', 'service_role', true)`
const SERVICE_CLAIMS = JSON.stringify({ role: 'service_role' })

export function createPostgresBillingRecords(client: () => SqlClient | Promise<SqlClient>): BillingRecords {
  const run = <T>(fn: (query: (sql: string, params?: ReadonlyArray<string | null>) => Promise<Array<Record<string, unknown>>>) => Promise<T>): Promise<T> =>
    Promise.resolve(client()).then((sql) => sql.transaction(async (tx) => {
      await tx.query(AS_SERVICE, [SERVICE_CLAIMS])
      return fn((text, params = []) => tx.query(text, params))
    }))
  return {
    async append(row) {
      if (row.kind === 'checkout_closed' || row.kind === 'webhook_unmatched') {
        const closed = row.kind === 'checkout_closed'
        try {
          return await run(async (query) => {
            const inserted = await query(
              `insert into app.billing_records (id, org_id, kind, source_id, checkout_key, reason, event_id, event_type, livemode)
               values ($1::text::uuid, $2::text::uuid, $3::text, $4::text, $5::text, $6::text, $7::text, $8::text, $9::text::boolean)
               on conflict (source_id) do nothing
               returning id::text`,
              [randomUUID(), row.orgId, row.kind, row.sourceId, closed ? row.checkoutKey : null, row.reason, closed ? null : row.eventId, closed ? null : row.eventType, closed ? null : String(row.livemode)],
            )
            return inserted.length === 0 ? ('duplicate' as const) : ('recorded' as const)
          })
        } catch (error) {
          if (sqlState(error) === '23505') return 'duplicate'
          throw error
        }
      }
      const usage = row.kind === 'usage_reported'
      const checkout = row.kind === 'checkout_started'
      const subscription = row.kind === 'subscription'
      try {
        return await run(async (query) => {
          const inserted = await query(
            `insert into app.billing_records (id, org_id, kind, source_id, customer_id, subscription_id, status, plan_id, quantity, managed_service, period_start, period_end, value, observed_at, expires_at)
             values ($1::text::uuid, $2::text::uuid, $3::text, $4::text, $5::text, $6::text, $7::text, $8::text, $9::text::integer, $10::text::boolean, $11::text::timestamptz, $12::text::timestamptz, $13::text::integer, $14::text::timestamptz, $15::text::timestamptz)
             on conflict (source_id) do nothing
             returning id::text`,
            [
              randomUUID(),
              row.orgId,
              row.kind,
              row.sourceId,
              row.customerId,
              checkout ? null : row.subscriptionId,
              subscription ? row.status : null,
              checkout || subscription ? row.planId : null,
              checkout ? String(row.quantity) : subscription && row.quantity !== null ? String(row.quantity) : null,
              subscription ? String(row.managedService) : null,
              checkout ? null : row.periodStart,
              checkout ? null : row.periodEnd,
              usage ? String(row.value) : null,
              subscription ? row.observedAt : null,
              checkout ? row.expiresAt : null,
            ],
          )
          return inserted.length === 0 ? ('duplicate' as const) : ('recorded' as const)
        })
      } catch (error) {
        /* A concurrent insert of the same source id that committed first. */
        if (sqlState(error) === '23505') return 'duplicate'
        throw error
      }
    },
    list(orgId) {
      return run(async (query) => (await query(`select ${COLUMNS} from app.billing_records where org_id = $1::text::uuid order by seq`, [orgId])).map(decode))
    },
    orgIds() {
      return run(async (query) => (await query(`select distinct org_id::text from app.billing_records where kind = 'subscription' order by 1`)).map((row) => String(row['org_id'])))
    },
    orgOfCustomer(customerId) {
      return run(async (query) => {
        const found = await query(`select org_id::text from app.billing_records where customer_id = $1::text and kind in ('subscription', 'usage_reported') order by seq limit 1`, [customerId])
        return found[0] === undefined ? null : String(found[0]['org_id'])
      })
    },
  }
}
