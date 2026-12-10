/**
 * Rate limits shared by every server instance, counted in the database by
 * app.rate_limit_hit (supabase/migrations/20261210254100_shared_rate_limits.sql,
 * open question 78). Used in supabase mode for public links, public file
 * checks and the API; local mode keeps core's per-process limiters.
 *
 * The key is hashed here (SHA-256) before it leaves the app, so an address or
 * an API key id is never stored as it is. Each hit is one short transaction
 * as the service role, outside any `atomically`, so a refused or failed
 * request does not take its count back.
 */
import { createHash } from 'node:crypto'
import type { RateLimitResult, SharedRateLimiter } from '@identlayer/core'
import type { SqlClient } from './sql'

const AS_SERVICE = `select set_config('request.jwt.claims', $1::text, true), set_config('role', 'service_role', true)`
const SERVICE_CLAIMS = JSON.stringify({ role: 'service_role' })

export interface PostgresRateLimiterOptions {
  /** What is limited, for example `link_address`. Lower case letters, digits and underscores. */
  scope: string
  limit: number
  windowMs: number
}

export function createPostgresRateLimiter(client: () => SqlClient | Promise<SqlClient>, options: PostgresRateLimiterOptions): SharedRateLimiter {
  if (!/^[a-z][a-z0-9_]*$/.test(options.scope)) throw new Error('A rate limit scope is lower case letters, digits and underscores')
  if (!Number.isInteger(options.limit) || options.limit < 1) throw new Error('The limit must be a whole number of at least 1')
  if (!Number.isInteger(options.windowMs) || options.windowMs < 1000 || options.windowMs > 86_400_000) throw new Error('The window must be 1 second to 1 day')
  return {
    async hit(key: string): Promise<RateLimitResult> {
      const keyHash = createHash('sha256').update(`${options.scope}\u0000${key}`, 'utf8').digest('hex')
      const sql = await client()
      const [row] = await sql.transaction(async (tx) => {
        await tx.query(AS_SERVICE, [SERVICE_CLAIMS])
        return tx.query(
          `select allowed, remaining, (extract(epoch from reset_at) * 1000)::bigint::text as "resetAt"
           from app.rate_limit_hit($1::text, $2::text, $3::text::integer, $4::text::integer)`,
          [options.scope, keyHash, String(options.limit), String(options.windowMs)],
        )
      })
      if (row === undefined) throw new Error('The rate limit gave no answer')
      return { allowed: row['allowed'] === true || row['allowed'] === 't' || row['allowed'] === 'true', remaining: Number(row['remaining']), resetAt: Number(row['resetAt']) }
    },
  }
}

/**
 * A shared limiter that falls back to a per-process one when the database
 * cannot be reached, so a database outage slows nobody down to a 500 page
 * and still keeps each process's own limit. The failure is logged by name.
 */
export function withLocalFallback(shared: SharedRateLimiter, local: { hit(key: string): RateLimitResult }, label: string): SharedRateLimiter {
  return {
    async hit(key) {
      try {
        return await shared.hit(key)
      } catch (error) {
        console.error(`[rate-limit] shared counter failed for ${label}, using this process's own:`, error instanceof Error ? error.name : 'unknown')
        return local.hit(key)
      }
    },
  }
}
