/**
 * Webhooks for CRMs (M14): endpoints, finding events, delivering them,
 * retrying, and the delivery log with redelivery.
 *
 * Events are found by comparing what the API client can read now with what
 * it could read last time (@identlayer/core, webhook-events.ts). The client
 * reads the agent's view only, so a webhook can say no more than a GET of
 * the same deal. Each delivery is signed with HMAC SHA-256 over the
 * timestamp and the body (webhook-signing.ts), and kept with every attempt.
 */
import {
  afterAttempt,
  deliveryIsDue,
  diffWebhookSnapshots,
  EMPTY_WEBHOOK_SNAPSHOT,
  generateWebhookSecret,
  paginate,
  signWebhook,
  snapshotOf,
  WEBHOOK_EVENT_TYPES,
  WEBHOOK_MAX_ATTEMPTS,
  WEBHOOK_SIGNATURE_HEADER,
  WEBHOOK_TIMEOUT_MS,
  webhookEnvelope,
  webhookUrlProblem,
  InvalidCursorError,
  type DeliveryAttempt,
  type DeliveryState,
  type Page,
  type WebhookDeliveryRow,
  type WebhookEndpointRow,
  type WebhookEventType,
} from '@identlayer/core'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { demoDisplayName } from '../personas'
import { isApiClient, PAGE_LIMIT_WORDS, requireApiAdmin, requireApiClient, type ApiDeps } from './_api'
import { actorId, emit, notFound, notPermitted, parse, UseCaseError, type Ctx } from './_ctx'
import { apiDealsWithPayments } from './apiDeals'

/* Views ------------------------------------------------------------------- */

export interface WebhookEndpointView {
  id: string
  url: string
  description: string | null
  events: WebhookEventType[]
  createdAt: string
  createdByName: string | null
  disabledAt: string | null
}

export interface WebhookDeliveryView {
  id: string
  eventId: string
  eventType: WebhookEventType
  endpointId: string
  endpointUrl: string | null
  state: DeliveryState
  attempts: number
  lastAttempt: Pick<DeliveryAttempt, 'at' | 'responseStatus' | 'error' | 'manual'> | null
  nextAttemptAt: string | null
  createdAt: string
}

export function endpointView(row: WebhookEndpointRow): WebhookEndpointView {
  return { id: row.id, url: row.url, description: row.description, events: [...row.events], createdAt: row.createdAt, createdByName: demoDisplayName(row.createdBy), disabledAt: row.disabledAt }
}

export function deliveryView(row: WebhookDeliveryRow, endpointUrl: string | null): WebhookDeliveryView {
  const last = row.attempts[row.attempts.length - 1]
  return {
    id: row.id,
    eventId: row.eventId,
    eventType: row.eventType,
    endpointId: row.endpointId,
    endpointUrl,
    state: row.state,
    attempts: row.attempts.length,
    lastAttempt: last === undefined ? null : { at: last.at, responseStatus: last.responseStatus, error: last.error, manual: last.manual },
    nextAttemptAt: row.nextAttemptAt,
    createdAt: row.createdAt,
  }
}

/** The API's own shape for an endpoint. The secret is never in it. */
export interface ApiWebhookEndpoint {
  object: 'webhook_endpoint'
  id: string
  url: string
  description: string | null
  events: WebhookEventType[]
  status: 'enabled' | 'disabled'
  createdAt: string
}

export function toApiEndpoint(row: WebhookEndpointRow): ApiWebhookEndpoint {
  return { object: 'webhook_endpoint', id: row.id, url: row.url, description: row.description, events: [...row.events], status: row.disabledAt === null ? 'enabled' : 'disabled', createdAt: row.createdAt }
}

/** An owner or admin in settings, or the API client holding `webhooks:manage` (the scope is checked by the API handler). */
async function requireWebhookManager(ctx: Ctx): Promise<void> {
  if (isApiClient(ctx)) return
  await requireApiAdmin(ctx)
}

/* Endpoints --------------------------------------------------------------- */

const URL_PROBLEM_WORDS: Record<string, string> = {
  invalid: 'url: enter a full address that starts with https://',
  not_https: 'url: use an address that starts with https://',
  private_address: 'url: use a public address, not a private or local one',
  credentials: 'url: leave the user name and password out of the address',
  too_long: 'url: use an address under 2,048 characters',
}

export const createWebhookEndpointInput = z
  .object({
    url: z.string().trim().min(1, 'Enter the address').max(2048),
    events: z.array(z.enum(WEBHOOK_EVENT_TYPES)).min(1, 'Choose at least one event').max(WEBHOOK_EVENT_TYPES.length),
    description: z.string().trim().max(200).nullable().default(null),
  })
  .strict()
export type CreateWebhookEndpointInput = z.input<typeof createWebhookEndpointInput>

/** Register an endpoint. The signing secret is in the answer once. */
export async function createWebhookEndpoint(ctx: Ctx, input: CreateWebhookEndpointInput, deps: ApiDeps): Promise<{ endpoint: WebhookEndpointRow; secret: string }> {
  await requireWebhookManager(ctx)
  const data = parse(createWebhookEndpointInput, input)
  const problem = webhookUrlProblem(data.url, { allowLocal: deps.allowLocalWebhooks })
  if (problem !== null) throw new UseCaseError('invalid_input', 'The address cannot receive webhooks', [URL_PROBLEM_WORDS[problem] ?? 'url: not valid'])
  const secret = generateWebhookSecret(deps.random)
  const events = WEBHOOK_EVENT_TYPES.filter((type) => data.events.includes(type))
  /* One write with its event. The API's own store is a file of its own in local mode, outside the local store's transaction (open question 75 for supabase mode). */
  const endpoint = await ctx.system.atomically(async () => {
    const inserted = await deps.store.endpoints.insert({
      orgId: ctx.orgId,
      url: data.url,
      description: data.description === '' ? null : data.description,
      events,
      secret,
      createdBy: actorId(ctx),
      createdAt: ctx.now.toISOString(),
      disabledAt: null,
      disabledBy: null,
    })
    await emit(ctx, { subjectType: 'webhook_endpoint', subjectId: inserted.id, kind: 'webhook_endpoint.created', summary: 'Webhook endpoint added', payload: { endpointId: inserted.id, events } })
    return inserted
  })
  return { endpoint, secret }
}

export const disableWebhookEndpointInput = z.object({ endpointId: z.string().min(1).max(200) }).strict()
export type DisableWebhookEndpointInput = z.input<typeof disableWebhookEndpointInput>

/** Turn an endpoint off. Nothing more is sent to it; deliveries still waiting are marked failed. The record stays. */
export async function disableWebhookEndpoint(ctx: Ctx, input: DisableWebhookEndpointInput, deps: ApiDeps): Promise<{ endpoint: WebhookEndpointRow }> {
  await requireWebhookManager(ctx)
  const data = parse(disableWebhookEndpointInput, input)
  const row = await deps.store.endpoints.get(ctx.orgId, data.endpointId)
  if (row === null) throw notFound()
  if (row.disabledAt !== null) return { endpoint: row }
  const endpoint = await ctx.system.atomically(async () => {
    const updated = await deps.store.endpoints.update(ctx.orgId, row.id, { disabledAt: ctx.now.toISOString(), disabledBy: actorId(ctx) })
    for (const delivery of await deps.store.deliveries.list(ctx.orgId, { endpointId: row.id })) {
      if (delivery.state === 'pending' || delivery.state === 'retrying') await deps.store.deliveries.update(ctx.orgId, delivery.id, { state: 'failed', nextAttemptAt: null })
    }
    await emit(ctx, { subjectType: 'webhook_endpoint', subjectId: row.id, kind: 'webhook_endpoint.disabled', summary: 'Webhook endpoint turned off', payload: { endpointId: row.id } })
    return updated
  })
  return { endpoint }
}

export const webhookEndpointsForClientInput = z
  .object({ limit: z.coerce.number({ error: PAGE_LIMIT_WORDS }).int({ error: PAGE_LIMIT_WORDS }).min(1, { error: PAGE_LIMIT_WORDS }).max(100, { error: PAGE_LIMIT_WORDS }).optional(), cursor: z.string().max(512).optional() })
  .strict()
export type WebhookEndpointsForClientInput = z.input<typeof webhookEndpointsForClientInput>

/** The endpoints, newest first, for `GET /v1/webhook-endpoints`. */
export async function webhookEndpointsForClient(ctx: Ctx, input: WebhookEndpointsForClientInput, deps: ApiDeps): Promise<Page<ApiWebhookEndpoint>> {
  requireApiClient(ctx)
  const data = parse(webhookEndpointsForClientInput, input)
  const rows = (await deps.store.endpoints.list(ctx.orgId)).map(toApiEndpoint)
  try {
    return paginate(rows, { limit: data.limit ?? null, cursor: data.cursor ?? null })
  } catch (error) {
    if (error instanceof InvalidCursorError) throw new UseCaseError('invalid_input', 'The cursor is not valid', ['cursor: use the nextCursor of an earlier page'])
    throw error
  }
}

/* Delivering --------------------------------------------------------------- */

async function attempt(deps: ApiDeps, endpoint: WebhookEndpointRow, delivery: WebhookDeliveryRow, now: Date, manual: boolean, signal: AbortSignal): Promise<DeliveryAttempt> {
  const timestamp = Math.floor(now.getTime() / 1000)
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'user-agent': 'identlayer-webhooks/1',
    [WEBHOOK_SIGNATURE_HEADER.toLowerCase()]: signWebhook({ secret: endpoint.secret, timestamp, body: delivery.body }),
    'identlayer-event-id': delivery.eventId,
    'identlayer-event-type': delivery.eventType,
    /* The delivery's own id: the same on every attempt and every redelivery of it, so a receiver can drop a repeat. */
    'identlayer-delivery-id': delivery.id,
    'identlayer-delivery-attempt': String(delivery.attempts.length + 1),
  }
  let result: Awaited<ReturnType<ApiDeps['send']>>
  try {
    result = await deps.send({ url: endpoint.url, headers, body: delivery.body, timeoutMs: WEBHOOK_TIMEOUT_MS, signal })
  } catch {
    result = { error: 'network', durationMs: 0 }
  }
  return 'status' in result
    ? { at: now.toISOString(), responseStatus: result.status, error: null, durationMs: result.durationMs, manual }
    : { at: now.toISOString(), responseStatus: null, error: result.error, durationMs: result.durationMs, manual }
}

/**
 * How long a dispatch holds a delivery while it sends it: the send's own
 * timeout and a margin for signing and recording. Our own choice, not a rule.
 */
export const WEBHOOK_LEASE_MS = WEBHOOK_TIMEOUT_MS * 6

/**
 * How often a dispatch renews its lease while a send is in flight: three
 * times a lease, so one renewal can be slow or lost and the lease still has
 * not run out. Our own choice, not a rule (open questions 154 and 171).
 */
export const WEBHOOK_LEASE_RENEW_MS = WEBHOOK_LEASE_MS / 3

/**
 * Takes the delivery for this attempt, then sends it and records the attempt
 * on the row as it stood when taken. Null when another dispatch holds it or
 * (scheduled path) it is no longer due: two dispatches at once never send one
 * delivery twice (hardening, 10 December 2026).
 */
async function runAttempt(deps: ApiDeps, orgId: string, delivery: WebhookDeliveryRow, now: Date, manual: boolean): Promise<WebhookDeliveryRow | null> {
  /*
   * `now` is when the dispatch began. Its earlier sends may have taken longer
   * than a lease, so the lease starts at the later of that and the clock now:
   * a lease measured from `now` could already be over when taken, and a second
   * dispatch would send the delivery again (review, 10 December 2026).
   */
  const clock = (): Date => deps.clock?.() ?? new Date()
  const leaseAt = new Date(Math.max(now.getTime(), clock().getTime()))
  let held = new Date(leaseAt.getTime() + WEBHOOK_LEASE_MS)
  const taken = await deps.store.deliveries.lease(orgId, delivery.id, { now: leaseAt, until: held, due: !manual })
  if (taken === null) return null
  const endpoint = await deps.store.endpoints.get(orgId, taken.endpointId)
  if (endpoint === null || endpoint.disabledAt !== null) return deps.store.deliveries.update(orgId, taken.id, { state: 'failed', nextAttemptAt: null })
  /*
   * Console pass, 10 December 2026. A send that outlives the lease could be
   * taken by a second dispatch and sent twice (open question 154). While
   * the send is in flight the lease is renewed, each time from the end it was
   * last given, so only this dispatch can extend it. If a renewal finds the
   * lease gone (this process stalled past it, or the store could not be
   * reached), the send is aborted and nothing is recorded: the delivery
   * belongs to whoever holds it now. A receiver that got the request before
   * the abort can tell the second one apart by `identlayer-delivery-id`,
   * which is the same on every attempt.
   */
  const lost = new AbortController()
  let renewals: Promise<void> = Promise.resolve()
  const renew = async (): Promise<void> => {
    if (lost.signal.aborted) return
    const until = new Date(clock().getTime() + WEBHOOK_LEASE_MS)
    const kept = await deps.store.deliveries.renewLease(orgId, taken.id, { held, until }).catch(() => false)
    if (kept) held = until
    else lost.abort()
  }
  const timer = setInterval(() => {
    renewals = renewals.then(renew)
  }, deps.leaseRenewMs ?? WEBHOOK_LEASE_RENEW_MS)
  let made: DeliveryAttempt
  try {
    made = await attempt(deps, endpoint, taken, now, manual, lost.signal)
  } finally {
    clearInterval(timer)
    await renewals
  }
  if (lost.signal.aborted) return null
  /*
   * The attempt is recorded only while the lease is still this dispatch's,
   * and the check and the record are one conditional update that returns
   * the row (`recordAttempt`). Before, the check was a renewal to the same
   * end and the record a second statement, so a dispatch could pass the
   * check, lose the lease in between, and write over the attempt of the
   * dispatch that took the delivery (dates and webhooks pass, 10 December
   * 2026). A receiver that got a send from both drops the repeat by
   * `identlayer-delivery-id`, the same on every attempt of one delivery.
   */
  const attempts = [...taken.attempts, made]
  const next = afterAttempt(attempts, now)
  return deps.store.deliveries.recordAttempt(orgId, taken.id, { held, patch: { attempts, state: next.state, nextAttemptAt: next.nextAttemptAt } }).catch(() => null)
}

/** Try every delivery of the organisation that is due now. Returns how many were tried by this dispatch. */
export async function deliverDueWebhooks(orgId: string, deps: ApiDeps, now: Date): Promise<number> {
  let tried = 0
  for (const delivery of await deps.store.deliveries.list(orgId)) {
    if (!deliveryIsDue(delivery, now)) continue
    if ((await runAttempt(deps, orgId, delivery, now, false)) !== null) tried += 1
  }
  return tried
}

/**
 * Compare what the API client can read now with the last snapshot, queue a
 * delivery of each new event to every endpoint that asked for it, and try
 * every delivery that is due. Run after each API call and by the job route.
 */
export async function dispatchWebhookEvents(ctx: Ctx, deps: ApiDeps): Promise<{ events: number; tried: number }> {
  requireApiClient(ctx)
  const current = await apiDealsWithPayments(ctx)
  const seen = await deps.store.snapshots.get(ctx.orgId)
  const events = diffWebhookSnapshots(seen ?? EMPTY_WEBHOOK_SNAPSHOT, current)
  const endpoints = (await deps.store.endpoints.list(ctx.orgId)).filter((row) => row.disabledAt === null)
  const at = ctx.now.toISOString()
  const queued: Array<Parameters<ApiDeps['store']['deliveries']['insert']>[0]> = []
  for (const event of events) {
    const envelope = webhookEnvelope(event, `evt_${(deps.newEventId ?? randomUUID)()}`, at)
    const body = JSON.stringify(envelope)
    for (const endpoint of endpoints) {
      if (!endpoint.events.includes(event.type)) continue
      queued.push({ orgId: ctx.orgId, endpointId: endpoint.id, eventId: envelope.id, eventType: event.type, body, createdAt: at, state: 'pending', attempts: [], nextAttemptAt: at })
    }
  }
  /* The new snapshot and its deliveries are one write, made only if no other dispatch moved the snapshot since it was read. */
  const advanced = await deps.store.snapshots.advance(ctx.orgId, seen, snapshotOf(current), queued)
  const tried = await deliverDueWebhooks(ctx.orgId, deps, ctx.now)
  return { events: advanced ? events.length : 0, tried }
}

export const redeliverWebhookInput = z.object({ deliveryId: z.string().min(1).max(200) }).strict()
export type RedeliverWebhookInput = z.input<typeof redeliverWebhookInput>

/** Send a delivery again now, with a fresh signature over the same body. Works for any state, so a delivered event can be sent again. */
export async function redeliverWebhook(ctx: Ctx, input: RedeliverWebhookInput, deps: ApiDeps): Promise<{ delivery: WebhookDeliveryView }> {
  await requireApiAdmin(ctx)
  const data = parse(redeliverWebhookInput, input)
  const delivery = await deps.store.deliveries.get(ctx.orgId, data.deliveryId)
  if (delivery === null) throw notFound()
  const endpoint = await deps.store.endpoints.get(ctx.orgId, delivery.endpointId)
  if (endpoint === null) throw notFound()
  if (endpoint.disabledAt !== null) throw new UseCaseError('blocked', 'The endpoint is turned off', ['Turn on a new endpoint to receive events again.'])
  const updated = await runAttempt(deps, ctx.orgId, delivery, ctx.now, true)
  if (updated === null) throw new UseCaseError('conflict', 'This delivery is being sent now', ['Try again in a minute.'])
  return { delivery: deliveryView(updated, endpoint.url) }
}

/**
 * "Check for new events" in settings: an owner or admin runs the same
 * dispatch the API runs after each call. `clientCtx` is the API client's
 * context for the same organisation (src/server/api/ctx.ts).
 */
export async function checkWebhooksNow(ctx: Ctx, clientCtx: Ctx, deps: ApiDeps): Promise<{ events: number; tried: number }> {
  await requireApiAdmin(ctx)
  if (!isApiClient(clientCtx) || clientCtx.orgId !== ctx.orgId) throw notPermitted()
  return dispatchWebhookEvents(clientCtx, deps)
}

/** Attempts a delivery may have before it is marked failed. For the settings page. */
export const WEBHOOK_ATTEMPT_LIMIT = WEBHOOK_MAX_ATTEMPTS
