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
import { createSlidingWindowRateLimiter, type RateLimiter } from '@identlayer/core'
import { headers } from 'next/headers'
import type { SurfaceId } from './access'
import { buildLinkCtx, buildSystemCtx, buildUserCtx, type CtxBase } from './ctx-factory'
import { getStore } from './data'
import { baseUrl } from './env'
import { getGateways } from './gateways'
import { requireRole } from './session'
import { createSystemPort } from './system'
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
