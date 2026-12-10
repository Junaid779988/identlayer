import { describe, expect, it } from 'vitest'
import {
  API_FORBIDDEN_SCOPE_WORDS,
  API_SCOPES,
  apiKeyPrefix,
  checkApiKey,
  generateApiKey,
  hashApiKey,
  keyAllows,
  looksLikeApiKey,
  normaliseScopes,
  readBearer,
} from './api-keys'
import { API_PAGE_MAX_LIMIT, decodeCursor, encodeCursor, InvalidCursorError, pageLimit, paginate, type Page } from './api-pagination'
import { IDEMPOTENCY_LOCK_MS, IDEMPOTENCY_TTL_MS, idempotencyDecision, isValidIdempotencyKey, requestFingerprint, shouldKeepIdempotentAnswer } from './api-idempotency'
import { API_ERROR_CODES, API_ERROR_MESSAGE, API_ERROR_STATUS, API_NEUTRAL_DETAIL, apiCodeForUseCase, apiErrorBody } from './api-errors'
import { tippingOffWords } from './email'
import { API_DEAL_KEYS, API_PARTY_KEYS, toApiDeal, toApiLink, toApiParty, toApiPayment, type AgentDealSource, type AgentPartySource } from './api-resources'
import { createApiStore } from './api-store'

const NOW = new Date('2026-12-09T06:00:00.000Z')

describe('API keys', () => {
  it('makes a random key, keeps only its hash, and shows a short prefix', () => {
    const a = generateApiKey({ mode: 'test' })
    const b = generateApiKey({ mode: 'live' })
    expect(a.token).not.toBe(b.token)
    expect(a.token).toMatch(/^il_test_[A-Za-z0-9_-]{43}$/)
    expect(b.token.startsWith('il_live_')).toBe(true)
    expect(a.hash).toBe(hashApiKey(a.token))
    expect(a.prefix).toBe(a.token.slice(0, 12))
    expect(a.prefix).toBe(apiKeyPrefix(a.token))
    expect(looksLikeApiKey(a.token)).toBe(true)
    expect(looksLikeApiKey(`${a.token}x`)).toBe(false)
    expect(() => generateApiKey({ mode: 'test', random: () => new Uint8Array(3) })).toThrow()
    expect(generateApiKey({ mode: 'test', random: (n) => new Uint8Array(n) }).token).toBe(`il_test_${'A'.repeat(43)}`)
  })

  it('reads only a bearer token from the Authorization header', () => {
    expect(readBearer('Bearer abc')).toBe('abc')
    expect(readBearer('bearer   abc  ')).toBe('abc')
    expect(readBearer('Basic abc')).toBeNull()
    expect(readBearer('Bearer')).toBeNull()
    expect(readBearer('Bearer a b')).toBeNull()
    expect(readBearer(null)).toBeNull()
    expect(readBearer(`Bearer ${'x'.repeat(200)}`)).toBeNull()
  })

  it('refuses a missing, unknown or revoked key', () => {
    const { token } = generateApiKey({ mode: 'test' })
    expect(checkApiKey(null, null)).toEqual({ ok: false, reason: 'missing' })
    expect(checkApiKey(token, null)).toEqual({ ok: false, reason: 'unknown' })
    expect(checkApiKey('not-a-key', { revokedAt: null })).toEqual({ ok: false, reason: 'unknown' })
    expect(checkApiKey(token, { revokedAt: NOW.toISOString() })).toEqual({ ok: false, reason: 'revoked' })
    expect(checkApiKey(token, { revokedAt: null })).toMatchObject({ ok: true })
  })

  it('allows only the scopes a key holds, with nothing implied', () => {
    expect(keyAllows(['deals:read'], 'deals:read')).toBe(true)
    expect(keyAllows(['deals:write'], 'deals:read')).toBe(false)
    expect(keyAllows([], 'webhooks:manage')).toBe(false)
    expect(normaliseScopes(['links:write', 'deals:read', 'deals:read', 'reports:read', 7])).toEqual(['deals:read', 'links:write'])
  })

  it('has no scope that reaches officer-only material', () => {
    for (const scope of API_SCOPES) for (const word of API_FORBIDDEN_SCOPE_WORDS) expect(scope).not.toContain(word)
    expect(API_SCOPES).toEqual(['deals:read', 'deals:write', 'parties:write', 'links:write', 'webhooks:manage'])
  })
})

describe('cursor pagination', () => {
  const items = Array.from({ length: 7 }, (_, index) => ({ id: `d${String(index)}`, createdAt: `2026-12-0${String(1 + (index % 3))}T00:00:00.000Z` }))

  it('walks every item once, newest first, with a stable order on equal times', () => {
    const seen: string[] = []
    let cursor: string | null = null
    let pages = 0
    do {
      const page: Page<(typeof items)[number]> = paginate(items, { limit: 3, cursor })
      seen.push(...page.data.map((item) => item.id))
      cursor = page.nextCursor
      expect(page.hasMore).toBe(cursor !== null)
      pages += 1
    } while (cursor !== null)
    expect(pages).toBe(3)
    expect(new Set(seen).size).toBe(7)
    expect(seen).toEqual(['d5', 'd2', 'd4', 'd1', 'd6', 'd3', 'd0'])
  })

  it('does not skip or repeat when a newer item is added between pages', () => {
    const first = paginate(items, { limit: 3 })
    const grown = [...items, { id: 'z', createdAt: '2026-12-31T00:00:00.000Z' }]
    const second = paginate(grown, { limit: 3, cursor: first.nextCursor })
    expect(second.data.map((item) => item.id)).toEqual(['d1', 'd6', 'd3'])
  })

  it('clamps the page size and refuses a cursor it did not make', () => {
    expect(pageLimit(undefined)).toBe(20)
    expect(pageLimit(0)).toBe(1)
    expect(pageLimit(10_000)).toBe(API_PAGE_MAX_LIMIT)
    expect(decodeCursor(encodeCursor({ id: 'a', createdAt: 'b' }))).toEqual({ id: 'a', createdAt: 'b' })
    expect(() => decodeCursor('!!')).toThrow(InvalidCursorError)
    expect(() => decodeCursor(Buffer.from('{"a":1}').toString('base64url'))).toThrow(InvalidCursorError)
    expect(paginate([], { limit: 5 })).toEqual({ data: [], hasMore: false, nextCursor: null })
  })
})

describe('idempotency', () => {
  const fingerprint = requestFingerprint('post', '/v1/deals', { a: 1, b: 2 })

  it('fingerprints the request, not the order of its fields', () => {
    expect(requestFingerprint('POST', '/v1/deals', { b: 2, a: 1 })).toBe(fingerprint)
    expect(requestFingerprint('POST', '/v1/deals', { a: 1, b: 3 })).not.toBe(fingerprint)
    expect(requestFingerprint('POST', '/v1/other', { a: 1, b: 2 })).not.toBe(fingerprint)
  })

  it('runs a new key, replays a finished one, and refuses a reused or running one', () => {
    const at = NOW.toISOString()
    expect(idempotencyDecision(null, fingerprint, NOW)).toEqual({ kind: 'run' })
    expect(idempotencyDecision({ fingerprint, state: 'done', createdAt: at, status: 201, body: { id: 'd' } }, fingerprint, NOW)).toEqual({ kind: 'replay', status: 201, body: { id: 'd' } })
    expect(idempotencyDecision({ fingerprint: 'other', state: 'done', createdAt: at, status: 201, body: {} }, fingerprint, NOW)).toEqual({ kind: 'mismatch' })
    expect(idempotencyDecision({ fingerprint, state: 'running', createdAt: at, status: null, body: null }, fingerprint, NOW)).toEqual({ kind: 'in_progress' })
    const stale = new Date(NOW.getTime() + IDEMPOTENCY_LOCK_MS + 1)
    expect(idempotencyDecision({ fingerprint, state: 'running', createdAt: at, status: null, body: null }, fingerprint, stale)).toEqual({ kind: 'run' })
    const expired = new Date(NOW.getTime() + IDEMPOTENCY_TTL_MS)
    expect(idempotencyDecision({ fingerprint: 'other', state: 'done', createdAt: at, status: 201, body: {} }, fingerprint, expired)).toEqual({ kind: 'run' })
  })

  it('checks the key and keeps only answers that are not server faults', () => {
    expect(isValidIdempotencyKey('a-b_c:1')).toBe(true)
    expect(isValidIdempotencyKey('')).toBe(false)
    expect(isValidIdempotencyKey('has space')).toBe(false)
    expect(isValidIdempotencyKey('x'.repeat(256))).toBe(false)
    expect(shouldKeepIdempotentAnswer(201)).toBe(true)
    expect(shouldKeepIdempotentAnswer(400)).toBe(true)
    expect(shouldKeepIdempotentAnswer(500)).toBe(false)
  })
})

describe('API errors', () => {
  it('has one shape, a status for every code, and maps use-case codes', () => {
    for (const code of API_ERROR_CODES) expect(API_ERROR_STATUS[code]).toBeGreaterThanOrEqual(400)
    expect(apiErrorBody('not_found', 'req_1')).toEqual({ error: { code: 'not_found', message: expect.any(String), details: [], requestId: 'req_1' } })
    expect(apiErrorBody('invalid_request', 'r', { details: ['type: required'] }).error.details).toEqual(['type: required'])
    expect(apiCodeForUseCase('invalid_input')).toBe('invalid_request')
    expect(apiCodeForUseCase('blocked')).toBe('blocked')
    expect(apiCodeForUseCase('something else')).toBe('internal_error')
  })

  it('never carries a refused word: every message passes, and a detail or message that would carry one is replaced (words pass)', () => {
    for (const code of API_ERROR_CODES) expect(tippingOffWords(API_ERROR_MESSAGE[code]), code).toEqual([])
    const body = apiErrorBody('invalid_request', 'r', { details: ['community: Use a name without words such as report or hold', 'unit: required', 'the deal is on hold', 'report: required'] })
    expect(body.error.details).toEqual([`community: ${API_NEUTRAL_DETAIL}`, 'unit: required', API_NEUTRAL_DETAIL, API_NEUTRAL_DETAIL])
    expect(apiErrorBody('blocked', 'r', { message: 'A report is due' }).error.message).toBe(API_ERROR_MESSAGE.blocked)
    expect(apiErrorBody('blocked', 'r', { message: 'Wait a minute' }).error.message).toBe('Wait a minute')
    /* Disguised words too (word-normalise.ts). */
    expect(apiErrorBody('invalid_request', 'r', { details: ['community: r e p o r t'] }).error.details).toEqual([`community: ${API_NEUTRAL_DETAIL}`])
    expect(tippingOffWords(API_NEUTRAL_DETAIL)).toEqual([])
  })
})

describe('API resources', () => {
  const party: AgentPartySource & { secret?: string } = {
    partyId: 'p1',
    displayName: 'Demo Buyer',
    side: 'buyer',
    kind: 'individual',
    steps: { identity: 'done', owners: 'not_needed', sourceOfFunds: 'open', screening: 'done' },
    stepsDone: 2,
    stepsTotal: 3,
    stage: 'with_party',
    waitingOn: 'party',
    link: { sentAt: 'a', expiresAt: 'b', open: true },
    secret: 'never',
  }
  const deal: AgentDealSource & { reports?: unknown } = {
    dealId: 'd1',
    type: 'purchase',
    emirate: 'Dubai',
    community: 'Demo Creek',
    unit: '1',
    reference: null,
    tenure: 'freehold',
    priceAed: 1,
    expectedPaymentMethods: ['mortgage', 'bank_transfer'],
    status: 'with_compliance',
    next: 'wait_for_parties',
    waitingOn: 'party',
    parties: [party],
    createdAt: 'c',
    reports: ['never'],
  }

  it('copies the named fields and nothing else', () => {
    const apiParty = toApiParty(party)
    expect(Object.keys(apiParty).sort()).toEqual([...API_PARTY_KEYS].sort())
    expect(apiParty.status).toBe('with_party')
    const apiDeal = toApiDeal(deal)
    expect(Object.keys(apiDeal).sort()).toEqual([...API_DEAL_KEYS].sort())
    expect(JSON.stringify(apiDeal)).not.toContain('never')
    /* In core's order (PAYMENT_METHODS), whatever order they came in. */
    expect(apiDeal.expectedPaymentMethods).toEqual(['bank_transfer', 'mortgage'])
    expect(toApiPayment({ id: 'x', dealId: 'd1', method: 'cash', amountAed: 60000, paidOn: null, recordedAt: 'r' })).toEqual({ object: 'payment', id: 'x', dealId: 'd1', method: 'cash', amountAed: 60000, paidOn: null, recordedAt: 'r' })
    expect(toApiLink({ linkId: 'l', partyId: 'p1', dealId: null, url: 'u', expiresAt: 'e' }).object).toBe('link')
  })
})

describe('API store', () => {
  it('stores keys by hash, finds them, and revokes without deleting', async () => {
    const store = await createApiStore({ now: () => NOW })
    const key = await store.keys.insert({ orgId: 'o', name: 'CRM', prefix: 'il_test_abcd', hash: 'h', scopes: ['deals:read'], mode: 'test', createdBy: 'u', revokedAt: null, revokedBy: null, lastUsedAt: null })
    expect(await store.keys.byHash('h')).toEqual(key)
    expect(await store.keys.get('other', key.id)).toBeNull()
    await store.keys.update('o', key.id, { revokedAt: NOW.toISOString(), revokedBy: 'u' })
    expect((await store.keys.list('o'))[0]?.revokedAt).toBe(NOW.toISOString())
    await expect(store.keys.update('other', key.id, { revokedAt: null })).rejects.toThrow()
  })

  it('keeps the request log append-only and per organisation', async () => {
    const store = await createApiStore()
    await store.requests.append({ orgId: 'o', keyId: 'k', keyPrefix: 'p', method: 'GET', route: '/v1/deals', status: 200, requestId: 'r1', at: '2026-12-09T06:00:00.000Z', replayed: false })
    await store.requests.append({ orgId: 'o', keyId: 'k', keyPrefix: 'p', method: 'POST', route: '/v1/deals', status: 201, requestId: 'r2', at: '2026-12-09T06:00:01.000Z', replayed: false })
    expect((await store.requests.list('o')).map((row) => row.requestId)).toEqual(['r2', 'r1'])
    expect(await store.requests.list('x')).toEqual([])
    expect(Object.keys(store.requests).sort()).toEqual(['append', 'list'])
  })

  it('persists to a file and reads it back', async () => {
    const fs = await import('node:fs')
    const os = await import('node:os')
    const path = await import('node:path')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'api-store-'))
    const file = path.join(dir, 'api.json')
    const first = await createApiStore({ path: file })
    await first.snapshots.put('o', { deals: { d: { parties: {}, payments: ['x'] } } })
    await first.idempotency.put({ orgId: 'o', key: 'k', fingerprint: 'f', state: 'done', createdAt: new Date().toISOString(), status: 201, body: { ok: 1 } })
    const second = await createApiStore({ path: file })
    expect(await second.snapshots.get('o')).toEqual({ deals: { d: { parties: {}, payments: ['x'] } } })
    expect((await second.idempotency.get('o', 'k'))?.body).toEqual({ ok: 1 })
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
