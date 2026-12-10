/**
 * API keys for the public REST API (M14).
 *
 * A key is 32 random bytes in base64url behind a short readable prefix. Only
 * its SHA-256 is stored, the same rule as party link tokens (./links.ts): the
 * key is shown once, when it is made, and a leaked row cannot be turned back
 * into a working key.
 *
 * Scopes. The API is an agent-level client: it may do what an agent does on
 * their own deals, and read what an agent reads. The no-tipping-off rule
 * applies to it (FL-064, ER-075, TF-027 in docs/REGULATORY_MAP.md), so no
 * scope exists that reaches screening, matches, decisions' reasons, red
 * flags, risk ratings or reports. A test fails if one is added.
 *
 * The rate limit and the key lifetime rules here are our own numbers, not a
 * rule from any source.
 */
import { randomBytes } from 'node:crypto'
import { sha256Hex } from './hash'

/**
 * Who the API is: one agent-level client of each brokerage, the same for
 * every key (apps/compliance/src/server/usecases/_api.ts). Its deals carry it
 * as their agent. Nobody signs in as it. On Postgres such a deal has no
 * agent row and is marked as the API client's (`deals.api_client`,
 * supabase/migrations/20261210140100_api_client_deals.sql).
 */
export const API_CLIENT_USER_ID = 'system:api'

export const API_SCOPES = ['deals:read', 'deals:write', 'parties:write', 'links:write', 'webhooks:manage'] as const
export type ApiScope = (typeof API_SCOPES)[number]

/** Words no scope may contain, because each names officer-only material. */
export const API_FORBIDDEN_SCOPE_WORDS = ['screening', 'match', 'decision', 'flag', 'risk', 'report', 'officer', 'console', 'event', 'audit'] as const

export function isApiScope(value: unknown): value is ApiScope {
  return typeof value === 'string' && (API_SCOPES as readonly string[]).includes(value)
}

/** The scopes given, deduplicated and in the fixed order. Anything unknown is dropped. */
export function normaliseScopes(values: readonly unknown[]): ApiScope[] {
  const wanted = new Set(values.filter(isApiScope))
  return API_SCOPES.filter((scope) => wanted.has(scope))
}

/** True when the key's scopes include the one an operation needs. Nothing implies anything else. */
export function keyAllows(scopes: readonly string[], required: ApiScope): boolean {
  return scopes.includes(required)
}

/** `live` keys in production, `test` keys in local mode, so a key says where it works. */
export type ApiKeyMode = 'live' | 'test'

export const API_KEY_BYTES = 32
/** Longest bearer value we hash. A real key is 51 characters. */
export const API_KEY_MAX_LENGTH = 128
const KEY_PATTERN = /^il_(live|test)_[A-Za-z0-9_-]{43}$/

export interface GeneratedApiKey {
  /** Shown once to the person who made it. Never stored. */
  token: string
  /** The first characters, safe to show again so people can tell keys apart. */
  prefix: string
  /** What is stored. */
  hash: string
}

export function hashApiKey(token: string): string {
  return sha256Hex(token)
}

export function generateApiKey(options: { mode: ApiKeyMode; random?: (size: number) => Uint8Array }): GeneratedApiKey {
  const bytes = (options.random ?? randomBytes)(API_KEY_BYTES)
  if (bytes.byteLength !== API_KEY_BYTES) throw new Error('The random source returned the wrong number of bytes')
  const token = `il_${options.mode}_${Buffer.from(bytes).toString('base64url')}`
  return { token, prefix: apiKeyPrefix(token), hash: hashApiKey(token) }
}

/** `il_test_AbCd` and so on: the mode and four characters of the secret part. */
export function apiKeyPrefix(token: string): string {
  return token.slice(0, 12)
}

export function looksLikeApiKey(token: string): boolean {
  return token.length <= API_KEY_MAX_LENGTH && KEY_PATTERN.test(token)
}

/** The bearer token of an Authorization header, or null. Only the `Bearer` scheme is read. */
export function readBearer(header: string | null | undefined): string | null {
  if (typeof header !== 'string') return null
  const match = /^Bearer[ ]+([^\s]+)\s*$/i.exec(header.trim())
  const token = match?.[1]
  if (token === undefined || token.length === 0 || token.length > API_KEY_MAX_LENGTH) return null
  return token
}

export interface ApiKeyState {
  revokedAt: string | null
}

export type ApiKeyCheck<K> = { ok: true; key: K } | { ok: false; reason: 'missing' | 'unknown' | 'revoked' }

/** Whether a presented key may be used. `row` is the stored key found by the hash of the presented one, or null. */
export function checkApiKey<K extends ApiKeyState>(presented: string | null, row: K | null): ApiKeyCheck<K> {
  if (presented === null) return { ok: false, reason: 'missing' }
  if (row === null || !looksLikeApiKey(presented)) return { ok: false, reason: 'unknown' }
  if (row.revokedAt !== null) return { ok: false, reason: 'revoked' }
  return { ok: true, key: row }
}

/** Requests a key may make in any 60 seconds. Our number, not a rule. */
export const API_RATE_LIMIT_PER_MINUTE = 120
