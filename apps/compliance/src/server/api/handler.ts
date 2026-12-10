/**
 * The one path every /api/v1 request takes (M14):
 *
 *   key (bearer, hashed, not revoked) -> rate limit per key -> scope ->
 *   organisation (a brokerage, not suspended) -> body -> idempotency (writes)
 *   -> use-case in the API client's context -> access log -> webhooks
 *
 * Every answer that is not a success has the same error shape
 * (@identlayer/core api-errors.ts) and a request id. Every call made with a
 * known key, refused or not, is written to the brokerage's API request log,
 * which is append-only. Nothing about an error's cause is logged beyond its
 * name.
 */
import {
  API_ERROR_STATUS,
  API_RATE_LIMIT_PER_MINUTE,
  apiCodeForUseCase,
  apiErrorBody,
  checkApiKey,
  hashApiKey,
  idempotencyDecision,
  isValidIdempotencyKey,
  keyAllows,
  OrgAccessError,
  readBearer,
  ReportAccessError,
  requestFingerprint,
  shouldKeepIdempotentAnswer,
  type ApiErrorCode,
  type ApiKeyRow,
  type ApiScope,
  type AnyRateLimiter,
  type RateLimitResult,
} from '@identlayer/core'
import { randomUUID } from 'node:crypto'
import { READ_ONLY_REFUSAL } from '../account-store'
import type { CtxBase } from '../ctx-factory'
import { dispatchWebhookEvents, UseCaseError, type ApiDeps, type Ctx } from '../usecases'
import { buildApiCtx } from './ctx'

export interface ApiOperation {
  method: 'GET' | 'POST' | 'DELETE'
  /** The documented route, for the log: `/v1/deals/{dealId}`. */
  route: string
  scope: ApiScope
  /**
   * For an answer that must not be kept for replay because it holds a secret
   * shown once (a party link's address, a webhook signing secret). A retry with the same key is told
   * the first try succeeded, and nothing is created twice.
   */
  secretAnswer?: boolean
}

export interface ApiEnvironment {
  base(): Promise<CtxBase>
  deps(): Promise<ApiDeps>
  limiter(): AnyRateLimiter
  newRequestId?: () => string
}

export interface ApiAnswer {
  status: number
  body: unknown
}

export type ApiWork = (ctx: Ctx, input: { body: Record<string, unknown>; query: URLSearchParams; deps: ApiDeps }) => Promise<ApiAnswer>

/** The largest request body. Our number, not a rule. */
export const API_MAX_BODY_BYTES = 64 * 1024

class ApiRefusal extends Error {
  constructor(
    readonly code: ApiErrorCode,
    readonly details: readonly string[] = [],
    readonly messageOverride?: string,
  ) {
    super(code)
    this.name = 'ApiRefusal'
  }
}

function json(status: number, body: unknown, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } })
}

function rateHeaders(rate: RateLimitResult | null, now: number): Record<string, string> {
  if (rate === null) return {}
  const reset = Math.max(0, Math.ceil((rate.resetAt - now) / 1000))
  return { 'ratelimit-limit': String(API_RATE_LIMIT_PER_MINUTE), 'ratelimit-remaining': String(rate.remaining), 'ratelimit-reset': String(reset) }
}

async function readBody(request: Request, method: ApiOperation['method']): Promise<Record<string, unknown>> {
  if (method !== 'POST') return {}
  if (Number(request.headers.get('content-length') ?? '0') > API_MAX_BODY_BYTES) throw new ApiRefusal('payload_too_large')
  const text = await request.text()
  if (text.length > API_MAX_BODY_BYTES) throw new ApiRefusal('payload_too_large')
  if (text.trim() === '') return {}
  const type = request.headers.get('content-type') ?? ''
  if (!/^application\/json\b/i.test(type)) throw new ApiRefusal('invalid_request', ['body: send JSON with Content-Type: application/json'])
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new ApiRefusal('invalid_request', ['body: the JSON could not be read'])
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new ApiRefusal('invalid_request', ['body: send one JSON object'])
  return parsed as Record<string, unknown>
}

function refusalFor(error: unknown): { code: ApiErrorCode; details: readonly string[]; message?: string } {
  if (error instanceof ApiRefusal) return { code: error.code, details: error.details, ...(error.messageOverride ? { message: error.messageOverride } : {}) }
  if (error instanceof UseCaseError) {
    const code = apiCodeForUseCase(error.code)
    /* Field problems and blockers are plain words written for this purpose. Other messages stay generic. */
    const details = code === 'invalid_request' || code === 'blocked' || code === 'conflict' ? error.details : []
    return { code, details }
  }
  if (error instanceof OrgAccessError || error instanceof ReportAccessError) return { code: 'not_permitted', details: [] }
  return { code: 'internal_error', details: [] }
}

/**
 * Answer one API request. `env` is for tests; the route handlers use the
 * default environment from ./deps.ts.
 */
export async function handleApiRequest(request: Request, operation: ApiOperation, work: ApiWork, env: ApiEnvironment): Promise<Response> {
  const requestId = `req_${(env.newRequestId ?? randomUUID)()}`
  const clock = Date.now()
  let rate: RateLimitResult | null = null
  let key: ApiKeyRow | null = null
  let deps: ApiDeps | null = null
  let replayed = false
  let ctx: Ctx | null = null

  const finish = async (status: number, body: unknown, extra: Record<string, string> = {}): Promise<Response> => {
    if (key !== null && deps !== null) {
      const at = new Date().toISOString()
      try {
        await deps.store.requests.append({ orgId: key.orgId, keyId: key.id, keyPrefix: key.prefix, method: operation.method, route: operation.route, status, requestId, at, replayed })
        await deps.store.keys.update(key.orgId, key.id, { lastUsedAt: at })
      } catch (error) {
        console.error('[api] could not write the request log:', error instanceof Error ? error.name : 'unknown')
      }
    }
    return json(status, body, { 'x-request-id': requestId, ...rateHeaders(rate, clock), ...extra })
  }
  const refuse = (code: ApiErrorCode, details: readonly string[] = [], message?: string, extra: Record<string, string> = {}) =>
    finish(API_ERROR_STATUS[code], apiErrorBody(code, requestId, { details, ...(message !== undefined ? { message } : {}) }), extra)

  const token = readBearer(request.headers.get('authorization'))
  if (token === null) return refuse('unauthorized', [], undefined, { 'www-authenticate': 'Bearer' })

  try {
    deps = await env.deps()
  } catch {
    return refuse('not_configured')
  }

  const check = checkApiKey(token, await deps.store.keys.byHash(hashApiKey(token)))
  if (!check.ok) {
    if (check.reason === 'revoked') {
      key = await deps.store.keys.byHash(hashApiKey(token))
      return refuse('key_revoked', [], undefined, { 'www-authenticate': 'Bearer error="invalid_token"' })
    }
    return refuse('unauthorized', [], undefined, { 'www-authenticate': 'Bearer error="invalid_token"' })
  }
  key = check.key

  rate = await env.limiter().hit(key.id)
  if (!rate.allowed) return refuse('rate_limited', [], undefined, { 'retry-after': String(Math.max(1, Math.ceil((rate.resetAt - clock) / 1000))) })

  if (!keyAllows(key.scopes, operation.scope)) return refuse('insufficient_scope', [`scope: this operation needs ${operation.scope}`])

  let base: CtxBase
  try {
    base = await env.base()
  } catch {
    return refuse('not_configured')
  }
  const system = base.system
  if (system === undefined || (await system.organisationType(key.orgId)) !== 'brokerage') return refuse('not_permitted')
  const emergency = await system.emergencyState(key.orgId)
  if (emergency === 'suspended') return refuse('not_permitted')
  if (emergency === 'read_only' && operation.method !== 'GET') return refuse('blocked', [READ_ONLY_REFUSAL])

  let body: Record<string, unknown>
  try {
    body = await readBody(request, operation.method)
  } catch (error) {
    const refusal = refusalFor(error)
    return refuse(refusal.code, refusal.details)
  }

  /* Idempotency, for writes that send a key. */
  const idempotencyKey = operation.method === 'GET' ? null : request.headers.get('idempotency-key')
  let fingerprint: string | null = null
  if (idempotencyKey !== null) {
    if (!isValidIdempotencyKey(idempotencyKey)) return refuse('invalid_request', ['Idempotency-Key: use 1 to 255 visible characters with no spaces'])
    fingerprint = requestFingerprint(operation.method, new URL(request.url).pathname, body)
    const seen = await deps.store.idempotency.get(key.orgId, idempotencyKey)
    const decision = idempotencyDecision(seen, fingerprint, new Date(clock))
    if (decision.kind === 'mismatch') return refuse('idempotency_key_reused')
    if (decision.kind === 'in_progress') return refuse('idempotency_in_progress', [], undefined, { 'retry-after': '2' })
    if (decision.kind === 'replay') {
      replayed = true
      return finish(decision.status, decision.body, { 'idempotent-replayed': 'true' })
    }
    /* Claimed in one step against what was read: of two requests sent at once with this key, one runs and the other is told to retry. */
    const claimed = await deps.store.idempotency.claim({ orgId: key.orgId, key: idempotencyKey, fingerprint, state: 'running', createdAt: new Date(clock).toISOString(), status: null, body: null }, seen)
    if (!claimed) return refuse('idempotency_in_progress', [], undefined, { 'retry-after': '2' })
  }

  ctx = buildApiCtx(base, key.orgId)
  let answer: ApiAnswer
  try {
    answer = await work(ctx, { body, query: new URL(request.url).searchParams, deps })
  } catch (error) {
    const refusal = refusalFor(error)
    if (refusal.code === 'internal_error') console.error('[api] unexpected error:', error instanceof Error ? error.name : 'unknown')
    answer = { status: API_ERROR_STATUS[refusal.code], body: apiErrorBody(refusal.code, requestId, { details: refusal.details, ...(refusal.message ? { message: refusal.message } : {}) }) }
  }

  if (idempotencyKey !== null && fingerprint !== null) {
    const keep = shouldKeepIdempotentAnswer(answer.status)
    const stored = keep && operation.secretAnswer === true && answer.status < 300 ? apiErrorBody('conflict', requestId, { message: 'The first request with this idempotency key succeeded. Its answer held a link address or a secret that is shown only once, so it is not repeated. Nothing was created again.' }) : answer.body
    const storedStatus = keep && operation.secretAnswer === true && answer.status < 300 ? API_ERROR_STATUS.conflict : answer.status
    await deps.store.idempotency.put({ orgId: key.orgId, key: idempotencyKey, fingerprint, state: 'done', createdAt: new Date(clock).toISOString(), status: keep ? storedStatus : null, body: keep ? stored : null })
  }

  /* Webhooks: find what changed and deliver what is due. A failure here never changes the answer. */
  try {
    await dispatchWebhookEvents(ctx, deps)
  } catch (error) {
    console.error('[api] webhook dispatch failed:', error instanceof Error ? error.name : 'unknown')
  }

  return finish(answer.status, answer.body)
}
