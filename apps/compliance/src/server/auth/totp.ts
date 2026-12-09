/**
 * Time-based one-time codes (RFC 6238 over RFC 4226: HMAC-SHA1, 30 second
 * steps, six digits), as authenticator apps make them. Used by the fake
 * sign-in provider (./fake-provider.ts) and the tests that type a code. The
 * real provider leaves checking codes to Supabase Auth.
 */
import { createHmac, randomBytes } from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

export function base32Decode(text: string): Uint8Array {
  const clean = text.replace(/[\s=]/g, '').toUpperCase()
  const out: number[] = []
  let bits = 0
  let value = 0
  for (const char of clean) {
    const index = ALPHABET.indexOf(char)
    if (index < 0) throw new Error('Not a base32 secret')
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Uint8Array.from(out)
}

/** A new secret: 20 random bytes, base32. */
export function newTotpSecret(random: (size: number) => Uint8Array = (size) => randomBytes(size)): string {
  return base32Encode(random(20))
}

/** The code for `secret` at `at`. */
export function totpCode(secret: string, at: Date, step = 30): string {
  const counter = Math.floor(at.getTime() / 1000 / step)
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(counter))
  const digest = createHmac('sha1', Buffer.from(base32Decode(secret))).update(message).digest()
  const offset = (digest[digest.length - 1] ?? 0) & 15
  const binary = (((digest[offset] ?? 0) & 127) << 24) | ((digest[offset + 1] ?? 0) << 16) | ((digest[offset + 2] ?? 0) << 8) | (digest[offset + 3] ?? 0)
  return String(binary % 1_000_000).padStart(6, '0')
}

/** Whether `code` is the code for `at`, or for the step before or after it (clocks drift). */
export function totpMatches(secret: string, code: string, at: Date, step = 30): boolean {
  return [-1, 0, 1].some((drift) => totpCode(secret, new Date(at.getTime() + drift * step * 1000), step) === code)
}
