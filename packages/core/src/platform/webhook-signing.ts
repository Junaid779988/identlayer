/**
 * Signing webhooks we send to a brokerage's CRM.
 *
 * Header `Identlayer-Signature: t=<unix seconds>,v1=<hex>`, where `v1` is
 * HMAC SHA-256 over `<t>.<raw body>` with the endpoint's signing secret. The
 * receiver recomputes it over the raw body it received, compares in constant
 * time, and refuses a timestamp more than five minutes from its own clock,
 * so a captured delivery cannot be replayed later. The five minutes is our
 * number, not a rule.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const WEBHOOK_SIGNATURE_HEADER = 'Identlayer-Signature'
export const WEBHOOK_TOLERANCE_SECONDS = 300
export const WEBHOOK_SECRET_BYTES = 32

export function generateWebhookSecret(random: (size: number) => Uint8Array = randomBytes): string {
  const bytes = random(WEBHOOK_SECRET_BYTES)
  if (bytes.byteLength !== WEBHOOK_SECRET_BYTES) throw new Error('The random source returned the wrong number of bytes')
  return `whsec_${Buffer.from(bytes).toString('base64url')}`
}

function hmacHex(secret: string, timestamp: number, body: string): string {
  return createHmac('sha256', secret).update(`${String(timestamp)}.${body}`, 'utf8').digest('hex')
}

/** The header value for a body sent at `timestamp` (unix seconds). */
export function signWebhook(input: { secret: string; timestamp: number; body: string }): string {
  if (input.secret.length === 0) throw new Error('A webhook needs a signing secret')
  if (!Number.isInteger(input.timestamp) || input.timestamp <= 0) throw new Error('A webhook needs a timestamp in whole seconds')
  return `t=${String(input.timestamp)},v1=${hmacHex(input.secret, input.timestamp, input.body)}`
}

export type OutboundSignatureCheck = { ok: true; timestamp: number } | { ok: false; reason: 'missing' | 'malformed' | 'too_old' | 'mismatch' }

/** Parse `t=...,v1=...`. Several `v1` values are allowed, so a sender can sign with two secrets while one is replaced. */
export function parseSignatureHeader(header: string): { timestamp: number; signatures: string[] } | null {
  let timestamp: number | null = null
  const signatures: string[] = []
  for (const part of header.split(',')) {
    const [key, value] = part.trim().split('=', 2)
    if (key === 't' && value !== undefined && /^\d{1,12}$/.test(value)) timestamp = Number(value)
    else if (key === 'v1' && value !== undefined && /^[0-9a-f]{64}$/.test(value)) signatures.push(value)
  }
  if (timestamp === null || signatures.length === 0) return null
  return { timestamp, signatures }
}

/** What a receiver runs. Published in docs/API.md. */
export function verifyWebhookSignature(input: {
  secret: string
  header: string | null | undefined
  body: string
  /** The receiver's clock, unix seconds. */
  now: number
  toleranceSeconds?: number
}): OutboundSignatureCheck {
  if (typeof input.header !== 'string' || input.header.length === 0) return { ok: false, reason: 'missing' }
  const parsed = parseSignatureHeader(input.header)
  if (parsed === null) return { ok: false, reason: 'malformed' }
  if (Math.abs(input.now - parsed.timestamp) > (input.toleranceSeconds ?? WEBHOOK_TOLERANCE_SECONDS)) return { ok: false, reason: 'too_old' }
  const expected = Buffer.from(hmacHex(input.secret, parsed.timestamp, input.body), 'hex')
  const matches = parsed.signatures.some((candidate) => {
    const given = Buffer.from(candidate, 'hex')
    return given.length === expected.length && timingSafeEqual(given, expected)
  })
  return matches ? { ok: true, timestamp: parsed.timestamp } : { ok: false, reason: 'mismatch' }
}
