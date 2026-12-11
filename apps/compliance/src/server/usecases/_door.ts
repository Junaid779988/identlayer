import type { AnyRateLimiter } from '@identlayer/core'

/**
 * One public door's rate limits (brief 16: "rate limits on public links"),
 * as the party link counts them (openPartyLink): one limit per client
 * address, and a wider one for everyone together, which holds whatever a
 * caller writes into the address header. The numbers are ours, not a rule
 * (question 155). context.ts builds them (doorLimiter), counted in the
 * database in supabase mode and per process in local mode.
 */
export interface PublicDoor {
  rateLimiter: AnyRateLimiter
  globalRateLimiter?: AnyRateLimiter
  /**
   * What the per-address limit counts by: the client address from the
   * header the owner names (../client-address.ts), or null when no address
   * is trusted. With null only the limit for everyone together counts.
   */
  clientKey: string | null
}

/**
 * Count one try at the door, before anything is looked up or checked, and
 * say whether it may go on. Both limits are counted every time, so a caller
 * over one still uses up the other; with no trusted address only the one for
 * everyone is counted.
 */
export async function throughDoor(door: PublicDoor): Promise<boolean> {
  const own = door.clientKey === null || door.clientKey.length === 0 || (await door.rateLimiter.hit(door.clientKey.slice(0, 200))).allowed
  const everyone = door.globalRateLimiter === undefined || (await door.globalRateLimiter.hit('everyone')).allowed
  return own && everyone
}
