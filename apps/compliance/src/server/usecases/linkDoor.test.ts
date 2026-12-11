/**
 * The party link's own limits (doors pass, 11 December 2026). With
 * IDENTLAYER_CLIENT_IP_HEADER unset no address is read, and until this pass
 * the link counted only one limit for everyone together (600 a minute), so
 * one caller could close every buyer's link. Now a try on a real link counts
 * against that link (60 a minute) and its organisation (600 a minute), and
 * only tokens that match no link count against the limit for everyone. The
 * numbers are ours (question 155); context.ts builds them.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createSlidingWindowRateLimiter, hashLinkToken, type LinkRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SystemPort } from '../system'
import { PARTY_LINK_PURPOSE } from './_links'
import { openPartyLink, type PublicCtx } from './openPartyLink'

const NOW = Date.UTC(2026, 11, 11, 6)
const DAY = 86_400_000

type Row = LinkRecord & { id: string }
let rows: Map<string, { orgId: string; link: Row }>
let lookups: number

/** A system port that knows only the links below, found by their token's hash, as the store does. */
function system(): SystemPort {
  return {
    findLinkByTokenHash: vi.fn(async (hash: string) => {
      lookups += 1
      return rows.get(hash) ?? null
    }),
  } as unknown as SystemPort
}

function addLink(orgId: string, n: number, change: Partial<LinkRecord> = {}): string {
  const token = `demo-token-${orgId}-${String(n)}`
  const id = `DEMO-LINK-${orgId}-${String(n)}`
  rows.set(hashLinkToken(token), {
    orgId,
    link: { id, partyId: `DEMO-PARTY-${String(n)}`, dealId: `DEMO-DEAL-${orgId}`, purpose: PARTY_LINK_PURPOSE, tokenHash: hashLinkToken(token), expiresAt: new Date(NOW + 3 * DAY).toISOString(), usedAt: null, ...change },
  })
  return token
}

/** The four limits as context.ts sets them: 20 per address, 600 for unknown tokens, 60 per link, 600 per organisation. */
function limits(numbers: { address?: number; unknown?: number; link?: number; organisation?: number } = {}): Omit<PublicCtx, 'system' | 'now'> {
  const limiter = (limit: number) => createSlidingWindowRateLimiter({ limit, windowMs: 60_000, now: () => NOW })
  return {
    rateLimiter: limiter(numbers.address ?? 20),
    globalRateLimiter: limiter(numbers.unknown ?? 600),
    linkRateLimiter: limiter(numbers.link ?? 60),
    organisationRateLimiter: limiter(numbers.organisation ?? 600),
  }
}

/** Opens one token as a caller with no trusted address (the default); the answer's kind. */
async function tryOnce(ctx: PublicCtx, token: string, clientKey: string | null = null, allowUsed = false): Promise<string> {
  const answer = await openPartyLink(ctx, { token, clientKey }, { allowUsed })
  return answer.ok ? (answer.used ? 'status' : 'open') : answer.reason
}

async function tally(ctx: PublicCtx, token: string, times: number): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}
  for (let n = 0; n < times; n += 1) {
    const kind = await tryOnce(ctx, token)
    counts[kind] = (counts[kind] ?? 0) + 1
  }
  return counts
}

beforeEach(() => {
  rows = new Map()
  lookups = 0
})

describe('a flood on one link with no client address', () => {
  it('stops at that link (60 a minute) and leaves another link of the same organisation open', async () => {
    const ctx: PublicCtx = { system: system(), now: new Date(NOW), ...limits() }
    const flooded = addLink('org-demo-realty', 1)
    const other = addLink('org-demo-realty', 2)
    expect(await tally(ctx, flooded, 1_000)).toEqual({ open: 60, rate_limited: 940 })
    expect(await tryOnce(ctx, other)).toBe('open')
  })

  it('counts a refused try against nothing else, so the organisation still has room for its other links', async () => {
    const ctx: PublicCtx = { system: system(), now: new Date(NOW), ...limits() }
    await tally(ctx, addLink('org-demo-realty', 0), 1_000)
    /* 60 counted for the flooded link, then nine more links at their own 60 reach exactly 600. */
    for (let n = 1; n <= 9; n += 1) expect(await tally(ctx, addLink('org-demo-realty', n), 60)).toEqual({ open: 60 })
    expect(await tryOnce(ctx, addLink('org-demo-realty', 10))).toBe('rate_limited')
  })
})

describe('made-up tokens with no client address', () => {
  it('fill only the count for tokens that match no link, and a buyer\'s own link still opens', async () => {
    const ctx: PublicCtx = { system: system(), now: new Date(NOW), ...limits() }
    const buyer = addLink('org-demo-realty', 1)
    const answers = new Set<string>()
    for (let n = 0; n < 1_000; n += 1) answers.add(await tryOnce(ctx, `demo-guess-${String(n)}`))
    expect(answers).toEqual(new Set(['unavailable', 'rate_limited']))
    expect(await tryOnce(ctx, 'demo-guess-again')).toBe('rate_limited')
    expect(await tryOnce(ctx, buyer)).toBe('open')
    /* A malformed token is counted the same way, and looks nothing up. */
    const before = lookups
    expect(await tryOnce(ctx, 'x'.repeat(500))).toBe('rate_limited')
    expect(lookups).toBe(before)
  })
})

describe('one organisation cannot close another\'s links', () => {
  it('holds one organisation at its 600 while another organisation\'s link opens', async () => {
    const ctx: PublicCtx = { system: system(), now: new Date(NOW), ...limits() }
    for (let n = 0; n < 10; n += 1) expect(await tally(ctx, addLink('org-demo-realty', n), 60)).toEqual({ open: 60 })
    expect(await tryOnce(ctx, addLink('org-demo-realty', 10))).toBe('rate_limited')
    expect(await tryOnce(ctx, addLink('org-demo-estates', 1))).toBe('open')
  })
})

describe('a limited link reveals nothing', () => {
  it('answers exactly as a limited made-up token does, whether the link is fresh, used, expired or another organisation\'s', async () => {
    const limited = { ok: false, reason: 'rate_limited' }
    const ctx: PublicCtx = { system: system(), now: new Date(NOW), ...limits({ unknown: 1, link: 1, organisation: 600 }) }
    const fresh = addLink('org-demo-realty', 1)
    const used = addLink('org-demo-realty', 2, { usedAt: new Date(NOW - DAY).toISOString() })
    const expired = addLink('org-demo-estates', 3, { expiresAt: new Date(NOW - DAY).toISOString() })
    await tryOnce(ctx, 'demo-guess')
    for (const token of [fresh, used, expired]) await tryOnce(ctx, token, null, true)
    for (const token of ['demo-guess-2', fresh, used, expired]) {
      expect(await openPartyLink(ctx, { token, clientKey: null }, { allowUsed: true })).toStrictEqual(limited)
    }
    /* Within its limit the used link would have opened the status page; limited, it says no more than any other. */
    expect(await tryOnce({ ...ctx, ...limits() }, used, null, true)).toBe('status')
  })

  it('a per-address limit, when an address is trusted, refuses before anything is looked up', async () => {
    const ctx: PublicCtx = { system: system(), now: new Date(NOW), ...limits({ address: 1 }) }
    const token = addLink('org-demo-realty', 1)
    expect(await tryOnce(ctx, token, '198.51.100.7')).toBe('open')
    const before = lookups
    expect(await tryOnce(ctx, token, '198.51.100.7')).toBe('rate_limited')
    expect(lookups).toBe(before)
    expect(await tryOnce(ctx, token, '198.51.100.8')).toBe('open')
  })
})

describe('the server sets every link limit', () => {
  it('context.ts builds the four scopes with our numbers and both link doors use them', () => {
    const code = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'context.ts'), 'utf8')
    for (const limiter of ["doorLimiter('link_address', 20)", "doorLimiter('link_unknown', 600)", "doorLimiter('link_row', 60)", "doorLimiter('link_organisation', 600)"]) expect(code).toContain(limiter)
    expect(code).toContain('linkRateLimiter: linkRowLimiter(), organisationRateLimiter: linkOrganisationLimiter()')
    expect(code.match(/openPartyLink\(\s*\{[^}]*\.\.\.partyLinkLimits\(\) \}/g)).toHaveLength(2)
    expect(code).not.toContain("'link_everyone'")
  })
})

/*
 * Review of the doors pass: the limits must not become a way to tell a real
 * token from a made-up one. Before this review a token repeated 61 times
 * answered `rate_limited` only if it matched a link, a used or expired link
 * answered `unavailable` while made-up tokens were limited, and a made-up
 * token answered `unavailable` while a real one's organisation was limited.
 * Each test below failed against that order.
 */
describe('the limits do not tell a real token from a made-up one', () => {
  /** The answers to `times` tries of one token, through getLinkContext's call (no used links). */
  async function answers(ctx: PublicCtx, token: string, times: number): Promise<string[]> {
    const out: string[] = []
    for (let n = 0; n < times; n += 1) out.push(JSON.stringify(await openPartyLink(ctx, { token, clientKey: null })))
    return out
  }

  it('repeating an expired, used or other-purpose link answers exactly as repeating a made-up token', async () => {
    const make = () => ({ system: system(), now: new Date(NOW), ...limits() }) as PublicCtx
    const expired = addLink('org-demo-realty', 1, { expiresAt: new Date(NOW - DAY).toISOString() })
    const used = addLink('org-demo-realty', 2, { usedAt: new Date(NOW - DAY).toISOString() })
    const other = addLink('org-demo-realty', 3, { purpose: 'demo_other_purpose' } as Partial<LinkRecord>)
    const guess = await answers(make(), 'demo-guess-repeated', 70)
    expect(guess.slice(60)).toEqual(Array(10).fill(JSON.stringify({ ok: false, reason: 'rate_limited' })))
    for (const token of [expired, used, other]) expect(await answers(make(), token, 70)).toEqual(guess)
  })

  it('while made-up tokens are limited, an unusable real link is limited the same way', async () => {
    const ctx: PublicCtx = { system: system(), now: new Date(NOW), ...limits({ unknown: 5 }) }
    const expired = addLink('org-demo-realty', 1, { expiresAt: new Date(NOW - DAY).toISOString() })
    const fresh = addLink('org-demo-realty', 2)
    for (let n = 0; n < 5; n += 1) await tryOnce(ctx, `demo-guess-${String(n)}`)
    expect(await tryOnce(ctx, 'demo-guess-next')).toBe('rate_limited')
    expect(await tryOnce(ctx, expired)).toBe('rate_limited')
    /* A buyer's usable link still opens: that is what the separate counts are for. */
    expect(await tryOnce(ctx, fresh)).toBe('open')
  })

  it('an organisation at its limit does not make its unusable links answer differently from a made-up token', async () => {
    const ctx: PublicCtx = { system: system(), now: new Date(NOW), ...limits({ organisation: 3 }) }
    const expired = addLink('org-demo-realty', 9, { expiresAt: new Date(NOW - DAY).toISOString() })
    for (let n = 0; n < 3; n += 1) expect(await tryOnce(ctx, addLink('org-demo-realty', n))).toBe('open')
    expect(await tryOnce(ctx, addLink('org-demo-realty', 5))).toBe('rate_limited')
    expect(await tryOnce(ctx, 'demo-guess')).toBe('unavailable')
    expect(await tryOnce(ctx, expired)).toBe('unavailable')
  })

  it('a flood of distinct made-up tokens cannot fill the per-link counter and close real links', async () => {
    const tight = createSlidingWindowRateLimiter({ limit: 60, windowMs: 60_000, now: () => NOW, maxKeys: 700 })
    const ctx: PublicCtx = { system: system(), now: new Date(NOW), ...limits(), linkRateLimiter: tight }
    const buyer = addLink('org-demo-realty', 1)
    for (let n = 0; n < 5_000; n += 1) await tryOnce(ctx, `demo-guess-${String(n)}`)
    expect(await tryOnce(ctx, buyer)).toBe('open')
  })
})
