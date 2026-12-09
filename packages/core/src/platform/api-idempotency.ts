/**
 * Idempotency keys for API writes. A client sends `Idempotency-Key` with a
 * POST; a retry with the same key and the same request gets the first
 * answer again, and nothing is written twice. The same key with a different
 * request is refused, so a client bug cannot silently reuse a key.
 *
 * Keys are kept for 24 hours. Our number, not a rule.
 */
import { hashCanonical } from './hash'

export const IDEMPOTENCY_KEY_MAX_LENGTH = 255
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000
/** A request still marked as running after this long is treated as abandoned and may run again. */
export const IDEMPOTENCY_LOCK_MS = 60 * 1000

/** Printable ASCII, no spaces, 1 to 255 characters. */
export function isValidIdempotencyKey(key: string): boolean {
  return key.length > 0 && key.length <= IDEMPOTENCY_KEY_MAX_LENGTH && /^[\x21-\x7E]+$/.test(key)
}

/** What a request is, for comparing a retry with the first try. */
export function requestFingerprint(method: string, path: string, body: unknown): string {
  return hashCanonical({ method: method.toUpperCase(), path, body: body ?? null })
}

export interface IdempotencyRecord {
  fingerprint: string
  state: 'running' | 'done'
  /** When the first try started. */
  createdAt: string
  /** The answer of the first try, once done. */
  status: number | null
  body: unknown
}

export type IdempotencyDecision = { kind: 'run' } | { kind: 'replay'; status: number; body: unknown } | { kind: 'mismatch' } | { kind: 'in_progress' }

export function idempotencyDecision(existing: IdempotencyRecord | null, fingerprint: string, now: Date): IdempotencyDecision {
  if (existing === null) return { kind: 'run' }
  const age = now.getTime() - Date.parse(existing.createdAt)
  if (!(age < IDEMPOTENCY_TTL_MS)) return { kind: 'run' }
  if (existing.fingerprint !== fingerprint) return { kind: 'mismatch' }
  if (existing.state === 'running') return age < IDEMPOTENCY_LOCK_MS ? { kind: 'in_progress' } : { kind: 'run' }
  if (existing.status === null) return { kind: 'run' }
  return { kind: 'replay', status: existing.status, body: existing.body }
}

/** Only answers that wrote something, or said why not, are kept. A server fault is not, so a retry can try again. */
export function shouldKeepIdempotentAnswer(status: number): boolean {
  return status < 500
}
