/**
 * How pages and server actions reach data. They never touch the store: they
 * ask for a context and pass it to a use-case.
 *
 *   const ctx = await getContext('console')
 *   const queue = await queueForOfficer(ctx)
 *
 * getContext() runs the surface's gate first. A layout has usually shown the
 * right page already for a signed-out or wrong-role visitor, so here a
 * refusal is an error: it means a page or action was reached around its
 * layout, and it must not run.
 */
import 'server-only'
import { createMemorySeenStore, createSlidingWindowRateLimiter, type RateLimiter, type WebhookSeenStore } from '@identlayer/core'
import { headers } from 'next/headers'
import type { SurfaceId } from './access'
import { buildLinkCtx, buildSystemCtx, buildUserCtx, type CtxBase } from './ctx-factory'
import { getStore } from './data'
import { baseUrl, dataMode } from './env'
import { getGateways, getOutbox, type StoredEmail } from './gateways'
import { requireRole } from './session'
import { createSystemPort } from './system'
import { SUMSUB_WEBHOOK_ACTOR, type SumsubWebhookDeps } from './webhooks/sumsub'
import { openPartyLink, UseCaseError, type Ctx } from './usecases'

async function base(): Promise<CtxBase> {
  const store = await getStore()
  return { store, gateways: getGateways(), baseUrl: baseUrl(), now: new Date(), system: createSystemPort(store) }
}

/**
 * The context for a signed-in person on a surface. `orgId` is for the managed
 * desk, where an officer works on a client: the scoped store refuses any
 * organisation they are not assigned to.
 */
export async function getContext(surface: SurfaceId, options: { orgId?: string } = {}): Promise<Ctx> {
  const gate = await requireRole(surface)
  if (!gate.ok) throw new UseCaseError('not_permitted', 'Not permitted')
  const { userId, orgId, role, orgType } = gate.user
  return buildUserCtx(await base(), { userId, orgId, role, orgType }, options.orgId)
}

/** Public links: 20 tries a minute per address. Per process, a first line of defence (see core links.ts). */
const limiterSlot = globalThis as unknown as { __identlayerLinkLimiter?: RateLimiter }
function linkLimiter(): RateLimiter {
  limiterSlot.__identlayerLinkLimiter ??= createSlidingWindowRateLimiter({ limit: 20, windowMs: 60_000, now: Date.now })
  return limiterSlot.__identlayerLinkLimiter
}

export type LinkContext = { ok: true; ctx: Ctx; expiresAt: string } | { ok: false; reason: 'unavailable' | 'rate_limited' }

/** The context for the holder of a party link, or the one refusal a link page shows. */
export async function getLinkContext(token: string): Promise<LinkContext> {
  const shared = await base()
  const forwarded = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim()
  const opened = await openPartyLink(
    { system: shared.system ?? createSystemPort(shared.store), now: shared.now, rateLimiter: linkLimiter() },
    { token, clientKey: forwarded && forwarded.length > 0 ? forwarded : 'unknown' },
  )
  if (!opened.ok) return opened
  return { ok: true, ctx: buildLinkCtx(shared, opened.actor), expiresAt: opened.expiresAt }
}

/** The context for a webhook or a job acting inside one organisation. */
export async function getSystemContext(orgId: string, name: string): Promise<Ctx> {
  return buildSystemCtx(await base(), orgId, name)
}

/** For the status page: how many organisations there are and whether every event chain still verifies. Nothing else. */
export async function getHealth(): Promise<{ organisations: number; eventChainsOk: boolean }> {
  const shared = await base()
  return (shared.system ?? createSystemPort(shared.store)).health()
}

/** For the status page: which mode the app runs in and whether the gateways are the demo ones. No secrets, no data. */
export function getSystemStatus(): { mode: 'local' | 'supabase'; identitySimulated: boolean; emailOutbox: boolean } {
  return { mode: dataMode(), identitySimulated: getGateways().identity.simulated, emailOutbox: getOutbox() !== null }
}

/** For /dev/outbox: the emails held locally, newest first, or null outside local mode. */
export async function listOutbox(): Promise<StoredEmail[] | null> {
  const outbox = getOutbox()
  if (outbox === null) return null
  return [...(await outbox.list())].reverse()
}

/** What the Sumsub webhook route needs. In local mode the seen-store lives in memory: one process, demo data. */
const seenSlot = globalThis as unknown as { __identlayerWebhookSeen?: WebhookSeenStore }
export async function getSumsubWebhookDeps(env: NodeJS.ProcessEnv = process.env): Promise<SumsubWebhookDeps> {
  const shared = await base()
  seenSlot.__identlayerWebhookSeen ??= createMemorySeenStore()
  return {
    secretKey: env['SUMSUB_WEBHOOK_SECRET'],
    seenStore: seenSlot.__identlayerWebhookSeen,
    system: shared.system ?? createSystemPort(shared.store),
    contextFor: (orgId) => getSystemContext(orgId, SUMSUB_WEBHOOK_ACTOR),
    refuseTestEvents: env['NODE_ENV'] === 'production' && dataMode() !== 'local',
  }
}
