import { checkLink, hashLinkToken, LINK_TOKEN_MAX_LENGTH, type AnyRateLimiter } from '@identlayer/core'
import { z } from 'zod'
import type { SystemPort } from '../system'
import type { LinkActor } from './_ctx'
import { PARTY_LINK_PURPOSE } from './_links'

export const openPartyLinkInput = z.object({
  token: z.string().min(1).max(LINK_TOKEN_MAX_LENGTH),
  /** What the per-address limit counts by: the client address, or null when no address is trusted (../client-address.ts); then only the limit for everyone counts. */
  clientKey: z.string().min(1).max(200).nullable(),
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
  /** `used` is true only when the caller asked for used links too (the status page). */
  | { ok: true; actor: LinkActor; expiresAt: string; used: boolean }
  /** One answer for every refusal, so it never says whether a link existed. */
  | { ok: false; reason: 'unavailable' | 'rate_limited' }

/**
 * Check a presented token. It must match a stored hash, be for party checks,
 * be unexpired and unused. Refusals all look the same from outside. The rate
 * limit is counted before anything is looked up.
 */
export async function openPartyLink(ctx: PublicCtx, input: OpenPartyLinkInput, options: { allowUsed?: boolean } = {}): Promise<OpenedLink> {
  const parsed = openPartyLinkInput.safeParse(input)
  /* The client is counted under its own key even when the token is malformed. */
  const rawKey = (input as { clientKey?: unknown } | null)?.clientKey
  const own = typeof rawKey !== 'string' || rawKey.length === 0 || (await ctx.rateLimiter.hit(rawKey.slice(0, 200))).allowed
  const everyone = ctx.globalRateLimiter === undefined || (await ctx.globalRateLimiter.hit('everyone')).allowed
  if (!own || !everyone) return { ok: false, reason: 'rate_limited' }
  if (!parsed.success) return { ok: false, reason: 'unavailable' }
  const data = parsed.data
  const found = await ctx.system.findLinkByTokenHash(hashLinkToken(data.token))
  const check = checkLink(found?.link ?? null, data.token, PARTY_LINK_PURPOSE, ctx.now.getTime())
  /*
   * A used link that has not expired opens the status page only, and only
   * when the caller asks (open question 164): every action on a link goes
   * through getLinkContext, which never asks, so a used link still does
   * nothing else. checkLink tests expiry before use, so an expired link is
   * refused here whatever the option says.
   */
  const used = !check.ok && check.reason === 'used' && options.allowUsed === true && found !== null
  if ((!check.ok && !used) || found === null) return { ok: false, reason: 'unavailable' }
  return {
    ok: true,
    used,
    expiresAt: found.link.expiresAt,
    actor: { kind: 'link', orgId: found.orgId, linkId: found.link.id, partyId: found.link.partyId, dealId: found.link.dealId },
  }
}
