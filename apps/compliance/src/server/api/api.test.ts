/**
 * The public API and webhooks (M14), through handleApiRequest with the same
 * operation table the route handlers serve. Acceptance:
 *  - a key without the scope is refused; a revoked key is refused;
 *  - a party with a REAR draft reads exactly like an identical party without
 *    one, in every API answer and every webhook payload;
 *  - webhook signatures verify;
 *  - an idempotent retry does not create a second deal.
 */
import {
  addDays,
  apiErrorBody,
  createApiStore,
  createSlidingWindowRateLimiter,
  dubaiDate,
  PAYMENT_METHODS,
  tippingOffWords,
  verifyWebhookSignature,
  type ApiStore,
  type RateLimiter,
  type WebhookDeliveryRow,
} from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { callerOf, seededHarness, type Harness } from '../../test/harness'
import { API_CLIENT_USER_ID, createApiKey, createWebhookEndpoint, revokeApiKey, type ApiDeps, type WebhookRequest } from '../usecases'
import { FIELD_REFUSALS } from '../../config/name-refusals'
import { buildApiCtx } from './ctx'
import { handleApiRequest, type ApiEnvironment } from './handler'
import { OPERATIONS, openApiDocument, type OperationId } from './openapi'
import { API_ROUTES } from './operations'

const ORG = 'org-demo-realty'
/** Words that must never reach the API client. */
const OFFICER_WORDS = /\b(REAR|DPMSR|STR|SAR|PNMR|CNMR|goAML)\b|suspici|report|screening result|match|risk|red flag|\bhold\b/i

interface Sent extends WebhookRequest {
  at: number
}

interface World {
  h: Harness
  store: ApiStore
  deps: ApiDeps
  sent: Sent[]
  answer: { status: number }
  limiter: RateLimiter
  env: ApiEnvironment
  call(id: OperationId, options: { key?: string | null; params?: Record<string, string>; body?: unknown; idempotencyKey?: string; query?: string }): Promise<{ status: number; body: any; headers: Headers }>
  makeKey(scopes: string[], name?: string): Promise<{ token: string; id: string }>
}

/**
 * The API store the world uses: the local one, or another set by a file that
 * runs this whole suite again on it (api.postgres.test.ts, the Postgres API
 * store of supabase mode).
 */
const API_TEST_STORE = Symbol.for('identlayer.apiTestStore')
type ApiTestStoreFactory = (now: () => Date) => Promise<ApiStore>
const apiTestStore = (globalThis as { [API_TEST_STORE]?: ApiTestStoreFactory })[API_TEST_STORE]

async function world(options: { limit?: number } = {}): Promise<World> {
  const h = await seededHarness()
  const store = apiTestStore !== undefined ? await apiTestStore(() => h.now) : await createApiStore({ now: () => h.now })
  const sent: Sent[] = []
  const answer = { status: 204 }
  const deps: ApiDeps = {
    store,
    clock: () => h.now,
    mode: 'test',
    allowLocalWebhooks: true,
    send: async (request) => {
      sent.push({ ...request, at: h.now.getTime() })
      return answer.status === 0 ? { error: 'network', durationMs: 1 } : { status: answer.status, durationMs: 1 }
    },
  }
  const limiter = createSlidingWindowRateLimiter({ limit: options.limit ?? 1000, windowMs: 60_000, now: () => h.now.getTime() })
  const env: ApiEnvironment = { base: async () => h.base(), deps: async () => deps, limiter: () => limiter }
  const w: World = {
    h,
    store,
    deps,
    sent,
    answer,
    limiter,
    env,
    async call(id, { key, params = {}, body, idempotencyKey, query = '' }) {
      const route = API_ROUTES[id]
      let path = route.operation.route.replace('/v1', '/api/v1')
      for (const [name, value] of Object.entries(params)) path = path.replace(`{${name}}`, encodeURIComponent(value))
      const headers: Record<string, string> = {}
      if (key !== null && key !== undefined) headers['authorization'] = `Bearer ${key}`
      if (body !== undefined) headers['content-type'] = 'application/json'
      if (idempotencyKey !== undefined) headers['idempotency-key'] = idempotencyKey
      const request = new Request(`https://demo.identlayer.test${path}${query}`, { method: route.operation.method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
      const response = await handleApiRequest(request, route.operation, route.work(params), env)
      return { status: response.status, body: await response.json(), headers: response.headers }
    },
    async makeKey(scopes, name = `Demo CRM ${String(Math.random()).slice(2, 8)}`) {
      const made = await createApiKey(h.as('owner'), { name, scopes: scopes as never }, deps)
      return { token: made.token, id: made.key.id }
    },
  }
  return w
}

const ALL = ['deals:read', 'deals:write', 'parties:write', 'links:write', 'webhooks:manage']
const newDeal = { type: 'purchase', emirate: 'Dubai', community: 'Demo Harbour', unit: '1204', tenure: 'freehold', priceAed: 2_100_000 }

/** An answer with ids and times taken out, to compare two records that differ only in which record they are. */
function shape(value: unknown, ids: readonly string[]): unknown {
  let text = JSON.stringify(value)
  for (const id of ids) text = text.split(id).join('ID')
  return JSON.parse(text.replace(/"\d{4}-\d{2}-\d{2}T[^"]+"/g, '"TIME"').replace(/https?:\/\/[^"]+/g, 'URL'))
}

describe('API keys in settings', () => {
  let w: World
  beforeEach(async () => {
    w = await world()
  })

  it('are made by the owner, shown once and stored as a hash', async () => {
    const made = await createApiKey(w.h.as('owner'), { name: 'Demo CRM', scopes: ['deals:read'] }, w.deps)
    expect(made.token).toMatch(/^il_test_/)
    const rows = await w.store.keys.list(ORG)
    expect(rows).toHaveLength(1)
    expect(JSON.stringify(rows)).not.toContain(made.token)
    expect(made.key.prefix).toBe(made.token.slice(0, 12))
    await expect(createApiKey(w.h.as('owner'), { name: 'demo crm', scopes: ['deals:read'] }, w.deps)).rejects.toMatchObject({ code: 'conflict' })
    await expect(createApiKey(w.h.as('owner'), { name: 'x', scopes: [] }, w.deps)).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(createApiKey(w.h.as('owner'), { name: 'x', scopes: ['reports:read' as never] }, w.deps)).rejects.toMatchObject({ code: 'invalid_input' })
  })

  it('are refused to agents, officers, viewers and other organisations', async () => {
    for (const persona of ['agent', 'officer', 'deputy', 'viewer', 'developer-owner', 'managed-officer'] as const) {
      await expect(createApiKey(w.h.as(persona), { name: 'Demo', scopes: ['deals:read'] }, w.deps), persona).rejects.toMatchObject({ code: 'not_permitted' })
    }
  })

  it('write an event when made and revoked, and revoking twice changes nothing', async () => {
    const { id } = await w.makeKey(['deals:read'])
    const first = await revokeApiKey(w.h.as('owner'), { keyId: id }, w.deps)
    const second = await revokeApiKey(w.h.as('owner'), { keyId: id }, w.deps)
    expect(second.key.revokedAt).toBe(first.key.revokedAt)
    const kinds = (await w.h.host.store.events.list(callerOf('user-demo-owner'), ORG)).map((event) => event.kind)
    expect(kinds.filter((kind) => kind === 'api_key.created')).toHaveLength(1)
    expect(kinds.filter((kind) => kind === 'api_key.revoked')).toHaveLength(1)
    await expect(revokeApiKey(w.h.as('owner'), { keyId: 'nope' }, w.deps)).rejects.toMatchObject({ code: 'not_found' })
  })
})

describe('the API refuses', () => {
  let w: World
  beforeEach(async () => {
    w = await world()
  })

  it('a request with no key or an unknown key', async () => {
    const none = await w.call('listDeals', { key: null })
    expect(none.status).toBe(401)
    expect(none.body).toEqual({ error: { code: 'unauthorized', message: expect.any(String), details: [], requestId: expect.stringMatching(/^req_/) } })
    expect(none.headers.get('www-authenticate')).toBe('Bearer')
    const unknown = await w.call('listDeals', { key: `il_test_${'A'.repeat(43)}` })
    expect(unknown.status).toBe(401)
    expect(unknown.body.error.code).toBe('unauthorized')
  })

  it('a key without the scope the operation needs, and logs the refusal', async () => {
    const { token, id } = await w.makeKey(['deals:read'])
    const refused = await w.call('createDeal', { key: token, body: newDeal })
    expect(refused.status).toBe(403)
    expect(refused.body.error.code).toBe('insufficient_scope')
    expect(refused.body.error.details).toEqual(['scope: this operation needs deals:write'])
    for (const id2 of ['addParty', 'sendLink', 'recordPayment', 'createWebhookEndpoint'] as const) {
      expect((await w.call(id2, { key: token, params: { dealId: 'x', partyId: 'x' }, body: {} })).body.error.code).toBe('insufficient_scope')
    }
    expect((await w.h.host.store.deals.list(ORG, { agentUserId: API_CLIENT_USER_ID })).length).toBe(0)
    const log = await w.store.requests.list(ORG, { keyId: id })
    expect(log.map((row) => row.status)).toEqual([403, 403, 403, 403, 403])
    expect(log.map((row) => row.route)).toContain('/v1/deals')
  })

  it('a revoked key, at once', async () => {
    const { token, id } = await w.makeKey(ALL)
    expect((await w.call('listDeals', { key: token })).status).toBe(200)
    await revokeApiKey(w.h.as('owner'), { keyId: id }, w.deps)
    const refused = await w.call('listDeals', { key: token })
    expect(refused.status).toBe(401)
    expect(refused.body.error.code).toBe('key_revoked')
    const write = await w.call('createDeal', { key: token, body: newDeal })
    expect(write.body.error.code).toBe('key_revoked')
    expect((await w.store.requests.list(ORG, { keyId: id })).map((row) => row.status)).toEqual([401, 401, 200])
  })

  it('past the rate limit, with Retry-After', async () => {
    const limited = await world({ limit: 2 })
    const { token } = await limited.makeKey(['deals:read'])
    expect((await limited.call('listDeals', { key: token })).headers.get('ratelimit-remaining')).toBe('1')
    expect((await limited.call('listDeals', { key: token })).status).toBe(200)
    const third = await limited.call('listDeals', { key: token })
    expect(third.status).toBe(429)
    expect(third.body.error.code).toBe('rate_limited')
    expect(Number(third.headers.get('retry-after'))).toBeGreaterThan(0)
  })

  it('a body that is not a JSON object, and fields it does not know', async () => {
    const { token } = await w.makeKey(ALL)
    expect((await w.call('createDeal', { key: token, body: [1] })).body.error.code).toBe('invalid_request')
    const unknownField = await w.call('createDeal', { key: token, body: { ...newDeal, riskRating: 'low' } })
    expect(unknownField.status).toBe(400)
    expect(unknownField.body.error.details.join(' ')).toMatch(/riskRating/)
    const missing = await w.call('createDeal', { key: token, body: { type: 'purchase' } })
    expect(missing.body.error.details.length).toBeGreaterThan(0)
  })

  it('writes while the organisation is read only, and everything while it is suspended', async () => {
    const { token } = await w.makeKey(ALL)
    await w.h.system.setEmergencyState({ orgId: ORG, state: 'read_only', actorUserId: 'user-demo-platform-admin', at: w.h.now, reasonHash: 'x'.repeat(64) })
    expect((await w.call('listDeals', { key: token })).status).toBe(200)
    expect((await w.call('createDeal', { key: token, body: newDeal })).body.error.code).toBe('blocked')
    await w.h.system.setEmergencyState({ orgId: ORG, state: 'suspended', actorUserId: 'user-demo-platform-admin', at: w.h.now, reasonHash: 'x'.repeat(64) })
    expect((await w.call('listDeals', { key: token })).body.error.code).toBe('not_permitted')
  })
})

describe('the API as an agent-level client', () => {
  let w: World
  let token: string
  beforeEach(async () => {
    w = await world()
    token = (await w.makeKey(ALL)).token
  })

  it('starts a deal, adds a party, sends a link and records a payment, in the agent words', async () => {
    const deal = await w.call('createDeal', { key: token, body: newDeal, idempotencyKey: 'deal-1' })
    expect(deal.status).toBe(201)
    expect(deal.body).toMatchObject({ object: 'deal', status: 'with_compliance', next: 'add_buyer', parties: [] })
    const party = await w.call('addParty', { key: token, params: { dealId: deal.body.id }, body: { side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Api' } })
    expect(party.status).toBe(201)
    expect(party.body).toMatchObject({ object: 'party', status: 'needs_link', waitingOn: 'you', link: null })
    const link = await w.call('sendLink', { key: token, params: { partyId: party.body.id }, body: { email: 'demo.buyer@example.invalid' } })
    expect(link.status).toBe(201)
    expect(link.body.url).toMatch(/^https:\/\/demo\.identlayer\.test\/l\//)
    const payment = await w.call('recordPayment', { key: token, params: { dealId: deal.body.id }, body: { method: 'bank_transfer', amountAed: 100_000 } })
    expect(payment.status).toBe(201)
    expect(Object.keys(payment.body).sort()).toEqual(['amountAed', 'dealId', 'id', 'method', 'object', 'paidOn', 'recordedAt'])
    const read = await w.call('getParty', { key: token, params: { partyId: party.body.id } })
    expect(read.body.status).toBe('with_party')
    const events = await w.h.host.store.events.list(callerOf('user-demo-officer'), ORG)
    expect(events.filter((event) => event.actor === API_CLIENT_USER_ID).map((event) => event.kind)).toEqual(expect.arrayContaining(['deal.created', 'party.added', 'link.issued', 'payment.recorded']))
    /*
     * Team polish pass: CreateDeal takes the expected payment methods, written
     * once. Parity pass: the Deal answer returns them, in core's order
     * (PAYMENT_METHODS). In this test rather than its own, so the Postgres run
     * opens no extra database.
     */
    const expecting = await w.call('createDeal', { key: token, body: { ...newDeal, expectedPaymentMethods: ['mortgage', 'bank_transfer'] } })
    expect(expecting.status).toBe(201)
    expect((await w.h.host.store.deals.get(ORG, expecting.body.id))?.expectedPaymentMethods).toEqual(['bank_transfer', 'mortgage'])
    expect(expecting.body.expectedPaymentMethods).toEqual(['bank_transfer', 'mortgage'])
    expect((await w.call('getDeal', { key: token, params: { dealId: expecting.body.id } })).body.expectedPaymentMethods).toEqual(['bank_transfer', 'mortgage'])
    const listed = await w.call('listDeals', { key: token })
    expect(listed.body.data.find((item: { id: string }) => item.id === expecting.body.id)?.expectedPaymentMethods).toEqual(['bank_transfer', 'mortgage'])
    const twice = await w.call('createDeal', { key: token, body: { ...newDeal, expectedPaymentMethods: ['cash', 'cash'] } })
    expect(twice.status).toBe(400)
    const unknown = await w.call('createDeal', { key: token, body: { ...newDeal, expectedPaymentMethods: ['gold'] } })
    expect(unknown.status).toBe(400)
    const none = await w.call('createDeal', { key: token, body: newDeal })
    expect((await w.h.host.store.deals.get(ORG, none.body.id))?.expectedPaymentMethods).toEqual([])
    expect(none.body.expectedPaymentMethods).toEqual([])
    /* Parity pass: a payment dated after today in Dubai is refused by the server, as the form refuses it. */
    const tomorrow = addDays(dubaiDate(w.h.now), 1)
    const future = await w.call('recordPayment', { key: token, params: { dealId: none.body.id }, body: { method: 'bank_transfer', amountAed: 1000, paidOn: tomorrow } })
    expect(future.status).toBe(400)
  })

  it('runs two requests sent at once with the same idempotency key only once', async () => {
    /* Both requests read "no answer yet" before either writes that it is running: the race of two servers. */
    const read = w.store.idempotency.get.bind(w.store.idempotency)
    let waiting: Array<() => void> = []
    w.store.idempotency.get = async (orgId, key) => {
      const row = await read(orgId, key)
      await new Promise<void>((resolve) => {
        waiting.push(resolve)
        if (waiting.length === 2) {
          for (const go of waiting) go()
          waiting = []
        }
      })
      return row
    }
    const [a, b] = await Promise.all([
      w.call('createDeal', { key: token, body: newDeal, idempotencyKey: 'sent-twice' }),
      w.call('createDeal', { key: token, body: newDeal, idempotencyKey: 'sent-twice' }),
    ])
    w.store.idempotency.get = read
    expect([a.status, b.status].sort()).toEqual([201, 409])
    expect([a, b].find((answer) => answer.status === 409)?.body.error.code).toBe('idempotency_in_progress')
    expect(await w.h.host.store.deals.list(ORG, { agentUserId: API_CLIENT_USER_ID })).toHaveLength(1)
  })

  it('does not create a second deal on an idempotent retry, and refuses the key for another request', async () => {
    const first = await w.call('createDeal', { key: token, body: newDeal, idempotencyKey: 'retry-me' })
    const second = await w.call('createDeal', { key: token, body: newDeal, idempotencyKey: 'retry-me' })
    expect(second.status).toBe(201)
    expect(second.body).toEqual(first.body)
    expect(second.headers.get('idempotent-replayed')).toBe('true')
    expect(await w.h.host.store.deals.list(ORG, { agentUserId: API_CLIENT_USER_ID })).toHaveLength(1)
    const other = await w.call('createDeal', { key: token, body: { ...newDeal, unit: '9' }, idempotencyKey: 'retry-me' })
    expect(other.status).toBe(422)
    expect(other.body.error.code).toBe('idempotency_key_reused')
    expect(await w.h.host.store.deals.list(ORG, { agentUserId: API_CLIENT_USER_ID })).toHaveLength(1)
    const log = await w.store.requests.list(ORG)
    expect(log.some((row) => row.replayed)).toBe(true)
  })

  it('does not repeat a link address on a retry, and does not make a second link', async () => {
    const deal = await w.call('createDeal', { key: token, body: newDeal })
    const party = await w.call('addParty', { key: token, params: { dealId: deal.body.id }, body: { side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Retry' } })
    const first = await w.call('sendLink', { key: token, params: { partyId: party.body.id }, body: {}, idempotencyKey: 'link-1' })
    const again = await w.call('sendLink', { key: token, params: { partyId: party.body.id }, body: {}, idempotencyKey: 'link-1' })
    expect(first.status).toBe(201)
    expect(again.status).toBe(409)
    expect(JSON.stringify(again.body)).not.toContain(first.body.url)
    expect(await w.h.host.store.links.list(ORG, { partyId: party.body.id })).toHaveLength(1)
  })

  it('cannot read deals or parties an agent started, and says not found', async () => {
    const theirs = w.h.seed.deals.creekVista
    const party = w.h.seed.parties.creekVistaBuyer
    expect((await w.call('getDeal', { key: token, params: { dealId: theirs } })).body.error.code).toBe('not_found')
    expect((await w.call('getParty', { key: token, params: { partyId: party } })).body.error.code).toBe('not_found')
    expect((await w.call('recordPayment', { key: token, params: { dealId: theirs }, body: { method: 'cash', amountAed: 1 } })).body.error.code).toBe('not_found')
    expect((await w.call('listDeals', { key: token })).body).toEqual({ data: [], hasMore: false, nextCursor: null })
  })

  it('pages through deals with a cursor', async () => {
    const ids: string[] = []
    for (let index = 0; index < 5; index += 1) {
      w.h.now = new Date(w.h.now.getTime() + 1000)
      ids.push((await w.call('createDeal', { key: token, body: { ...newDeal, unit: String(index) } })).body.id)
    }
    const first = await w.call('listDeals', { key: token, query: '?limit=2' })
    expect(first.body.data).toHaveLength(2)
    expect(first.body.hasMore).toBe(true)
    const seen = [...first.body.data.map((deal: { id: string }) => deal.id)]
    let cursor = first.body.nextCursor as string | null
    while (cursor !== null) {
      const page = await w.call('listDeals', { key: token, query: `?limit=2&cursor=${cursor}` })
      seen.push(...page.body.data.map((deal: { id: string }) => deal.id))
      cursor = page.body.nextCursor
    }
    expect(new Set(seen).size).toBe(5)
    expect((await w.call('listDeals', { key: token, query: '?cursor=bad!' })).body.error.code).toBe('invalid_request')
    expect((await w.call('listDeals', { key: token, query: '?limit=500' })).body.error.code).toBe('invalid_request')
  })
})

describe('no tipping off through the API or webhooks', () => {
  it('a party with a REAR draft reads exactly like an identical party without one', async () => {
    const w = await world()
    const { token } = await w.makeKey(ALL)
    const endpoint = await createWebhookEndpoint(w.h.as('owner'), { url: 'http://127.0.0.1:4999/hooks', events: ['deal.created', 'party.link_completed', 'party.status_changed', 'payment.recorded'] }, w.deps)

    const make = async (unit: string, method: 'cash' | 'bank_transfer') => {
      const deal = await w.call('createDeal', { key: token, body: { ...newDeal, unit } })
      const party = await w.call('addParty', { key: token, params: { dealId: deal.body.id }, body: { side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Twin' } })
      await w.call('sendLink', { key: token, params: { partyId: party.body.id }, body: {} })
      const payment = await w.call('recordPayment', { key: token, params: { dealId: deal.body.id }, body: { method, amountAed: 60_000, paidOn: '2026-12-09', payerPartyId: party.body.id } })
      return { dealId: deal.body.id as string, partyId: party.body.id as string, paymentId: payment.body.id as string, answers: [deal.body, party.body, payment.body] }
    }
    const withDraft = await make('TWIN-ONE', 'cash')
    const without = await make('TWIN-TWO', 'bank_transfer')

    /* The precondition: compliance has a REAR draft for the cash deal and none for the other. */
    const reports = await w.h.host.store.reports.list(callerOf('user-demo-officer'), ORG)
    expect(reports.some((report) => report.dealId === withDraft.dealId && report.type === 'REAR')).toBe(true)
    expect(reports.some((report) => report.dealId === without.dealId)).toBe(false)

    const read = async (twin: typeof withDraft) => ({
      deal: (await w.call('getDeal', { key: token, params: { dealId: twin.dealId } })).body,
      party: (await w.call('getParty', { key: token, params: { partyId: twin.partyId } })).body,
    })
    const a = await read(withDraft)
    const b = await read(without)
    expect(a.party).toEqual({ ...b.party, id: a.party.id, link: { ...b.party.link, sentAt: a.party.link.sentAt, expiresAt: a.party.link.expiresAt } })
    expect(shape(a, [withDraft.dealId, withDraft.partyId, 'TWIN-ONE'])).toEqual(shape(b, [without.dealId, without.partyId, 'TWIN-TWO']))
    const list = (await w.call('listDeals', { key: token })).body.data as Array<{ id: string }>
    const listed = (id: string) => list.find((deal) => deal.id === id)
    expect(shape(listed(withDraft.dealId), [withDraft.dealId, withDraft.partyId, 'TWIN-ONE'])).toEqual(shape(listed(without.dealId), [without.dealId, without.partyId, 'TWIN-TWO']))

    /* Every webhook about the two parties says the same, apart from ids, times and the payment method the brokerage itself entered. */
    const payloads = w.sent.map((request) => JSON.parse(request.body) as { type: string; data: Record<string, any> })
    const about = (twin: typeof withDraft) =>
      payloads
        .filter((event) => JSON.stringify(event).includes(twin.dealId))
        .map((event) => shape({ type: event.type, data: event.data }, [twin.dealId, twin.partyId, twin.paymentId, twin === withDraft ? 'TWIN-ONE' : 'TWIN-TWO']))
        .map((event) => JSON.parse(JSON.stringify(event).replace(/"method":"(cash|bank_transfer)"/, '"method":"M"')))
    expect(about(withDraft).length).toBeGreaterThanOrEqual(3)
    expect(about(withDraft)).toEqual(about(without))

    const everything = JSON.stringify([a, b, list, withDraft.answers, without.answers, payloads])
    const found = OFFICER_WORDS.exec(everything)
    expect(found === null ? null : everything.slice(found.index - 40, found.index + 20)).toBeNull()
    for (const report of reports) expect(everything).not.toContain(report.id)
    expect(endpoint.secret).toMatch(/^whsec_/)
  })

  it('an officer decision reaches the API only as cleared or declined, never its reason', async () => {
    const w = await world()
    const { token } = await w.makeKey(ALL)
    const ctx = buildApiCtx(w.h.base(), ORG)
    const decisions = await ctx.store.decisions.list(ORG)
    for (const row of decisions) expect(row.reason).toBe('')
    expect(await ctx.store.reports.list(callerOf('user-demo-officer'), ORG)).toEqual([])
    expect(await ctx.store.events.list(callerOf('user-demo-officer'), ORG)).toEqual([])
    for (const screening of await ctx.store.screenings.list(ORG)) expect(screening.matches).toEqual([])
    expect(await ctx.store.riskAssessments.list(ORG)).toEqual([])
    await expect(ctx.store.decisions.append(callerOf('user-demo-officer'), ORG, {} as never)).rejects.toThrow()
    expect((await w.call('listDeals', { key: token })).status).toBe(200)
  })
})

describe('webhooks', () => {
  it('are signed with the endpoint secret, and the signature verifies', async () => {
    const w = await world()
    const { token } = await w.makeKey(ALL)
    const created = await w.call('createWebhookEndpoint', { key: token, body: { url: 'http://localhost:4999/hooks', events: ['deal.created'] } })
    expect(created.status).toBe(201)
    expect(created.body.secret).toMatch(/^whsec_/)
    const listed = await w.call('listWebhookEndpoints', { key: token })
    expect(JSON.stringify(listed.body)).not.toContain(created.body.secret)
    await w.call('createDeal', { key: token, body: newDeal })
    expect(w.sent).toHaveLength(1)
    const [sent] = w.sent
    if (sent === undefined) throw new Error('nothing sent')
    const now = Math.floor(w.h.now.getTime() / 1000)
    expect(verifyWebhookSignature({ secret: created.body.secret, header: sent.headers['identlayer-signature'], body: sent.body, now })).toEqual({ ok: true, timestamp: now })
    expect(verifyWebhookSignature({ secret: 'whsec_other', header: sent.headers['identlayer-signature'], body: sent.body, now }).ok).toBe(false)
    expect(JSON.parse(sent.body)).toMatchObject({ object: 'event', type: 'deal.created', apiVersion: 'v1', data: { deal: { object: 'deal' } } })
    expect(sent.headers['identlayer-event-type']).toBe('deal.created')
  })

  it('queue one delivery of an event when two dispatches run at once', async () => {
    const w = await world()
    const { token } = await w.makeKey(ALL)
    /* A deal the last snapshot does not have yet. */
    const snapshots = w.store.snapshots
    const { get, put, advance } = snapshots
    snapshots.put = async () => undefined
    snapshots.advance = async () => false
    await w.call('createDeal', { key: token, body: newDeal })
    snapshots.put = put
    snapshots.advance = advance
    await createWebhookEndpoint(w.h.as('owner'), { url: 'http://localhost:4999/once', events: ['deal.created'] }, w.deps)
    /* Two dispatches (two API calls on two servers) both read the old snapshot before either writes the new one. */
    let waiting: Array<() => void> = []
    snapshots.get = async (orgId) => {
      const seen = await get.call(snapshots, orgId)
      await new Promise<void>((resolve) => {
        waiting.push(resolve)
        if (waiting.length === 2) {
          for (const go of waiting) go()
          waiting = []
        }
      })
      return seen
    }
    const { dispatchWebhookEvents } = await import('../usecases')
    await Promise.all([dispatchWebhookEvents(buildApiCtx(w.h.base(), ORG), w.deps), dispatchWebhookEvents(buildApiCtx(w.h.base(), ORG), w.deps)])
    snapshots.get = get
    const deliveries = (await w.store.deliveries.list(ORG)).filter((row) => row.eventType === 'deal.created')
    expect(deliveries).toHaveLength(1)
    expect(new Set(w.sent.map((request) => request.headers['identlayer-event-id'])).size).toBe(1)
  }, 30_000)

  it('send one due delivery once when two dispatches try it at once (lease)', async () => {
    const w = await world()
    const created = await createWebhookEndpoint(w.h.as('owner'), { url: 'http://localhost:4999/lease', events: ['deal.created'] }, w.deps)
    const at = w.h.now.toISOString()
    const queued = await w.store.deliveries.insert({ orgId: ORG, endpointId: created.endpoint.id, eventId: 'evt_demo_lease', eventType: 'deal.created', body: '{"demo":true}', createdAt: at, state: 'pending', attempts: [], nextAttemptAt: at })
    /* Both dispatches read the list, with the delivery due, before either takes it. */
    const deliveries = w.store.deliveries
    const { list } = deliveries
    let waiting: Array<() => void> = []
    deliveries.list = async (orgId, where) => {
      const rows = await list.call(deliveries, orgId, where)
      await new Promise<void>((resolve) => {
        waiting.push(resolve)
        if (waiting.length === 2) {
          for (const go of waiting) go()
          waiting = []
        }
      })
      return rows
    }
    const { deliverDueWebhooks, redeliverWebhook } = await import('../usecases')
    const tried = await Promise.all([deliverDueWebhooks(ORG, w.deps, w.h.now), deliverDueWebhooks(ORG, w.deps, w.h.now)])
    deliveries.list = list
    expect(tried.sort()).toEqual([0, 1])
    expect(w.sent.filter((request) => request.headers['identlayer-delivery-id'] === queued.id)).toHaveLength(1)
    const after = await w.store.deliveries.get(ORG, queued.id)
    expect(after?.attempts).toHaveLength(1)
    expect(after?.state).toBe('delivered')
    /* A lease held by a dispatch still sending: a manual redelivery waits, the job skips it; once it ends, both may go. */
    const held = await w.store.deliveries.lease(ORG, queued.id, { now: w.h.now, until: new Date(w.h.now.getTime() + 60_000), due: false })
    expect(held?.id).toBe(queued.id)
    await expect(redeliverWebhook(w.h.as('owner'), { deliveryId: queued.id }, w.deps)).rejects.toMatchObject({ code: 'conflict' })
    expect(await w.store.deliveries.lease(ORG, queued.id, { now: w.h.now, until: new Date(w.h.now.getTime() + 60_000), due: false })).toBeNull()
    const later = new Date(w.h.now.getTime() + 61_000)
    expect((await w.store.deliveries.lease(ORG, queued.id, { now: later, until: new Date(later.getTime() + 60_000), due: false }))?.attempts).toHaveLength(1)
  }, 30_000)

  it('keep the lease for its full length when a dispatch takes a delivery long after the dispatch began (review)', async () => {
    const w = await world()
    const created = await createWebhookEndpoint(w.h.as('owner'), { url: 'http://localhost:4999/slow', events: ['deal.created'] }, w.deps)
    const start = w.h.now
    const at = start.toISOString()
    for (const eventId of ['evt_demo_slow_1', 'evt_demo_slow_2']) {
      await w.store.deliveries.insert({ orgId: ORG, endpointId: created.endpoint.id, eventId, eventType: 'deal.created', body: '{"demo":true}', createdAt: at, state: 'pending', attempts: [], nextAttemptAt: at })
    }
    /* The real clock: the first send takes 40 seconds (a slow receiver), so the dispatch reaches the second delivery after its own start time plus the lease. */
    let clock = start
    const sentIds: string[] = []
    const { deliverDueWebhooks } = await import('../usecases')
    const later: Promise<number>[] = []
    const deps: ApiDeps = {
      ...w.deps,
      clock: () => clock,
      send: async (request) => {
        sentIds.push(request.headers['identlayer-event-id'] ?? '')
        if (sentIds.length === 1) clock = new Date(start.getTime() + 40_000)
        /* While the first dispatch sends the second delivery, the scheduler starts another dispatch. */
        if (sentIds.length === 2) {
          const other = deliverDueWebhooks(ORG, deps, new Date(start.getTime() + 41_000))
          later.push(other)
          await other
        }
        return { status: 204, durationMs: 1 }
      },
    }
    await deliverDueWebhooks(ORG, deps, start)
    await Promise.all(later)
    expect(sentIds.sort()).toEqual(['evt_demo_slow_1', 'evt_demo_slow_2'])
  }, 30_000)

  it('renew the lease while a send outlives it, so a second dispatch at the same time does not send it again (console pass)', async () => {
    const w = await world()
    const created = await createWebhookEndpoint(w.h.as('owner'), { url: 'http://localhost:4999/stall', events: ['deal.created'] }, w.deps)
    const start = w.h.now
    const at = start.toISOString()
    const queued = await w.store.deliveries.insert({ orgId: ORG, endpointId: created.endpoint.id, eventId: 'evt_demo_stall', eventType: 'deal.created', body: '{"demo":true}', createdAt: at, state: 'pending', attempts: [], nextAttemptAt: at })
    let clock = start
    const received: Array<string | undefined> = []
    let finish: () => void = () => undefined
    let arrived: () => void = () => undefined
    const inFlight = new Promise<void>((resolve) => (arrived = resolve))
    const { deliverDueWebhooks } = await import('../usecases')
    const deps: ApiDeps = {
      ...w.deps,
      clock: () => clock,
      leaseRenewMs: 5,
      send: async (request) => {
        received.push(request.headers['identlayer-delivery-id'])
        if (received.length === 1) {
          arrived()
          /* The receiver holds the first request open far past the 30 second lease. */
          await new Promise<void>((resolve) => (finish = resolve))
        }
        return { status: 204, durationMs: 1 }
      },
    }
    const first = deliverDueWebhooks(ORG, deps, start)
    await inFlight
    /* 25 seconds in, the dispatch renews; then 41 and 70 seconds in, the scheduler starts two more dispatches at once. */
    const tick = async (seconds: number) => {
      clock = new Date(start.getTime() + seconds * 1000)
      await new Promise((resolve) => setTimeout(resolve, 40))
    }
    await tick(25)
    await tick(41)
    expect(await Promise.all([deliverDueWebhooks(ORG, deps, clock), deliverDueWebhooks(ORG, deps, clock)])).toEqual([0, 0])
    await tick(70)
    expect(await Promise.all([deliverDueWebhooks(ORG, deps, clock), deliverDueWebhooks(ORG, deps, clock)])).toEqual([0, 0])
    finish()
    expect(await first).toBe(1)
    expect(received).toEqual([queued.id])
    const after = await w.store.deliveries.get(ORG, queued.id)
    expect(after?.attempts).toHaveLength(1)
    expect(after?.state).toBe('delivered')
    /* The record ended the lease: a manual redelivery may go now. */
    expect(await w.store.deliveries.lease(ORG, queued.id, { now: clock, until: new Date(clock.getTime() + 1000), due: false })).not.toBeNull()
  }, 30_000)

  it('stop a send and record nothing when the lease was lost while it was in flight (console pass)', async () => {
    const w = await world()
    const created = await createWebhookEndpoint(w.h.as('owner'), { url: 'http://localhost:4999/lost', events: ['deal.created'] }, w.deps)
    const start = w.h.now
    const at = start.toISOString()
    const queued = await w.store.deliveries.insert({ orgId: ORG, endpointId: created.endpoint.id, eventId: 'evt_demo_lost', eventType: 'deal.created', body: '{"demo":true}', createdAt: at, state: 'pending', attempts: [], nextAttemptAt: at })
    let aborted = false
    let arrived: () => void = () => undefined
    const inFlight = new Promise<void>((resolve) => (arrived = resolve))
    const { deliverDueWebhooks } = await import('../usecases')
    const deps: ApiDeps = {
      ...w.deps,
      leaseRenewMs: 5,
      send: async (request) =>
        new Promise((resolve) => {
          arrived()
          request.signal?.addEventListener('abort', () => {
            aborted = true
            resolve({ error: 'timeout', durationMs: 1 })
          })
        }),
    }
    const first = deliverDueWebhooks(ORG, deps, start)
    await inFlight
    /* This process stalled past its lease and another dispatch took the delivery (simulated by taking it directly). */
    const later = new Date(start.getTime() + 31_000)
    expect(await w.store.deliveries.lease(ORG, queued.id, { now: later, until: new Date(later.getTime() + 30_000), due: true })).not.toBeNull()
    expect(await first).toBe(0)
    expect(aborted).toBe(true)
    /* Nothing was recorded by the dispatch that lost the lease, and the other's lease stands. */
    const after = await w.store.deliveries.get(ORG, queued.id)
    expect(after?.attempts).toHaveLength(0)
    expect(await w.store.deliveries.lease(ORG, queued.id, { now: later, until: new Date(later.getTime() + 1000), due: false })).toBeNull()
  }, 30_000)

  it('never records a send whose lease is lost between its check and its write: one atomic record, one stable delivery id (dates and webhooks pass)', async () => {
    const w = await world()
    const created = await createWebhookEndpoint(w.h.as('owner'), { url: 'http://localhost:4999/race', events: ['deal.created'] }, w.deps)
    const start = w.h.now
    const at = start.toISOString()
    const queued = await w.store.deliveries.insert({ orgId: ORG, endpointId: created.endpoint.id, eventId: 'evt_demo_race', eventType: 'deal.created', body: '{"demo":true}', createdAt: at, state: 'pending', attempts: [], nextAttemptAt: at })
    const { deliverDueWebhooks } = await import('../usecases')
    let clock = start
    const received: Array<string | undefined> = []
    const send: ApiDeps['send'] = async (request) => {
      received.push(request.headers['identlayer-delivery-id'])
      return { status: 204, durationMs: 1 }
    }
    const others: ApiDeps = { ...w.deps, clock: () => clock, send }
    /*
     * The first dispatch sends and then pauses (no renewals) just as it comes
     * to record: at that moment, past its lease, two other dispatches start
     * at once, one takes the delivery, sends it and records it. The pause is
     * placed at whatever the dispatch calls after the send: the record itself
     * now, before this pass the lease check that came before a second write.
     */
    const deliveries = w.store.deliveries
    const { renewLease, recordAttempt } = deliveries
    let othersRan: number[] | null = null
    const interleave = async (): Promise<void> => {
      if (othersRan !== null) return
      clock = new Date(start.getTime() + 31_000)
      othersRan = (await Promise.all([deliverDueWebhooks(ORG, others, clock), deliverDueWebhooks(ORG, others, clock)])).sort()
    }
    let firstRecord: WebhookDeliveryRow | null | undefined
    deliveries.renewLease = async (orgId, id, options) => {
      const kept = await renewLease.call(deliveries, orgId, id, options)
      if (options.held.getTime() === options.until.getTime()) await interleave()
      return kept
    }
    deliveries.recordAttempt = async (orgId, id, options) => {
      if (othersRan === null) {
        await interleave()
        firstRecord = await recordAttempt.call(deliveries, orgId, id, options)
        return firstRecord
      }
      return recordAttempt.call(deliveries, orgId, id, options)
    }
    const first = await deliverDueWebhooks(ORG, { ...w.deps, clock: () => clock, leaseRenewMs: 1_000_000, send }, start)
    deliveries.renewLease = renewLease
    deliveries.recordAttempt = recordAttempt
    expect(othersRan).toEqual([0, 1])
    expect(first).toBe(0)
    expect(firstRecord).toBeNull()
    /* The record is the second dispatch's alone: one attempt, at 31 seconds. */
    const after = await w.store.deliveries.get(ORG, queued.id)
    expect(after?.attempts).toHaveLength(1)
    expect(after?.attempts[0]?.at).toBe(new Date(start.getTime() + 31_000).toISOString())
    expect(after?.state).toBe('delivered')
    /* The receiver saw two requests for one delivery, both under the same delivery id, so it keeps one. */
    expect(received).toEqual([queued.id, queued.id])
  }, 30_000)

  it('refuses a record whose lease was taken again in between, in the store itself (dates and webhooks pass)', async () => {
    const w = await world()
    const created = await createWebhookEndpoint(w.h.as('owner'), { url: 'http://localhost:4999/cas', events: ['deal.created'] }, w.deps)
    const now = w.h.now
    const at = now.toISOString()
    const queued = await w.store.deliveries.insert({ orgId: ORG, endpointId: created.endpoint.id, eventId: 'evt_demo_cas', eventType: 'deal.created', body: '{"demo":true}', createdAt: at, state: 'pending', attempts: [], nextAttemptAt: at })
    const held = new Date(now.getTime() + 30_000)
    expect(await w.store.deliveries.lease(ORG, queued.id, { now, until: held, due: true })).not.toBeNull()
    const later = new Date(now.getTime() + 31_000)
    const again = new Date(later.getTime() + 30_000)
    expect(await w.store.deliveries.lease(ORG, queued.id, { now: later, until: again, due: true })).not.toBeNull()
    const attempt = { at, responseStatus: 204, error: null, durationMs: 1, manual: false }
    const patch = { attempts: [attempt], state: 'delivered' as const, nextAttemptAt: null }
    /* Both records at once: only the one holding the current lease writes, and it ends the lease. */
    const both = await Promise.all([w.store.deliveries.recordAttempt(ORG, queued.id, { held, patch }), w.store.deliveries.recordAttempt(ORG, queued.id, { held: again, patch })])
    expect(both[0]).toBeNull()
    expect(both[1]?.attempts).toHaveLength(1)
    expect(await w.store.deliveries.recordAttempt(ORG, queued.id, { held: again, patch })).toBeNull()
    expect(await w.store.deliveries.lease(ORG, queued.id, { now: later, until: again, due: false })).not.toBeNull()
  }, 30_000)

  it('send only the events an endpoint asked for, and a party finishing their steps', async () => {
    const w = await world()
    const { token } = await w.makeKey(ALL)
    await createWebhookEndpoint(w.h.as('owner'), { url: 'http://localhost:4999/a', events: ['party.link_completed'] }, w.deps)
    const deal = await w.call('createDeal', { key: token, body: newDeal })
    const party = await w.call('addParty', { key: token, params: { dealId: deal.body.id }, body: { side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Done' } })
    await w.call('sendLink', { key: token, params: { partyId: party.body.id }, body: {} })
    expect(w.sent).toHaveLength(0)
    /* The party hands in through their link; the next call finds it. */
    const [link] = await w.h.host.store.links.list(ORG, { partyId: party.body.id })
    if (link === undefined) throw new Error('no link')
    await w.h.host.store.links.update(ORG, link.id, { usedAt: w.h.now.toISOString() })
    await w.call('getDeal', { key: token, params: { dealId: deal.body.id } })
    expect(w.sent.map((request) => JSON.parse(request.body).type)).toEqual(['party.link_completed'])
    expect(JSON.parse(w.sent[0]?.body ?? '{}').data.party.status).toBe('with_compliance')
  })

  it('retry a failed delivery with backoff, give up after the last try, and can be sent again by hand', async () => {
    const w = await world()
    const { token } = await w.makeKey(ALL)
    await createWebhookEndpoint(w.h.as('owner'), { url: 'http://localhost:4999/down', events: ['deal.created'] }, w.deps)
    w.answer.status = 500
    await w.call('createDeal', { key: token, body: newDeal })
    let [delivery] = await w.store.deliveries.list(ORG)
    expect(delivery).toMatchObject({ state: 'retrying', nextAttemptAt: new Date(w.h.now.getTime() + 60_000).toISOString() })
    expect(delivery?.attempts).toHaveLength(1)

    /* Not due yet: nothing is sent. */
    await w.call('listDeals', { key: token })
    expect(w.sent).toHaveLength(1)
    for (const seconds of [60, 300, 1800, 7200, 21600]) {
      w.h.now = new Date(w.h.now.getTime() + seconds * 1000)
      await w.call('listDeals', { key: token })
    }
    ;[delivery] = await w.store.deliveries.list(ORG)
    expect(delivery?.attempts).toHaveLength(6)
    expect(delivery?.state).toBe('failed')
    expect(new Set(w.sent.map((request) => JSON.parse(request.body).id)).size).toBe(1)

    w.answer.status = 200
    const { redeliverWebhook } = await import('../usecases')
    const again = await redeliverWebhook(w.h.as('owner'), { deliveryId: delivery?.id ?? '' }, w.deps)
    expect(again.delivery.state).toBe('delivered')
    expect(again.delivery.lastAttempt?.manual).toBe(true)
    await expect(redeliverWebhook(w.h.as('agent'), { deliveryId: delivery?.id ?? '' }, w.deps)).rejects.toMatchObject({ code: 'not_permitted' })
  })

  it('refuse a private or plain http address outside local mode', async () => {
    const w = await world()
    const strict = { ...w.deps, allowLocalWebhooks: false }
    await expect(createWebhookEndpoint(w.h.as('owner'), { url: 'http://localhost:4999/x', events: ['deal.created'] }, strict)).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(createWebhookEndpoint(w.h.as('owner'), { url: 'https://10.1.2.3/x', events: ['deal.created'] }, strict)).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(createWebhookEndpoint(w.h.as('owner'), { url: 'https://crm.example.com/x', events: [] }, strict)).rejects.toMatchObject({ code: 'invalid_input' })
    const ok = await createWebhookEndpoint(w.h.as('owner'), { url: 'https://crm.example.com/x', events: ['payment.recorded'] }, strict)
    expect(ok.endpoint.events).toEqual(['payment.recorded'])
    await expect(createWebhookEndpoint(w.h.as('agent'), { url: 'https://crm.example.com/x', events: ['payment.recorded'] }, strict)).rejects.toMatchObject({ code: 'not_permitted' })
  })
})

describe('the OpenAPI document', () => {
  it('is OpenAPI 3.1 and lists every served operation with its scope', () => {
    const doc = openApiDocument('https://demo.identlayer.test') as any
    expect(doc.openapi).toBe('3.1.0')
    expect(doc.servers[0].url).toBe('https://demo.identlayer.test/api/v1')
    expect(Object.keys(API_ROUTES).sort()).toEqual(OPERATIONS.map((operation) => operation.id).sort())
    for (const operation of OPERATIONS) {
      const route = API_ROUTES[operation.id].operation
      expect(route.route).toBe(`/v1${operation.path}`)
      expect(route.method.toLowerCase()).toBe(operation.method)
      expect(route.scope).toBe(operation.scope)
      expect(doc.paths[operation.path][operation.method]['x-identlayer-scope']).toBe(operation.scope)
    }
    expect(Object.keys(doc.webhooks)).toEqual(['deal.created', 'party.link_completed', 'party.status_changed', 'payment.recorded'])
    expect(JSON.stringify(doc)).not.toMatch(/\b(REAR|STR|SAR|goAML)\b|suspici|screening result|risk rating/i)
  })

  it('describes exactly the fields the API returns', async () => {
    const w = await world()
    const { token } = await w.makeKey(ALL)
    const doc = openApiDocument('x') as any
    const deal = await w.call('createDeal', { key: token, body: newDeal })
    const party = await w.call('addParty', { key: token, params: { dealId: deal.body.id }, body: { side: 'seller', kind: 'company', displayName: 'Demo Holdings Api' } })
    expect(Object.keys(deal.body).sort()).toEqual(Object.keys(doc.components.schemas.Deal.properties).sort())
    expect(Object.keys(party.body).sort()).toEqual(Object.keys(doc.components.schemas.Party.properties).sort())
    const bodyKeys = (name: string) => Object.keys(doc.components.schemas[name].properties).sort()
    expect(bodyKeys('CreateDeal')).toEqual(['community', 'emirate', 'expectedPaymentMethods', 'priceAed', 'reference', 'tenure', 'type', 'unit'])
    /* Parity pass: both enums are core's list, in core's order, so the document cannot drift from what the API takes and returns. */
    expect(doc.components.schemas.CreateDeal.properties.expectedPaymentMethods.items.enum).toEqual([...PAYMENT_METHODS])
    expect(doc.components.schemas.Deal.properties.expectedPaymentMethods.items.enum).toEqual([...PAYMENT_METHODS])
    expect(doc.components.schemas.Deal.required).toContain('expectedPaymentMethods')
    expect(doc.components.schemas.Deal.properties.expectedPaymentMethods.maxItems).toBe(PAYMENT_METHODS.length)
    /* The field notes name the methods in words: each of core's, in its order. */
    for (const note of [doc.components.schemas.CreateDeal.properties.expectedPaymentMethods.description, doc.components.schemas.Deal.properties.expectedPaymentMethods.description]) {
      const named = PAYMENT_METHODS.map((method) => note.indexOf(method))
      expect(named.every((at) => at >= 0)).toBe(true)
      expect([...named].sort((a, b) => a - b)).toEqual(named)
    }
    expect(bodyKeys('RecordPayment')).toEqual(['amountAed', 'anonymityEnhanced', 'method', 'paidOn', 'payerPartyId', 'thirdPartyPayer', 'virtualAssetConversion'])
  })
})

/*
 * Independent review of M14. Each test below was written to fail against the
 * code as first delivered, or to pin a ground rule the delivered tests did
 * not reach.
 */
describe('review: secrets shown once stay shown once', () => {
  it('does not repeat a webhook signing secret on an idempotent retry, and does not make a second endpoint', async () => {
    const w = await world()
    const { token } = await w.makeKey(ALL)
    const body = { url: 'https://crm.example.com/hooks', events: ['deal.created'] }
    const first = await w.call('createWebhookEndpoint', { key: token, body, idempotencyKey: 'endpoint-1' })
    expect(first.status).toBe(201)
    expect(first.body.secret).toMatch(/^whsec_/)
    const again = await w.call('createWebhookEndpoint', { key: token, body, idempotencyKey: 'endpoint-1' })
    expect(again.status).toBe(409)
    expect(JSON.stringify(again.body)).not.toContain(first.body.secret)
    expect(JSON.stringify(again.body)).not.toMatch(/whsec_/)
    expect(await w.store.endpoints.list(ORG)).toHaveLength(1)
    /* Another key of the same brokerage cannot fetch the secret by replaying the first request either. */
    const other = await w.makeKey(['webhooks:manage'])
    const replay = await w.call('createWebhookEndpoint', { key: other.token, body, idempotencyKey: 'endpoint-1' })
    expect(JSON.stringify(replay.body)).not.toMatch(/whsec_/)
    /* The list never holds a secret. */
    expect(JSON.stringify((await w.call('listWebhookEndpoints', { key: token })).body)).not.toMatch(/whsec_/)
  })
})

describe('review: no tipping off after the party has sent their checks', () => {
  it('a party with a possible match, a high rating and a flagged suspicion reads like a clear twin, in answers and webhooks', async () => {
    const { createSlidingWindowRateLimiter: limiterOf } = await import('@identlayer/core')
    const uc = await import('../usecases')
    const w = await world()
    const { token } = await w.makeKey(ALL)
    await createWebhookEndpoint(w.h.as('owner'), { url: 'http://127.0.0.1:4999/hooks', events: ['deal.created', 'party.link_completed', 'party.status_changed', 'payment.recorded'] }, w.deps)
    const linkLimiter = limiterOf({ limit: 500, windowMs: 60_000, now: () => w.h.now.getTime() })
    const open = async (linkToken: string) => {
      const opened = await uc.openPartyLink({ system: w.h.system, now: w.h.now, rateLimiter: linkLimiter }, { token: linkToken, clientKey: 'test' })
      if (!opened.ok) throw new Error(opened.reason)
      return w.h.viaLink(opened.actor)
    }

    const make = async (unit: string) => {
      const deal = await w.call('createDeal', { key: token, body: { ...newDeal, unit } })
      const party = await w.call('addParty', { key: token, params: { dealId: deal.body.id }, body: { side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Twin', residenceCountry: 'AE', nationalityCountry: 'AE' } })
      const link = await w.call('sendLink', { key: token, params: { partyId: party.body.id }, body: {} })
      return { dealId: deal.body.id as string, partyId: party.body.id as string, linkToken: String(link.body.url).split('/l/')[1] ?? '' }
    }
    const flagged = await make('TWIN-A1')
    const clear = await make('TWIN-B2')
    w.h.gateways.outcomes.set(flagged.partyId, 'partial_match')

    for (const twin of [flagged, clear]) {
      await uc.giveLinkConsent(await open(twin.linkToken), { textVersion: uc.LINK_CONSENT_VERSION, agreed: true })
      await uc.runIdentityCheck(await open(twin.linkToken), { simulatedOutcome: 'pass' })
      await uc.declareSourceOfFunds(await open(twin.linkToken), { sourceType: 'savings', amountAed: 400_000, description: 'Demo savings held at a demo bank.' })
      await uc.submitLinkFlow(await open(twin.linkToken))
    }
    /* Compliance acts on one twin only. */
    const officer = w.h.as('officer')
    await uc.assessPartyRisk(officer, { partyId: flagged.partyId, dealId: flagged.dealId, pep: 'domestic' })
    await uc.flagSuspicion(officer, { reportType: 'STR', dealId: flagged.dealId, partyId: flagged.partyId, reason: 'Demo grounds for the review test.' })

    /* The precondition: the officer sees a match and a report on one twin, and nothing on the other. */
    const screenings = await officer.store.screenings.list(ORG, { partyId: flagged.partyId })
    expect(screenings.some((row) => row.result === 'possible_match')).toBe(true)
    expect((await officer.store.screenings.list(ORG, { partyId: clear.partyId })).every((row) => row.result === 'clear')).toBe(true)
    const reports = await w.h.host.store.reports.list(callerOf('user-demo-officer'), ORG)
    expect(reports.some((report) => report.dealId === flagged.dealId)).toBe(true)

    /* Any API call runs the webhook dispatch; then read both twins. */
    const read = async (twin: typeof flagged) => ({
      deal: (await w.call('getDeal', { key: token, params: { dealId: twin.dealId } })).body,
      party: (await w.call('getParty', { key: token, params: { partyId: twin.partyId } })).body,
    })
    const a = await read(flagged)
    const b = await read(clear)
    expect(a.party.status).toBe('with_compliance')
    expect(shape(a, [flagged.dealId, flagged.partyId, 'TWIN-A1'])).toEqual(shape(b, [clear.dealId, clear.partyId, 'TWIN-B2']))

    const payloads = w.sent.map((request) => JSON.parse(request.body) as { type: string; data: unknown })
    const about = (twin: typeof flagged, unit: string) =>
      payloads.filter((event) => JSON.stringify(event).includes(twin.dealId)).map((event) => shape({ type: event.type, data: event.data }, [twin.dealId, twin.partyId, unit]))
    expect(about(flagged, 'TWIN-A1').map((event) => (event as { type: string }).type)).toEqual(expect.arrayContaining(['deal.created', 'party.link_completed', 'party.status_changed']))
    expect(about(flagged, 'TWIN-A1')).toEqual(about(clear, 'TWIN-B2'))

    const everything = JSON.stringify([a, b, payloads])
    const found = OFFICER_WORDS.exec(everything)
    expect(found === null ? null : everything.slice(Math.max(0, found.index - 40), found.index + 20)).toBeNull()
    for (const report of reports) expect(everything).not.toContain(report.id)
    for (const row of screenings) expect(everything).not.toContain(row.id)
  })
})

describe('review: field problems are in plain words', () => {
  it('says what a limit must be, not what a parser expected', async () => {
    const w = await world()
    const { token } = await w.makeKey(['deals:read'])
    const answer = await w.call('listDeals', { key: token, query: '?limit=abc' })
    expect(answer.status).toBe(400)
    expect(answer.body.error.details.join(' ')).toMatch(/^limit: use a whole number from 1 to 100$/)
    expect(JSON.stringify(answer.body)).not.toMatch(/NaN|expected number|Invalid input/)
  })
})

describe('every API error body passes the word check (words pass)', () => {
  it('refused names, bad bodies, unknown records, missing scopes and revoked keys: no answer names a refused word', async () => {
    const w = await world()
    const { token } = await w.makeKey(ALL)
    const { token: readOnly } = await w.makeKey(['deals:read'])
    const bodies: Array<{ label: string; status: number; body: any }> = []
    const keep = (label: string, answer: { status: number; body: any }) => bodies.push({ label, status: answer.status, body: answer.body })

    /* A name refused for its words, plainly and in disguise; and one refused for an address. */
    const refusedNames = ['Demo Report Court', 'Demo On Hold Tower', 'Demo STR Heights', 'Demo Frozen Heights', 'Demo r e p o r t Court', 'Demo H-O-L-D Tower', 'Demo S​T​R Heights', 'Demo rеpоrt Court', 'Demo ＳＴＲ Court', 'Demo rep0rt Court', 'demo-court.ae']
    for (const name of refusedNames) {
      const community = await w.call('createDeal', { key: token, body: { ...newDeal, community: name } })
      expect(community.status, name).toBe(400)
      /* The use-case's own reason reaches the client as written: it names no refused word, so the API's last-line check does not need to replace it. */
      const reason = name.endsWith('.ae') ? 'address' : 'word'
      expect(community.body.error.details, name).toEqual([`community: ${FIELD_REFUSALS.community[reason]}`])
      keep(`community ${name}`, community)
      /* Each field its own words (gaps pass): a unit is not called a community or a name. */
      const unit = await w.call('createDeal', { key: token, body: { ...newDeal, unit: name } })
      expect(unit.status, name).toBe(400)
      expect(unit.body.error.details, name).toEqual([`unit: ${FIELD_REFUSALS.unit[reason]}`])
      keep(`unit ${name}`, unit)
    }

    /* Every operation: no key, a key without the scope, an empty or wrong body, and records that do not exist. */
    const params = { dealId: 'nope', partyId: 'nope', endpointId: 'nope' }
    for (const id of Object.keys(API_ROUTES) as OperationId[]) {
      const write = API_ROUTES[id].operation.method !== 'GET'
      const body = (value: unknown) => (write ? { body: value } : { query: '?limit=report&cursor=hold' })
      keep(`${id} no key`, await w.call(id, { key: null, params }))
      keep(`${id} read-only key`, await w.call(id, { key: readOnly, params, ...body({}) }))
      keep(`${id} empty body`, await w.call(id, { key: token, params, ...body({}) }))
      keep(`${id} wrong body`, await w.call(id, { key: token, params, ...body({ type: 'report', community: 7, side: 'hold', method: 'freeze', url: 'not an address', events: ['report.filed'] }) }))
      if (write) keep(`${id} bad idempotency key`, await w.call(id, { key: token, params, body: {}, idempotencyKey: 'has spaces in it' }))
    }
    const deal = await w.call('createDeal', { key: token, body: newDeal })
    keep('party on hold side', await w.call('addParty', { key: token, params: { dealId: deal.body.id }, body: { side: 'hold', kind: 'individual', displayName: 'Demo Party' } }))
    keep('payment unknown payer', await w.call('recordPayment', { key: token, params: { dealId: deal.body.id }, body: { method: 'cash', amountAed: 1, paidOn: '2026-12-09', payerPartyId: 'nope' } }))
    keep('idempotency reused', await (async () => {
      await w.call('createDeal', { key: token, body: { ...newDeal, unit: 'WORDS-1' }, idempotencyKey: 'demo-words-key' })
      return w.call('createDeal', { key: token, body: { ...newDeal, unit: 'WORDS-2' }, idempotencyKey: 'demo-words-key' })
    })())

    /*
     * Every field's refusal as an API body (gaps pass): the goods and title fields are not on the API today,
     * but their words are the same use-case details any client of the use-cases reads.
     */
    for (const [field, words] of Object.entries(FIELD_REFUSALS)) {
      for (const reason of ['address', 'word'] as const) {
        const body = apiErrorBody('invalid_request', 'req_demo_words', { details: [`${field}: ${words[reason]}`] })
        expect(body.error.details, field).toEqual([`${field}: ${words[reason]}`])
        bodies.push({ label: `${field} ${reason} refusal`, status: 400, body })
      }
    }

    const errors = bodies.filter((entry) => entry.status >= 400)
    expect(errors.length).toBeGreaterThan(60)
    for (const { label, body } of errors) {
      const text = JSON.stringify(body)
      expect(body.error.code, label).toEqual(expect.any(String))
      /*
       * The request id is a random token (req_ and a UUID, or this test's fixed one), not words, and is read
       * out like a link's token in an email (assertNoTippingOff): "req_bec585c3-f149-..." read as "flag" once
       * (digits standing for letters), a one in tens of thousands chance per id (integration, round 16).
       * Its form is held here instead, so nothing but hex and the prefix can ride in it.
       */
      expect(body.error.requestId, label).toMatch(/^req_(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|demo_words)$/)
      const words = text.replace(/"requestId":"[^"]*"/, '')
      expect(tippingOffWords(words), `${label}: ${text}`).toEqual([])
      expect(OFFICER_WORDS.exec(words), `${label}: ${text}`).toBeNull()
    }
  })
})
