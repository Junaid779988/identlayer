import { checkLink, hashLinkToken, LINK_TOKEN_MAX_LENGTH, type AnyRateLimiter } from '@identlayer/core'
import { z } from 'zod'
import type { SystemPort } from '../system'
import type { LinkActor } from './_ctx'
import { PARTY_LINK_PURPOSE } from './_links'

export const openPartyLinkInput = z.object({
  token: z.string().min(1).max(LINK_TOKEN_MAX_LENGTH),
  /** What the rate limit counts by: the client address, or a hash of it. */
  clientKey: z.string().min(1).max(200),
})
export type OpenPartyLinkInput = z.input<typeof openPartyLinkInput>

/** The public side has no signed-in caller, so this use-case takes a smaller context. */
export interface PublicCtx {
  system: SystemPort
  now: Date
  /** createSlidingWindowRateLimiter from @identlayer/core in local mode; the shared counter in supabase mode (question 78). */
  rateLimiter: AnyRateLimiter
  /**
   * A second, wider limit counted for everyone together. The client address
   * comes from a header, and where no proxy sets that header a caller can
   * write anything into it. This limit holds whatever they write.
   */
  globalRateLimiter?: AnyRateLimiter
}

export type OpenedLink =
  | { ok: true; actor: LinkActor; expiresAt: string }
  /** One answer for every refusal, so it never says whether a link existed. */
  | { ok: false; reason: 'unavailable' | 'rate_limited' }

/**
 * Check a presented token. It must match a stored hash, be for party checks,
 * be unexpired and unused. Refusals all look the same from outside. The rate
 * limit is counted before anything is looked up.
 */
export async function openPartyLink(ctx: PublicCtx, input: OpenPartyLinkInput): Promise<OpenedLink> {
  const parsed = openPartyLinkInput.safeParse(input)
  /* The client is counted under its own key even when the token is malformed. */
  const rawKey = (input as { clientKey?: unknown } | null)?.clientKey
  const clientKey = typeof rawKey === 'string' && rawKey.length > 0 ? rawKey.slice(0, 200) : 'unknown'
  const own = (await ctx.rateLimiter.hit(clientKey)).allowed
  const everyone = ctx.globalRateLimiter === undefined || (await ctx.globalRateLimiter.hit('everyone')).allowed
  if (!own || !everyone) return { ok: false, reason: 'rate_limited' }
  if (!parsed.success) return { ok: false, reason: 'unavailable' }
  const data = parsed.data
  const found = await ctx.system.findLinkByTokenHash(hashLinkToken(data.token))
  const check = checkLink(found?.link ?? null, data.token, PARTY_LINK_PURPOSE, ctx.now.getTime())
  if (!check.ok || found === null) return { ok: false, reason: 'unavailable' }
  return {
    ok: true,
    expiresAt: found.link.expiresAt,
    actor: { kind: 'link', orgId: found.orgId, linkId: found.link.id, partyId: found.link.partyId, dealId: found.link.dealId },
  }
}
