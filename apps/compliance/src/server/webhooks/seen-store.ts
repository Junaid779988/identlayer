/**
 * Where the Sumsub webhook remembers which deliveries it has handled.
 *
 * Core's WebhookSeenStore (packages/core/src/platform/sumsub.ts) asks for a
 * `claim` that is atomic: "In the database this is an insert into a table
 * with a unique key that reports whether a row was written." In supabase
 * mode that table is `app.webhook_deliveries_seen`
 * (supabase/migrations/20261210241000_sumsub_webhook_seen.sql), so a delivery
 * is dropped as a duplicate across every server instance and every restart.
 * In local mode the seen-store stays in memory: one process, demo data.
 *
 * `claim` runs in its own short transaction as the service role, before any
 * work and outside any `atomically`, so the key stands even if the work after
 * it fails; the handler then calls `forget` and answers 503, and Sumsub's
 * retry is handled.
 */
import type { WebhookSeenStore } from '@identlayer/core'
import { sqlState, type SqlClient } from '@identlayer/db'

const AS_SERVICE = `select set_config('request.jwt.claims', $1::text, true), set_config('role', 'service_role', true)`
const SERVICE_CLAIMS = JSON.stringify({ role: 'service_role' })
const KEY = /^[0-9a-f]{64}$/

export function createPostgresSeenStore(client: () => SqlClient | Promise<SqlClient>, provider: string): WebhookSeenStore {
  if (!/^[a-z][a-z0-9_]*$/.test(provider)) throw new Error('A provider name is lower case letters, digits and underscores')
  const run = <T>(fn: (query: (sql: string, params?: ReadonlyArray<string | null>) => Promise<Array<Record<string, unknown>>>) => Promise<T>): Promise<T> =>
    Promise.resolve(client()).then((sql) =>
      sql.transaction(async (tx) => {
        await tx.query(AS_SERVICE, [SERVICE_CLAIMS])
        return fn((text, params = []) => tx.query(text, params))
      }),
    )
  return {
    async claim(key) {
      /* The key is the SHA-256 of the raw body (webhookDedupeKey). Anything else is a bug, not a delivery. */
      if (!KEY.test(key)) throw new Error('A dedupe key is a SHA-256 in lower case hex')
      try {
        return await run(async (query) => {
          const inserted = await query(
            `insert into app.webhook_deliveries_seen (provider, dedupe_key) values ($1::text, $2::text)
             on conflict (provider, dedupe_key) do nothing
             returning dedupe_key`,
            [provider, key],
          )
          return inserted.length === 1
        })
      } catch (error) {
        /* A concurrent insert of the same key that committed first. */
        if (sqlState(error) === '23505') return false
        throw error
      }
    },
    async forget(key) {
      if (!KEY.test(key)) return
      await run((query) => query(`delete from app.webhook_deliveries_seen where provider = $1::text and dedupe_key = $2::text`, [provider, key]))
    },
  }
}
