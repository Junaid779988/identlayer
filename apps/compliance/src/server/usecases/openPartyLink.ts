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
  /**
   * The per-address limit, keyed by `clientKey`: createSlidingWindowRateLimiter
   * from @identlayer/core in local mode; the shared counter in supabase mode
   * (question 78). Counted before the token is looked up.
   */
  rateLimiter: AnyRateLimiter
  /**
   * The limit for tries whose token can open nothing (matches no link, or a
   * link that is expired, used or for another purpose), counted for everyone
   * together (doors pass, 11 December 2026; until then it counted every try,
   * so one caller sending made-up tokens closed every buyer's link). It
   * holds whatever a caller writes into an address header. A try whose token
   * opens a link is not counted here: it is counted by its own link and its
   * organisation instead.
   */
  globalRateLimiter?: AnyRateLimiter
  /**
   * The limit per token (keyed by its hash, which for a real token is its
   * link row's unique `token_hash`), which needs no client address: one link cannot be tried more often than its holder ever needs,
   * so a flood on one link stops at that link and never reaches the
   * organisation's count far enough to close its other links.
   */
  linkRateLimiter?: AnyRateLimiter
  /**
   * The limit per organisation (keyed by its id), counted for every try on
   * any of its links that the link's own limit let through. One
   * organisation's traffic never closes another organisation's links.
   */
  organisationRateLimiter?: AnyRateLimiter
}

export type OpenedLink =
  /** `used` is true only when the caller asked for used links too (the status page). */
  | { ok: true; actor: LinkActor; expiresAt: string; used: boolean }
  /** One answer for every refusal, so it never says whether a link existed. */
  | { ok: false; reason: 'unavailable' | 'rate_limited' }

/** The one answer every limit gives: no more than that a limit was reached. */
const limited = (): OpenedLink => ({ ok: false, reason: 'rate_limited' })

/**
 * Check a presented token. It must match a stored hash, be for party checks,
 * be unexpired and unused. Refusals all look the same from outside.
 *
 * The limits, in order (doors pass, 11 December 2026; the numbers are ours,
 * question 155):
 *  1. The per-address limit, when an address is trusted, before anything is
 *     looked up.
 *  2. The token's hash is looked up (one read; `links.token_hash` is unique,
 *     supabase/migrations/20261208100000_schema.sql). Nothing of the link is
 *     used or returned yet. This read comes before the counts below because
 *     they are keyed by what it finds: a count for everyone placed before it
 *     is the one a single caller could fill with made-up tokens.
 *  3. The link is checked for purpose, expiry and use, but nothing of it is
 *     answered yet.
 *  4. A token that can open nothing (made up, malformed, expired, used, or
 *     for another purpose) counts against the limit for everyone together,
 *     then against its own per-token count at the per-link number, and never
 *     against an organisation: so the limits answer the same for a real
 *     unusable token as for a made-up one (review of the doors pass). One
 *     that can open counts against its own link and, only if that let it
 *     through, against its organisation.
 * A limited try answers `rate_limited` and nothing else, whether its token
 * is real, made up, used or expired, and no actor, organisation or expiry
 * leaves this function. Without a client address (IDENTLAYER_CLIENT_IP_HEADER
 * unset) a caller sending made-up tokens fills only the count for everyone,
 * and a caller repeating one real token fills only that link's: a buyer's
 * own usable link opens through both.
 */
export async function openPartyLink(ctx: PublicCtx, input: OpenPartyLinkInput, options: { allowUsed?: boolean } = {}): Promise<OpenedLink> {
  const parsed = openPartyLinkInput.safeParse(input)
  /* The client is counted under its own key even when the token is malformed. */
  const rawKey = (input as { clientKey?: unknown } | null)?.clientKey
  const address = typeof rawKey !== 'string' || rawKey.length === 0 || (await ctx.rateLimiter.hit(rawKey.slice(0, 200))).allowed
  if (!address) return limited()
  const token = parsed.success ? parsed.data.token : null
  const hash = token === null ? null : hashLinkToken(token)
  const found = hash === null ? null : await ctx.system.findLinkByTokenHash(hash)
  /*
   * Whether the link can be used is worked out before anything is counted,
   * but nothing of it is answered until every count below has let the try
   * through.
   *
   * A used link that has not expired opens the status page only, and only
   * when the caller asks (open question 164): every action on a link goes
   * through getLinkContext, which never asks, so a used link still does
   * nothing else. checkLink tests expiry before use, so an expired link is
   * refused here whatever the option says.
   */
  const check = token === null || found === null ? null : checkLink(found.link, token, PARTY_LINK_PURPOSE, ctx.now.getTime())
  const used = check !== null && !check.ok && check.reason === 'used' && options.allowUsed === true
  if (found === null || check === null || (!check.ok && !used)) {
    /*
     * Review of the doors pass: a token that cannot open anything (made up,
     * malformed, expired, used, or for another purpose) is counted the same
     * way whether or not it matches a link, so the limits never tell a real
     * token from a made-up one. First the count for everyone (so at most its
     * 600 a minute of distinct made-up tokens ever reach the per-token count
     * below, which then cannot fill up and close real links), then the
     * token's own count at the per-link number (keyed by its hash, which is
     * the link row's own key, `links.token_hash` being unique). Its
     * organisation is not counted, so an organisation at its limit does not
     * show either.
     */
    const everyone = ctx.globalRateLimiter === undefined || (await ctx.globalRateLimiter.hit('everyone')).allowed
    if (!everyone) return limited()
    const own = hash === null || ctx.linkRateLimiter === undefined || (await ctx.linkRateLimiter.hit(`token:${hash}`)).allowed
    return own ? { ok: false, reason: 'unavailable' } : limited()
  }
  const link = ctx.linkRateLimiter === undefined || (await ctx.linkRateLimiter.hit(`token:${hash ?? ''}`)).allowed
  if (!link) return limited()
  const organisation = ctx.organisationRateLimiter === undefined || (await ctx.organisationRateLimiter.hit(found.orgId)).allowed
  if (!organisation) return limited()
  return {
    ok: true,
    used,
    expiresAt: found.link.expiresAt,
    actor: { kind: 'link', orgId: found.orgId, linkId: found.link.id, partyId: found.link.partyId, dealId: found.link.dealId },
  }
}
