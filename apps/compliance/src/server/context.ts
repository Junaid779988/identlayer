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
import type { SessionUser, SurfaceId } from './access'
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
 * The context for a signed-in person on a surface, for server actions
 * (through runAction). Pages use getPageContext() below. `orgId` is for the managed
 * desk, where an officer works on a client: the scoped store refuses any
 * organisation they are not assigned to.
 */
export async function getContext(surface: SurfaceId, options: { orgId?: string } = {}): Promise<Ctx> {
  const gate = await requireRole(surface)
  if (!gate.ok) throw new UseCaseError('not_permitted', 'Not permitted')
  const { userId, orgId, role, orgType } = gate.user
  /* Only the desk works on another organisation. Every other surface is the person's own, whatever was passed. */
  return buildUserCtx(await base(), { userId, orgId, role, orgType }, surface === 'desk' ? options.orgId : undefined)
}

/**
 * What a page calls. The context and the signed-in person, or null when the
 * surface's gate does not pass.
 *
 * Every page must gate itself this way and return null on null. The layout's
 * gate is NOT enough: Next renders a page even when its layout decides not to
 * show it, and sends what the page rendered to the browser inside the
 * document's data. A page that trusted its layout would hand its content to
 * whoever the layout turned away. A test (boundaries.test.ts) fails for a
 * page under a surface that does not call this.
 */
export async function getPageContext(surface: SurfaceId, options: { orgId?: string } = {}): Promise<{ ctx: Ctx; user: SessionUser } | null> {
  const gate = await requireRole(surface)
  if (!gate.ok) return null
  const { userId, orgId, role, orgType } = gate.user
  try {
    return { ctx: buildUserCtx(await base(), { userId, orgId, role, orgType }, surface === 'desk' ? options.orgId : undefined), user: gate.user }
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'not_permitted') return null
    throw error
  }
}

/** Public links: 20 tries a minute per address. Per process, a first line of defence (see core links.ts). */
const limiterSlot = globalThis as unknown as { __identlayerLinkLimiter?: RateLimiter; __identlayerGlobalLinkLimiter?: RateLimiter }
function linkLimiter(): RateLimiter {
  limiterSlot.__identlayerLinkLimiter ??= createSlidingWindowRateLimiter({ limit: 20, windowMs: 60_000, now: Date.now })
  return limiterSlot.__identlayerLinkLimiter
}
/** And 600 a minute for everyone together, which holds even when the address header is made up. Our numbers, not a rule. */
function globalLinkLimiter(): RateLimiter {
  limiterSlot.__identlayerGlobalLinkLimiter ??= createSlidingWindowRateLimiter({ limit: 600, windowMs: 60_000, now: Date.now })
  return limiterSlot.__identlayerGlobalLinkLimiter
}

export type LinkContext = { ok: true; ctx: Ctx; expiresAt: string } | { ok: false; reason: 'unavailable' | 'rate_limited' }

/** The context for the holder of a party link, or the one refusal a link page shows. */
export async function getLinkContext(token: string): Promise<LinkContext> {
  const shared = await base()
  const requestHeaders = await headers()
  /* `x-real-ip` is set by the host's proxy. `x-forwarded-for` can be written by the caller where no proxy overwrites it. */
  const forwarded = requestHeaders.get('x-real-ip')?.trim() || requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim()
  const opened = await openPartyLink(
    { system: shared.system ?? createSystemPort(shared.store), now: shared.now, rateLimiter: linkLimiter(), globalRateLimiter: globalLinkLimiter() },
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
