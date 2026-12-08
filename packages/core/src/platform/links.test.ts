import { describe, expect, it } from 'vitest'
import { sha256Hex } from './hash'
import { checkLink, createFixedWindowRateLimiter, hashLinkToken, issueLink, markLinkUsed } from './links'

const NOW = Date.parse('2026-12-08T09:00:00.000Z')
const HOUR = 60 * 60 * 1000

const issue = () => issueLink({ partyId: 'party-1', dealId: 'deal-1', purpose: 'identity_check', ttlMs: HOUR, now: NOW })

describe('link tokens', () => {
  it('issues a random token and stores only its hash', () => {
    const a = issue()
    const b = issue()
    expect(a.token).not.toBe(b.token)
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(a.record.tokenHash).toBe(sha256Hex(a.token))
    expect(JSON.stringify(a.record)).not.toContain(a.token)
    expect(a.record.expiresAt).toBe('2026-12-08T10:00:00.000Z')
    expect(a.record.usedAt).toBeNull()
  })

  it('uses an injected random source', () => {
    const link = issueLink({ partyId: 'p', purpose: 'x', ttlMs: 1, now: NOW, random: (n) => new Uint8Array(n) })
    expect(link.token).toBe('A'.repeat(43))
    expect(link.record.dealId).toBeNull()
    expect(() => issueLink({ partyId: 'p', purpose: 'x', ttlMs: 1, now: NOW, random: () => new Uint8Array(4) })).toThrow()
  })

  it('accepts the right token for the right purpose before expiry', () => {
    const { token, record } = issue()
    expect(checkLink(record, token, 'identity_check', NOW + 1)).toEqual({ ok: true, record })
  })

  it('refuses a wrong token and a missing record the same way', () => {
    const { record } = issue()
    expect(checkLink(record, 'not-the-token', 'identity_check', NOW)).toEqual({ ok: false, reason: 'not_found' })
    expect(checkLink(null, 'anything', 'identity_check', NOW)).toEqual({ ok: false, reason: 'not_found' })
  })

  it('refuses another purpose', () => {
    const { token, record } = issue()
    expect(checkLink(record, token, 'source_of_funds', NOW)).toEqual({ ok: false, reason: 'wrong_purpose' })
  })

  it('refuses at and after expiry', () => {
    const { token, record } = issue()
    expect(checkLink(record, token, 'identity_check', NOW + HOUR - 1).ok).toBe(true)
    expect(checkLink(record, token, 'identity_check', NOW + HOUR)).toEqual({ ok: false, reason: 'expired' })
  })

  it('refuses a used link', () => {
    const { token, record } = issue()
    const used = markLinkUsed(record, NOW + 5)
    expect(used.usedAt).toBe('2026-12-08T09:00:00.005Z')
    expect(checkLink(used, token, 'identity_check', NOW + 10)).toEqual({ ok: false, reason: 'used' })
    expect(hashLinkToken(token)).toBe(used.tokenHash)
  })

  it('refuses nonsense lifetimes', () => {
    expect(() => issueLink({ partyId: 'p', purpose: 'x', ttlMs: 0, now: NOW })).toThrow()
    expect(() => issueLink({ partyId: 'p', purpose: '', ttlMs: 5, now: NOW })).toThrow()
  })
})

describe('fixed window rate limiter', () => {
  it('allows the limit, then refuses until the window ends', () => {
    let now = 10_000
    const limiter = createFixedWindowRateLimiter({ limit: 3, windowMs: 1000, now: () => now })
    expect(limiter.hit('a')).toEqual({ allowed: true, remaining: 2, resetAt: 11_000 })
    expect(limiter.hit('a').allowed).toBe(true)
    expect(limiter.hit('a')).toEqual({ allowed: true, remaining: 0, resetAt: 11_000 })
    expect(limiter.hit('a')).toEqual({ allowed: false, remaining: 0, resetAt: 11_000 })
    now = 10_999
    expect(limiter.hit('a').allowed).toBe(false)
    now = 11_000
    expect(limiter.hit('a')).toEqual({ allowed: true, remaining: 2, resetAt: 12_000 })
  })

  it('counts keys separately and forgets old windows', () => {
    let now = 0
    const limiter = createFixedWindowRateLimiter({ limit: 1, windowMs: 1000, now: () => now })
    expect(limiter.hit('a').allowed).toBe(true)
    expect(limiter.hit('b').allowed).toBe(true)
    expect(limiter.hit('a').allowed).toBe(false)
    expect(limiter.size()).toBe(2)
    now = 5000
    expect(limiter.hit('c').allowed).toBe(true)
    expect(limiter.size()).toBe(1)
  })

  it('refuses nonsense settings', () => {
    expect(() => createFixedWindowRateLimiter({ limit: 0, windowMs: 1000, now: () => 0 })).toThrow()
    expect(() => createFixedWindowRateLimiter({ limit: 1, windowMs: 0, now: () => 0 })).toThrow()
  })
})
