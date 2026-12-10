/**
 * What the API route handlers and the settings page need: the API store, the
 * per-key rate limiter, the webhook sender and a base for contexts. Server
 * only. In `supabase` mode the API store is the Postgres one in packages/db
 * (open question 75); without SUPABASE_DB_URL every API call answers 503
 * `not_configured` (docs/API.md).
 */
import 'server-only'
import { API_RATE_LIMIT_PER_MINUTE, createApiStore, createSlidingWindowRateLimiter, type AnyRateLimiter, type ApiStore, type RateLimiter } from '@identlayer/core'
import path from 'node:path'
import type { CtxBase } from '../ctx-factory'
import { getStore } from '../data'
import { baseUrl, dataDir, dataMode } from '../env'
import { getGateways } from '../gateways'
import { getSupabaseSqlClient } from '../auth/database'
import { createPostgresApiStore, createPostgresRateLimiter, withLocalFallback } from '@identlayer/db'
import { createSystemPort } from '../system'
import type { ApiDeps, WebhookRequest, WebhookSendResult } from '../usecases'
import { buildApiCtx } from './ctx'

const slot = globalThis as unknown as { __identlayerApiStore?: Promise<ApiStore>; __identlayerSupabaseApiStore?: ApiStore; __identlayerApiLimiter?: RateLimiter; __identlayerSharedApiLimiter?: AnyRateLimiter }

/**
 * `supabase` mode: the API's own tables (supabase/migrations/20261210201000_api_records.sql)
 * on the same connection as the store, as the service role. Without
 * SUPABASE_DB_URL this throws NotConfiguredError and every API call answers 503.
 */
export async function getSupabaseApiStore(): Promise<ApiStore> {
  slot.__identlayerSupabaseApiStore ??= createPostgresApiStore(getSupabaseSqlClient())
  return slot.__identlayerSupabaseApiStore
}

function apiStore(): Promise<ApiStore> {
  if (dataMode() === 'supabase') return getSupabaseApiStore()
  slot.__identlayerApiStore ??= createApiStore({ path: path.join(dataDir(), 'api.json') }).catch((error: unknown) => {
    slot.__identlayerApiStore = undefined
    throw error
  })
  return slot.__identlayerApiStore
}

/**
 * 120 requests a minute per key. Our number, not a rule. In supabase mode
 * counted in the database, shared by every server instance
 * (app.rate_limit_hit, open question 78), falling back to this process's own
 * count if the database cannot be reached; in local mode per process.
 */
export function apiRateLimiter(): AnyRateLimiter {
  slot.__identlayerApiLimiter ??= createSlidingWindowRateLimiter({ limit: API_RATE_LIMIT_PER_MINUTE, windowMs: 60_000, now: Date.now })
  if (dataMode() !== 'supabase') return slot.__identlayerApiLimiter
  slot.__identlayerSharedApiLimiter ??= withLocalFallback(
    createPostgresRateLimiter(() => getSupabaseSqlClient(), { scope: 'api_key', limit: API_RATE_LIMIT_PER_MINUTE, windowMs: 60_000 }),
    slot.__identlayerApiLimiter,
    'api',
  )
  return slot.__identlayerSharedApiLimiter
}

/** POST a signed delivery. Redirects are not followed and the answer's body is never read. */
export async function sendWebhook(request: WebhookRequest): Promise<WebhookSendResult> {
  const started = performance.now()
  try {
    const response = await fetch(request.url, { method: 'POST', headers: request.headers, body: request.body, redirect: 'manual', signal: request.signal === undefined ? AbortSignal.timeout(request.timeoutMs) : AbortSignal.any([AbortSignal.timeout(request.timeoutMs), request.signal]) })
    await response.body?.cancel().catch(() => undefined)
    return { status: response.status, durationMs: Math.round(performance.now() - started) }
  } catch (error) {
    const timeout = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
    return { error: timeout ? 'timeout' : 'network', durationMs: Math.round(performance.now() - started) }
  }
}

export async function getApiDeps(): Promise<ApiDeps> {
  const local = dataMode() === 'local'
  return { store: await apiStore(), mode: local ? 'test' : 'live', allowLocalWebhooks: local, send: sendWebhook }
}

export async function apiCtxBase(): Promise<CtxBase> {
  const store = await getStore()
  return { store, gateways: getGateways(), baseUrl: baseUrl(), now: new Date(), system: createSystemPort(store) }
}

/** The API client's context for an organisation, for the settings page's "Check for new events". */
export async function getApiClientContext(orgId: string) {
  return buildApiCtx(await apiCtxBase(), orgId)
}
