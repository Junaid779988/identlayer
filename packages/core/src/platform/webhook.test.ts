import { describe, expect, it } from 'vitest'
import type { ApiDeal, ApiParty, ApiPayment } from './api-resources'
import { afterAttempt, attemptSucceeded, deliveryIsDue, WEBHOOK_MAX_ATTEMPTS, webhookUrlProblem, type DeliveryAttempt } from './webhook-delivery'
import { diffWebhookSnapshots, EMPTY_WEBHOOK_SNAPSHOT, isWebhookEventType, snapshotOf, WEBHOOK_EVENT_TYPES, webhookEnvelope } from './webhook-events'
import { generateWebhookSecret, parseSignatureHeader, signWebhook, verifyWebhookSignature } from './webhook-signing'

const NOW = new Date('2026-12-09T06:00:00.000Z')
const T = Math.floor(NOW.getTime() / 1000)

describe('webhook signatures', () => {
  const secret = generateWebhookSecret()
  const body = '{"id":"evt_1","type":"deal.created"}'

  it('signs t.body with HMAC SHA-256 and verifies it', () => {
    const header = signWebhook({ secret, timestamp: T, body })
    expect(header).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/)
    expect(verifyWebhookSignature({ secret, header, body, now: T + 10 })).toEqual({ ok: true, timestamp: T })
  })

  it('refuses a changed body, another secret, an old timestamp and a bad header', () => {
    const header = signWebhook({ secret, timestamp: T, body })
    expect(verifyWebhookSignature({ secret, header, body: `${body} `, now: T })).toEqual({ ok: false, reason: 'mismatch' })
    expect(verifyWebhookSignature({ secret: generateWebhookSecret(), header, body, now: T })).toEqual({ ok: false, reason: 'mismatch' })
    expect(verifyWebhookSignature({ secret, header, body, now: T + 301 })).toEqual({ ok: false, reason: 'too_old' })
    expect(verifyWebhookSignature({ secret, header: 'v1=abc', body, now: T })).toEqual({ ok: false, reason: 'malformed' })
    expect(verifyWebhookSignature({ secret, header: null, body, now: T })).toEqual({ ok: false, reason: 'missing' })
  })

  it('accepts any of several v1 values, and makes distinct secrets', () => {
    const good = signWebhook({ secret, timestamp: T, body }).split(',')[1] ?? ''
    const header = `t=${String(T)},v1=${'0'.repeat(64)},${good}`
    expect(parseSignatureHeader(header)?.signatures).toHaveLength(2)
    expect(verifyWebhookSignature({ secret, header, body, now: T }).ok).toBe(true)
    expect(secret).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/)
    expect(generateWebhookSecret()).not.toBe(secret)
    expect(() => signWebhook({ secret: '', timestamp: T, body })).toThrow()
  })
})

function party(id: string, status: ApiParty['status'], identity: ApiParty['steps']['identity'] = 'open'): ApiParty {
  return {
    object: 'party',
    id,
    displayName: `Demo ${id}`,
    side: 'buyer',
    kind: 'individual',
    status,
    waitingOn: status === 'with_compliance' ? 'compliance' : status === 'with_party' ? 'party' : 'you',
    steps: { identity, owners: 'not_needed', sourceOfFunds: 'open', screening: 'open' },
    stepsDone: identity === 'done' ? 1 : 0,
    stepsTotal: 3,
    link: null,
  }
}

function deal(id: string, parties: ApiParty[], createdAt = '2026-12-09T05:00:00.000Z'): ApiDeal {
  return { object: 'deal', id, type: 'purchase', emirate: 'Dubai', community: 'Demo', unit: '1', reference: null, tenure: 'freehold', priceAed: null, expectedPaymentMethods: [], status: 'with_compliance', next: 'send_links', waitingOn: 'you', parties, createdAt }
}

const payment = (id: string, dealId: string): ApiPayment => ({ object: 'payment', id, dealId, method: 'bank_transfer', amountAed: 10, paidOn: null, recordedAt: '2026-12-09T05:30:00.000Z' })

describe('webhook events', () => {
  it('are the four agent-safe events and nothing else', () => {
    expect(WEBHOOK_EVENT_TYPES).toEqual(['deal.created', 'party.link_completed', 'party.status_changed', 'payment.recorded'])
    for (const type of WEBHOOK_EVENT_TYPES) expect(type).not.toMatch(/screen|match|risk|report|flag|decision|hold/)
    expect(isWebhookEventType('report.created')).toBe(false)
  })

  it('finds a new deal, a new payment, a status change and a completed link', () => {
    const first = [{ deal: deal('d1', [party('p1', 'needs_link')]), payments: [] }]
    expect(diffWebhookSnapshots(EMPTY_WEBHOOK_SNAPSHOT, first).map((event) => event.type)).toEqual(['deal.created'])
    const before = snapshotOf(first)
    expect(diffWebhookSnapshots(before, first)).toEqual([])

    const sent = [{ deal: deal('d1', [party('p1', 'with_party')]), payments: [payment('pay1', 'd1')] }]
    const events = diffWebhookSnapshots(before, sent)
    expect(events.map((event) => event.type)).toEqual(['payment.recorded', 'party.status_changed'])
    expect(events[1]).toMatchObject({ data: { dealId: 'd1', previousStatus: 'needs_link', party: { status: 'with_party' } } })

    const progressed = [{ deal: deal('d1', [party('p1', 'with_party', 'done')]), payments: [payment('pay1', 'd1')] }]
    expect(diffWebhookSnapshots(snapshotOf(sent), progressed).map((event) => event.type)).toEqual(['party.status_changed'])

    const handedIn = [{ deal: deal('d1', [party('p1', 'with_compliance', 'done')]), payments: [payment('pay1', 'd1')] }]
    expect(diffWebhookSnapshots(snapshotOf(progressed), handedIn).map((event) => event.type)).toEqual(['party.link_completed', 'party.status_changed'])
  })

  it('reports a party added to a known deal with no previous status', () => {
    const before = snapshotOf([{ deal: deal('d1', []), payments: [] }])
    const events = diffWebhookSnapshots(before, [{ deal: deal('d1', [party('p2', 'needs_link')]), payments: [] }])
    expect(events).toEqual([{ type: 'party.status_changed', data: { dealId: 'd1', party: party('p2', 'needs_link'), previousStatus: null } }])
  })

  it('wraps an event in a versioned envelope', () => {
    const [event] = diffWebhookSnapshots(EMPTY_WEBHOOK_SNAPSHOT, [{ deal: deal('d1', []), payments: [] }])
    if (event === undefined) throw new Error('no event')
    expect(webhookEnvelope(event, 'evt_1', NOW.toISOString())).toEqual({ id: 'evt_1', object: 'event', type: 'deal.created', apiVersion: 'v1', createdAt: NOW.toISOString(), data: event.data })
  })
})

describe('webhook delivery', () => {
  const failed = (manual = false): DeliveryAttempt => ({ at: NOW.toISOString(), responseStatus: 500, error: null, durationMs: 3, manual })
  const ok: DeliveryAttempt = { at: NOW.toISOString(), responseStatus: 204, error: null, durationMs: 3, manual: false }

  it('counts 2xx as delivered and retries with growing waits, then gives up', () => {
    expect(attemptSucceeded(ok)).toBe(true)
    expect(attemptSucceeded({ responseStatus: null })).toBe(false)
    expect(attemptSucceeded({ responseStatus: 302 })).toBe(false)
    expect(afterAttempt([], NOW)).toEqual({ state: 'pending', nextAttemptAt: NOW.toISOString() })
    expect(afterAttempt([ok], NOW)).toEqual({ state: 'delivered', nextAttemptAt: null })
    expect(afterAttempt([failed()], NOW)).toEqual({ state: 'retrying', nextAttemptAt: '2026-12-09T06:01:00.000Z' })
    expect(afterAttempt([failed(), failed()], NOW).nextAttemptAt).toBe('2026-12-09T06:05:00.000Z')
    const all = Array.from({ length: WEBHOOK_MAX_ATTEMPTS }, () => failed())
    expect(afterAttempt(all, NOW)).toEqual({ state: 'failed', nextAttemptAt: null })
    expect(afterAttempt([failed(), failed(true)], NOW)).toEqual({ state: 'failed', nextAttemptAt: null })
  })

  it('knows when a delivery is due', () => {
    expect(deliveryIsDue({ state: 'retrying', nextAttemptAt: NOW.toISOString() }, NOW)).toBe(true)
    expect(deliveryIsDue({ state: 'retrying', nextAttemptAt: '2026-12-09T07:00:00.000Z' }, NOW)).toBe(false)
    expect(deliveryIsDue({ state: 'delivered', nextAttemptAt: null }, NOW)).toBe(false)
  })

  it('takes only public https addresses, except local hosts in local mode', () => {
    expect(webhookUrlProblem('https://crm.example.com/hooks', { allowLocal: false })).toBeNull()
    expect(webhookUrlProblem('http://crm.example.com/hooks', { allowLocal: false })).toBe('not_https')
    expect(webhookUrlProblem('https://localhost/hooks', { allowLocal: false })).toBe('private_address')
    expect(webhookUrlProblem('https://10.0.0.4/hooks', { allowLocal: false })).toBe('private_address')
    expect(webhookUrlProblem('https://172.20.1.1/hooks', { allowLocal: false })).toBe('private_address')
    expect(webhookUrlProblem('https://[::1]/hooks', { allowLocal: false })).toBe('private_address')
    expect(webhookUrlProblem('https://169.254.169.254/latest', { allowLocal: false })).toBe('private_address')
    expect(webhookUrlProblem('https://user:pw@crm.example.com/', { allowLocal: false })).toBe('credentials')
    expect(webhookUrlProblem('not a url', { allowLocal: false })).toBe('invalid')
    expect(webhookUrlProblem('ftp://crm.example.com', { allowLocal: false })).toBe('not_https')
    expect(webhookUrlProblem('http://127.0.0.1:4000/hooks', { allowLocal: true })).toBeNull()
    expect(webhookUrlProblem('http://crm.example.com/hooks', { allowLocal: true })).toBe('not_https')
  })

  /* Review of M14: addresses that reach this machine or a private network although they are not written as one. */
  it('refuses private and local hosts however they are written', () => {
    const blocked = [
      'https://localhost./hooks',
      'https://LOCALHOST/hooks',
      'https://api.localhost./hooks',
      'https://2130706433/hooks',
      'https://0x7f.1/hooks',
      'https://0.0.0.0/hooks',
      'https://[::]/hooks',
      'https://[::127.0.0.1]/hooks',
      'https://[::ffff:127.0.0.1]/hooks',
      'https://[0:0:0:0:0:ffff:a00:1]/hooks',
      'https://[64:ff9b::a9fe:a9fe]/hooks',
      'https://[2002:7f00:1::]/hooks',
      'https://[fe90::1]/hooks',
      'https://[fec0::1]/hooks',
      'https://[fd12:3456::1]/hooks',
      'https://[ff02::1]/hooks',
      'https://224.0.0.1/hooks',
      'https://255.255.255.255/hooks',
      'https://198.18.0.1/hooks',
      'https://192.0.0.8/hooks',
      'https://metadata.google.internal/computeMetadata',
    ]
    for (const url of blocked) expect(webhookUrlProblem(url, { allowLocal: false }), url).toBe('private_address')
    for (const url of ['https://crm.example.com./hooks', 'https://[2606:4700::1111]/hooks', 'https://93.184.215.14/hooks']) expect(webhookUrlProblem(url, { allowLocal: false }), url).toBeNull()
  })
})
