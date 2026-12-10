/**
 * Single-purpose party link tokens and a small rate limiter for public links.
 *
 * A link token is 32 random bytes in base64url. Only its SHA-256 is stored
 * (docs/SCHEMA_PROPOSAL.md, links: "The token itself is never stored"), so a
 * leaked database row cannot be turned back into a working link. Each link is
 * for one party, one deal and one purpose, and it expires.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { sha256Hex } from './hash'

export const LINK_TOKEN_BYTES = 32
/** Longest token checkLink will hash. A real token is 43 characters. */
export const LINK_TOKEN_MAX_LENGTH = 128

export interface LinkRecord {
  partyId: string
  dealId: string | null
  /** What the link lets its holder do, for example `identity_check`. One purpose per link. */
  purpose: string
  /** SHA-256 hex of the token. */
  tokenHash: string
  /** ISO 8601 UTC time. */
  expiresAt: string
  /** ISO 8601 UTC time the link was completed, or null. */
  usedAt: string | null
}

export interface IssuedLink {
  /** Shown once, put in the link sent to the party, never stored. */
  token: string
  /** What to store. */
  record: LinkRecord
}

export function hashLinkToken(token: string): string {
  return sha256Hex(token)
}

export function issueLink(input: {
  partyId: string
  dealId?: string | null
  purpose: string
  /** How long the link lives, in milliseconds. */
  ttlMs: number
  /** Current time in milliseconds since the epoch. */
  now: number
  /** Source of random bytes. Defaults to node:crypto. Injected in tests only. */
  random?: (size: number) => Uint8Array
}): IssuedLink {
  if (typeof input.partyId !== 'string' || input.partyId.length === 0) throw new Error('A link needs a party')
  if (input.purpose.length === 0) throw new Error('A link needs a purpose')
  if (!Number.isFinite(input.now)) throw new Error('A link needs the current time')
  if (!Number.isFinite(input.ttlMs) || input.ttlMs <= 0) throw new Error('A link needs a positive lifetime')
  const bytes = (input.random ?? randomBytes)(LINK_TOKEN_BYTES)
  if (bytes.byteLength !== LINK_TOKEN_BYTES) throw new Error('The random source returned the wrong number of bytes')
  const token = Buffer.from(bytes).toString('base64url')
  return {
    token,
    record: {
      partyId: input.partyId,
      dealId: input.dealId ?? null,
      purpose: input.purpose,
      tokenHash: hashLinkToken(token),
      expiresAt: new Date(input.now + input.ttlMs).toISOString(),
      usedAt: null,
    },
  }
}

export type LinkRefusal = 'not_found' | 'wrong_purpose' | 'expired' | 'used'

export type LinkCheck = { ok: true; record: LinkRecord } | { ok: false; reason: LinkRefusal }

function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8')
  const right = Buffer.from(b, 'utf8')
  return left.length === right.length && timingSafeEqual(left, right)
}

/**
 * Check a presented token against the stored record (looked up by
 * hashLinkToken(token); pass null when nothing was found).
 * Refuses when the hash differs, the purpose is not the one asked for, the
 * link has expired, or it has already been used.
 * Show the party the same plain message for every refusal, so the reason does
 * not leak whether a link ever existed.
 */
export function checkLink(record: LinkRecord | null, token: string, purpose: string, now: number): LinkCheck {
  if (typeof token !== 'string' || token.length === 0 || token.length > LINK_TOKEN_MAX_LENGTH) return { ok: false, reason: 'not_found' }
  if (record === null || typeof record.tokenHash !== 'string') return { ok: false, reason: 'not_found' }
  if (!sameHash(record.tokenHash, hashLinkToken(token))) return { ok: false, reason: 'not_found' }
  if (!Number.isFinite(now)) return { ok: false, reason: 'expired' }
  if (record.purpose !== purpose) return { ok: false, reason: 'wrong_purpose' }
  const expires = Date.parse(record.expiresAt)
  if (Number.isNaN(expires) || now >= expires) return { ok: false, reason: 'expired' }
  if (record.usedAt !== null) return { ok: false, reason: 'used' }
  return { ok: true, record }
}

export class LinkAlreadyUsedError extends Error {
  constructor() {
    super('This link has already been used')
    this.name = 'LinkAlreadyUsedError'
  }
}

/**
 * The record with `usedAt` set. The caller stores it.
 * Throws LinkAlreadyUsedError when the record is already marked, so a second
 * use cannot overwrite the time of the first.
 *
 * This is a pure function, so it cannot stop two requests that both read the
 * unused record before either writes. The write itself has to be conditional:
 * in the database, `update links set used_at = ... where id = ... and used_at
 * is null` and treat zero rows as "used". In the local store, call checkLink
 * and store the result without awaiting anything in between.
 */
export function markLinkUsed(record: LinkRecord, now: number): LinkRecord {
  if (record.usedAt !== null) throw new LinkAlreadyUsedError()
  return { ...record, usedAt: new Date(now).toISOString() }
}

/* Rate limiting */

export interface RateLimitResult {
  allowed: boolean
  /** Requests left in the current window after this one. */
  remaining: number
  /** Milliseconds since the epoch when the window ends. */
  resetAt: number
}

export interface RateLimiter {
  /** Count one request for the key and say whether it may go ahead. */
  hit(key: string): RateLimitResult
  /** Number of keys currently tracked. */
  size(): number
}

/**
 * A rate limiter whose count lives outside the process, shared by every
 * server instance (in supabase mode, app.rate_limit_hit in the database:
 * 20261210254100_shared_rate_limits.sql, packages/db/src/rate-limits.ts;
 * open question 78). Callers `await` the answer of either kind.
 */
export interface SharedRateLimiter {
  hit(key: string): Promise<RateLimitResult>
}

/** Either limiter: the per-process one of local mode or a shared one. */
export type AnyRateLimiter = RateLimiter | SharedRateLimiter

/** Most keys a limiter tracks at once unless told otherwise. */
export const RATE_LIMIT_DEFAULT_MAX_KEYS = 100_000

/**
 * Fixed-window rate limiter held in memory.
 * Windows are aligned to the clock: window number = floor(now / windowMs).
 * A key may make `limit` requests per window. Counters of past windows are
 * dropped as new requests arrive. It is per process, so on serverless hosting
 * it limits each instance separately. That is a first line of defence, not a
 * replacement for a shared limiter.
 *
 * Edge of the window: a key can spend a full `limit` in the last moment of one
 * window and a full `limit` again in the first moment of the next, so up to
 * twice the limit can pass in a short burst. For public links use
 * createSlidingWindowRateLimiter, which does not have that edge.
 *
 * Memory: at most `maxKeys` keys are tracked. When the table is full a request
 * from a key not yet tracked is refused until the window turns, so a flood of
 * made-up keys cannot grow the table without bound.
 */
export function createFixedWindowRateLimiter(options: {
  limit: number
  windowMs: number
  /** Clock, in milliseconds since the epoch. */
  now: () => number
  /** Most keys tracked at once. Defaults to RATE_LIMIT_DEFAULT_MAX_KEYS. */
  maxKeys?: number
}): RateLimiter {
  if (!Number.isInteger(options.limit) || options.limit < 1) throw new Error('The limit must be a whole number of at least 1')
  if (!Number.isFinite(options.windowMs) || options.windowMs <= 0) throw new Error('The window must be longer than zero')
  const maxKeys = options.maxKeys ?? RATE_LIMIT_DEFAULT_MAX_KEYS
  if (!Number.isInteger(maxKeys) || maxKeys < 1) throw new Error('The number of keys must be a whole number of at least 1')
  const counters = new Map<string, { window: number; count: number }>()
  let lastSweptWindow = -1
  return {
    hit(key: string): RateLimitResult {
      const now = options.now()
      const window = Math.floor(now / options.windowMs)
      if (window !== lastSweptWindow) {
        for (const [storedKey, counter] of counters) {
          if (counter.window !== window) counters.delete(storedKey)
        }
        lastSweptWindow = window
      }
      const resetAt = (window + 1) * options.windowMs
      const existing = counters.get(key)
      if (existing === undefined && counters.size >= maxKeys) return { allowed: false, remaining: 0, resetAt }
      const counter = existing ?? { window, count: 0 }
      counter.count += 1
      counters.set(key, counter)
      return {
        allowed: counter.count <= options.limit,
        remaining: Math.max(0, options.limit - counter.count),
        resetAt,
      }
    },
    size: () => counters.size,
  }
}

/**
 * Sliding-window rate limiter held in memory: a key may make `limit` requests
 * in any span of `windowMs`, wherever the span starts. It keeps the time of
 * each allowed request (at most `limit` per key), so there is no burst at a
 * window edge. A request made exactly `windowMs` after an earlier one no
 * longer counts that earlier one. Refused requests are not recorded, so a
 * client that keeps hammering is let through again once its allowed requests
 * have aged out, not later.
 *
 * If the clock steps back, requests already counted stay counted.
 * `resetAt` is when the oldest counted request leaves the window.
 * Per process and capped at `maxKeys`, as for the fixed-window limiter.
 */
export function createSlidingWindowRateLimiter(options: {
  limit: number
  windowMs: number
  /** Clock, in milliseconds since the epoch. */
  now: () => number
  /** Most keys tracked at once. Defaults to RATE_LIMIT_DEFAULT_MAX_KEYS. */
  maxKeys?: number
}): RateLimiter {
  if (!Number.isInteger(options.limit) || options.limit < 1) throw new Error('The limit must be a whole number of at least 1')
  if (!Number.isFinite(options.windowMs) || options.windowMs <= 0) throw new Error('The window must be longer than zero')
  const maxKeys = options.maxKeys ?? RATE_LIMIT_DEFAULT_MAX_KEYS
  if (!Number.isInteger(maxKeys) || maxKeys < 1) throw new Error('The number of keys must be a whole number of at least 1')
  const hits = new Map<string, number[]>()
  const live = (times: number[], now: number): number[] => times.filter((time) => now - time < options.windowMs)
  return {
    hit(key: string): RateLimitResult {
      const now = options.now()
      let times = live(hits.get(key) ?? [], now)
      if (times.length === 0 && !hits.has(key) && hits.size >= maxKeys) {
        for (const [storedKey, storedTimes] of hits) {
          if (live(storedTimes, now).length === 0) hits.delete(storedKey)
        }
        if (hits.size >= maxKeys) return { allowed: false, remaining: 0, resetAt: now + options.windowMs }
      }
      const allowed = times.length < options.limit
      if (allowed) times = [...times, now]
      if (times.length === 0) hits.delete(key)
      else hits.set(key, times)
      const oldest = times[0] ?? now
      return { allowed, remaining: Math.max(0, options.limit - times.length), resetAt: oldest + options.windowMs }
    },
    size: () => hits.size,
  }
}
