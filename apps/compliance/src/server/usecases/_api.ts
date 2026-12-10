/**
 * Shared by the API and webhook use-cases (M14).
 *
 * Who the API is. A request with a valid key runs as one agent-level client
 * of the brokerage, `system:api`: a user actor with the `agent` role whose
 * store is the organisation's, always masked (src/server/api/ctx.ts). So it
 * reads and writes what an agent reads and writes on their own deals, through
 * the same use-cases, and nothing from compliance. Every key of a brokerage
 * acts as the same client, so replacing a key keeps the deals it made; the
 * request log says which key made each call. Events written through the API
 * show the actor `system:api`, which the console and the workspace show as
 * "System".
 */
import { API_CLIENT_USER_ID, type ApiKeyMode, type ApiStore } from '@identlayer/core'
import { notPermitted, requireUser, type Ctx, type UserActor } from './_ctx'

export { API_CLIENT_USER_ID }

export type WebhookSendResult = { status: number; durationMs: number } | { error: 'timeout' | 'network'; durationMs: number }

export interface WebhookRequest {
  url: string
  headers: Record<string, string>
  body: string
  timeoutMs: number
  /**
   * Aborted when the dispatch loses its lease on the delivery while the send
   * is in flight (another dispatch may now send it), so the send stops
   * rather than run on unowned.
   */
  signal?: AbortSignal
}

/** What the API use-cases need beyond Ctx. Built in src/server/api/deps.ts; tests pass their own. */
export interface ApiDeps {
  store: ApiStore
  /** `test` keys in local mode, `live` elsewhere. */
  mode: ApiKeyMode
  /** Local mode only: lets a webhook point at localhost for demos and tests. */
  allowLocalWebhooks: boolean
  send: (request: WebhookRequest) => Promise<WebhookSendResult>
  /**
   * The clock a webhook lease is taken by. A dispatch runs with the time it
   * began, and sending its deliveries one after another can take longer than
   * the lease, so the lease is measured from the later of that time and this
   * clock (review, 10 December 2026). The real clock unless a test sets it.
   */
  clock?: () => Date
  /** How often a dispatch renews its lease while a send is in flight. WEBHOOK_LEASE_RENEW_MS unless a test sets it. */
  leaseRenewMs?: number
  /** Random bytes for keys and secrets. Tests only. */
  random?: (size: number) => Uint8Array
  /** Ids for webhook events. Tests only. */
  newEventId?: () => string
}

/** True when the request came through the API. Nobody signs in as this id: the scoped store of a person confirms membership. */
export function isApiClient(ctx: Ctx): boolean {
  return ctx.caller.kind === 'user' && ctx.caller.userId === API_CLIENT_USER_ID && ctx.caller.role === 'agent'
}

/** The API client, or a refusal. */
export function requireApiClient(ctx: Ctx): UserActor {
  if (!isApiClient(ctx)) throw notPermitted()
  return ctx.caller as UserActor
}

/**
 * An owner or admin of the brokerage: the people who make and revoke keys and
 * webhook endpoints. The organisation is also read through the person's own
 * store, so the database has its say: in supabase mode an owner or admin
 * whose session has not passed the second factor reads no organisation row,
 * and is refused here as on every other screen of theirs. The API's own
 * records are not on Postgres yet (open question 75), so without this read
 * nothing below the app's gate would stop them.
 */
export async function requireApiAdmin(ctx: Ctx): Promise<UserActor> {
  const user = requireUser(ctx)
  if (isApiClient(ctx)) throw notPermitted()
  if (user.orgType !== 'brokerage' || user.orgId !== ctx.orgId) throw notPermitted()
  if (user.role !== 'owner' && user.role !== 'admin') throw notPermitted()
  const org = await ctx.store.organisations.get(ctx.orgId)
  if (org === null || org.type !== 'brokerage') throw notPermitted()
  return user
}

/** True for an owner or admin of the brokerage in hand. */
export async function mayManageApi(ctx: Ctx): Promise<boolean> {
  try {
    await requireApiAdmin(ctx)
    return true
  } catch {
    return false
  }
}

/** What a bad `limit` is told, in plain words rather than the parser's. */
export const PAGE_LIMIT_WORDS = 'use a whole number from 1 to 100'
