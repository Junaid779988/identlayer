/**
 * The public API (keys, deals, webhooks) and reusable identity on the
 * Postgres store, as supabase mode would run them:
 *  - keys and webhook endpoints are made, revoked and listed by the owner on a
 *    store bound to them, and refused to everyone else;
 *  - API calls go through handleApiRequest with the same operation table as
 *    the route handlers, on the service role store (apiCtxBase in
 *    ../api/deps.ts reads getStore()), scoped and masked by buildApiCtx;
 *    webhooks are dispatched from the brokerage's own events;
 *  - a person verified at one brokerage shares that identity with another
 *    through their link, the receiving officer reads it on a store bound to
 *    them, and nothing of the first brokerage's work crosses.
 *
 * The API's own records (keys, endpoints, deliveries, idempotency answers,
 * the request log, snapshots) live in the Postgres API store
 * (packages/db/src/api-store.ts), as in supabase mode. The reusable identity flag opens only for demo
 * organisations (src/config/flags.ts), whose ids are not uuids, so this file
 * opens it for its own; the reuse gateway is the simulator under the name the
 * database takes, as for the identity check.
 *
 * On PGlite with every migration and, when IDENTLAYER_TEST_DATABASE_URL names
 * a throwaway Postgres server (docs/SUPABASE.md), on that server too.
 */
import { createSlidingWindowRateLimiter, isReusedVerification, verifyWebhookSignature, type ApiStore, type Caller, type EventRecord } from '@identlayer/core'
import { createPostgresApiStore } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TEST_CLOCK } from '../../test/harness'
import { buildApiCtx } from '../api/ctx'
import { handleApiRequest, type ApiEnvironment } from '../api/handler'
import type { OperationId } from '../api/openapi'
import { API_ROUTES } from '../api/operations'
import {
  addParty,
  apiSettings,
  checkWebhooksNow,
  createApiKey,
  createDeal,
  createWebhookEndpoint,
  declareSourceOfFunds,
  disableWebhookEndpoint,
  flagSuspicion,
  giveLinkConsent,
  issuePartyLink,
  linkFlowView,
  recordDecision,
  REUSE_CONSENT_VERSION,
  reuseOfferForLink,
  reusedIdentitiesForOfficer,
  revokeApiKey,
  runIdentityCheck,
  runScreening,
  shareReusedIdentity,
  submitLinkFlow,
  withdrawReuseConsent,
  LINK_CONSENT_VERSION,
  type ApiDeps,
  type WebhookRequest,
} from '../usecases'
import { boundCaller, boundWorld, code } from './bound-fixture'

vi.mock('../../config/flags', async (original) => {
  const actual = await original<typeof import('../../config/flags')>()
  return { ...actual, flagOn: () => true }
})

const REALTY = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c01'
const ESTATES = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c02'

const person = (n: number) => `b2c3d4e5-f6a7-4b8c-9d0e-${String(n).padStart(12, '0')}`
const C = {
  owner: boundCaller(person(1), REALTY, 'owner'),
  admin: boundCaller(person(2), REALTY, 'admin'),
  officer: boundCaller(person(3), REALTY, 'officer'),
  agent: boundCaller(person(4), REALTY, 'agent'),
  viewer: boundCaller(person(5), REALTY, 'viewer'),
  estatesOwner: boundCaller(person(6), ESTATES, 'owner'),
  estatesOfficer: boundCaller(person(7), ESTATES, 'officer'),
  estatesAgent: boundCaller(person(8), ESTATES, 'agent'),
} satisfies Record<string, Caller>

const ORGS = [
  { id: REALTY, slug: 'bound-api-realty', pack: 'ae.real_estate', officer: C.officer.userId },
  { id: ESTATES, slug: 'bound-api-estates', pack: 'ae.real_estate', officer: C.estatesOfficer.userId },
]

/** Words that must never reach the API client. */
const OFFICER_WORDS = /\b(REAR|DPMSR|STR|SAR|PNMR|CNMR|goAML)\b|suspici|report|screening result|match|risk|red flag|\bhold\b|Demo grounds/i
/* Words and records of Demo Realty's own work on the person. None of them may reach the receiving brokerage. */
const REALTY_MATERIAL = new RegExp(`${REALTY}|bound-api-realty|Demo grounds|Demo reason|STR|report|suspici|risk_assessment`, 'i')

const newDeal = { type: 'purchase', emirate: 'Dubai', community: 'Demo Bound Harbour', unit: '1204', tenure: 'freehold', priceAed: 2_100_000 }
const ALL = ['deals:read', 'deals:write', 'parties:write', 'links:write', 'webhooks:manage']

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    async function setUp() {
      db = await open()
      const world = await boundWorld(db, ORGS, Object.values(C))
      /* The API's own records on Postgres, as getSupabaseApiStore() gives them in supabase mode (open question 75). */
      const store: ApiStore = createPostgresApiStore(db.client, { now: () => TEST_CLOCK })
      const sent: WebhookRequest[] = []
      const deps: ApiDeps = {
        store,
        mode: 'live',
        allowLocalWebhooks: true,
        send: async (request) => {
          sent.push(request)
          return { status: 204, durationMs: 1 }
        },
      }
      const limiter = createSlidingWindowRateLimiter({ limit: 1000, windowMs: 60_000, now: () => TEST_CLOCK.getTime() })
      /* What apiCtxBase() gives in supabase mode: the service role store. */
      const env: ApiEnvironment = { base: async () => world.base, deps: async () => deps, limiter: () => limiter }
      const call = async (id: OperationId, options: { key: string; params?: Record<string, string>; body?: unknown; idempotencyKey?: string }) => {
        const route = API_ROUTES[id]
        let path = route.operation.route.replace('/v1', '/api/v1')
        for (const [param, value] of Object.entries(options.params ?? {})) path = path.replace(`{${param}}`, encodeURIComponent(value))
        const headers: Record<string, string> = { authorization: `Bearer ${options.key}` }
        if (options.body !== undefined) headers['content-type'] = 'application/json'
        if (options.idempotencyKey !== undefined) headers['idempotency-key'] = options.idempotencyKey
        const request = new Request(`https://demo.identlayer.test${path}`, { method: route.operation.method, headers, ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}) })
        const response = await handleApiRequest(request, route.operation, route.work(options.params ?? {}), env)
        return { status: response.status, body: (await response.json()) as any }
      }
      return { ...world, store, deps, sent, call }
    }

    it('lets the owner and an admin make, list and revoke keys and webhook endpoints on stores bound to them, and nobody else', async () => {
      const { as, deps, store, raw } = await setUp()
      const owner = as(C.owner)
      const made = await createApiKey(owner, { name: 'Demo CRM', scopes: ['deals:read'] }, deps)
      expect(made.token).toMatch(/^il_live_/)
      expect(JSON.stringify(await store.keys.list(REALTY))).not.toContain(made.token)
      expect(await code(createApiKey(as(C.admin), { name: 'Demo admin key', scopes: ['deals:read'] }, deps))).toBe('ok')
      const endpoint = await createWebhookEndpoint(owner, { url: 'https://hooks.example.test/identlayer', events: ['deal.created'] }, deps)
      expect(endpoint.secret).toMatch(/^whsec_/)
      const settings = await apiSettings(owner, deps)
      expect(settings.canManage).toBe(true)
      expect(settings.keys).toHaveLength(2)
      expect(settings.endpoints).toHaveLength(1)
      expect(await code(disableWebhookEndpoint(owner, { endpointId: endpoint.endpoint.id }, deps))).toBe('ok')
      const revoked = await revokeApiKey(owner, { keyId: made.key.id }, deps)
      expect(revoked.key.revokedAt).not.toBeNull()

      /* The events of each step are in the brokerage's own chain, read by its officer. */
      const kinds = (await raw(C.officer.userId).events.list(C.officer, REALTY)).map((event) => event.kind)
      expect(kinds.filter((kind) => kind === 'api_key.created')).toHaveLength(2)
      expect(kinds).toContain('api_key.revoked')

      /* Everyone else: refused, and the settings page holds nothing for them. */
      for (const who of [C.officer, C.agent, C.viewer]) {
        expect(await code(createApiKey(as(who), { name: `Demo ${who.role}`, scopes: ['deals:read'] }, deps)), who.role).toBe('not_permitted')
        expect(await code(revokeApiKey(as(who), { keyId: made.key.id }, deps)), who.role).not.toBe('ok')
        expect(await code(createWebhookEndpoint(as(who), { url: 'https://hooks.example.test/x', events: ['deal.created'] }, deps)), who.role).toBe('not_permitted')
        expect((await apiSettings(as(who), deps)).keys).toEqual([])
      }
      /* The owner of another brokerage sees none of these keys and revokes none of them. */
      expect(await code(revokeApiKey(as(C.estatesOwner), { keyId: made.key.id }, deps))).toBe('not_found')
      expect((await apiSettings(as(C.estatesOwner), deps)).keys).toEqual([])
      /* An owner before the second factor reads nothing of the organisation and makes no key. */
      expect(await code(createApiKey(as(C.owner, 'aal1'), { name: 'Demo early key', scopes: ['deals:read'] }, deps))).not.toBe('ok')
      expect(await store.keys.list(REALTY)).toHaveLength(2)
    }, 180_000)

    it('runs a deal through the API on the Postgres store, and a deal with a report draft reads like its twin, in answers and webhooks', async () => {
      const { as, deps, call, sent, raw, base } = await setUp()
      const { token } = await createApiKey(as(C.owner), { name: 'Demo CRM', scopes: ALL as never }, deps)
      const endpoint = await createWebhookEndpoint(as(C.owner), { url: 'https://hooks.example.test/identlayer', events: ['deal.created', 'party.link_completed', 'party.status_changed', 'payment.recorded'] }, deps)

      const make = async (unit: string, method: 'cash' | 'bank_transfer') => {
        const deal = await call('createDeal', { key: token, body: { ...newDeal, unit }, idempotencyKey: `deal-${unit}` })
        expect(deal.status, JSON.stringify(deal.body)).toBe(201)
        const party = await call('addParty', { key: token, params: { dealId: deal.body.id }, body: { side: 'buyer', kind: 'individual', displayName: 'Demo Bound Api Buyer' } })
        expect(party.status, JSON.stringify(party.body)).toBe(201)
        const link = await call('sendLink', { key: token, params: { partyId: party.body.id }, body: {} })
        expect(link.status, JSON.stringify(link.body)).toBe(201)
        const payment = await call('recordPayment', { key: token, params: { dealId: deal.body.id }, body: { method, amountAed: 60_000, paidOn: '2026-12-09', payerPartyId: party.body.id } })
        expect(payment.status, JSON.stringify(payment.body)).toBe(201)
        return { dealId: deal.body.id as string, partyId: party.body.id as string, answers: [deal.body, party.body, payment.body] }
      }
      const withDraft = await make('TWIN-ONE', 'cash')
      const without = await make('TWIN-TWO', 'bank_transfer')

      /* An idempotent retry makes no second deal. */
      const again = await call('createDeal', { key: token, body: { ...newDeal, unit: 'TWIN-ONE' }, idempotencyKey: 'deal-TWIN-ONE' })
      expect(again.body.id).toBe(withDraft.dealId)

      /* The precondition, read as the officer: a REAR draft on the cash deal and none on the other. */
      const reports = await raw(C.officer.userId).reports.list(C.officer, REALTY)
      expect(reports.some((report) => report.dealId === withDraft.dealId && report.type === 'REAR')).toBe(true)
      expect(reports.some((report) => report.dealId === without.dealId)).toBe(false)
      /* Compliance works on the cash deal; the API still reads it like its twin. */
      expect(await code(flagSuspicion(as(C.officer), { reportType: 'STR', dealId: withDraft.dealId, partyId: withDraft.partyId, reason: 'Demo grounds for a test.' }))).toBe('ok')
      expect(await code(recordDecision(as(C.officer), { subjectType: 'deal', subjectId: withDraft.dealId, decision: 'hold', reason: 'Demo reason: waiting.' }))).toBe('ok')

      const read = async (twin: typeof withDraft) => ({
        deal: (await call('getDeal', { key: token, params: { dealId: twin.dealId } })).body,
        party: (await call('getParty', { key: token, params: { partyId: twin.partyId } })).body,
      })
      const a = await read(withDraft)
      const b = await read(without)
      expect(a.deal.status).toBe(b.deal.status)
      expect(a.party.status).toBe(b.party.status)
      expect(Object.keys(a.deal).sort()).toEqual(Object.keys(b.deal).sort())
      const list = await call('listDeals', { key: token })
      expect(list.status).toBe(200)
      expect((list.body.data as Array<{ id: string }>).map((deal) => deal.id)).toEqual(expect.arrayContaining([withDraft.dealId, without.dealId]))

      /* The deals the API made are the API client's, in the brokerage's record; an agent's own deals stay closed to it. */
      const { deal: agentDeal } = await createDeal(as(C.agent), { type: 'sale', emirate: 'Dubai', community: 'Demo Agent Court', unit: '3', tenure: 'freehold', priceAed: 900_000 })
      expect((await call('getDeal', { key: token, params: { dealId: agentDeal.id } })).status).toBe(404)

      /* Webhooks: signed, and the same for both twins. */
      expect(sent.length).toBeGreaterThanOrEqual(4)
      const now = Math.floor(TEST_CLOCK.getTime() / 1000)
      for (const request of sent) {
        expect(verifyWebhookSignature({ secret: endpoint.secret, header: request.headers['identlayer-signature'] ?? '', body: request.body, now }).ok).toBe(true)
      }
      const types = (twin: typeof withDraft) => sent.filter((request) => request.body.includes(twin.dealId)).map((request) => (JSON.parse(request.body) as { type: string }).type).sort()
      expect(types(withDraft)).toEqual(types(without))
      /* "Check for new events" on the settings page, as the owner: nothing new to send. */
      expect(await checkWebhooksNow(as(C.owner), buildApiCtx(base, REALTY), deps)).toMatchObject({ tried: 0 })
      expect(await code(checkWebhooksNow(as(C.agent), buildApiCtx(base, REALTY), deps))).toBe('not_permitted')

      const everything = JSON.stringify([a, b, list.body, withDraft.answers, without.answers, sent.map((request) => request.body)])
      const found = OFFICER_WORDS.exec(everything)
      expect(found === null ? null : everything.slice(found.index - 40, found.index + 20)).toBeNull()
      for (const report of reports) expect(everything).not.toContain(report.id)
    }, 180_000)

    it('refuses a revoked key and a key without the scope, and another organisation’s deal', async () => {
      const { as, deps, call } = await setUp()
      const read = await createApiKey(as(C.owner), { name: 'Demo reader', scopes: ['deals:read'] }, deps)
      expect((await call('createDeal', { key: read.token, body: newDeal })).status).toBe(403)
      const writer = await createApiKey(as(C.owner), { name: 'Demo writer', scopes: ALL as never }, deps)
      const deal = await call('createDeal', { key: writer.token, body: newDeal })
      expect(deal.status).toBe(201)
      const other = await createApiKey(as(C.estatesOwner), { name: 'Demo estates', scopes: ALL as never }, deps)
      expect((await call('getDeal', { key: other.token, params: { dealId: deal.body.id } })).status).toBe(404)
      await revokeApiKey(as(C.owner), { keyId: writer.key.id }, deps)
      expect((await call('getDeal', { key: writer.token, params: { dealId: deal.body.id } })).status).toBe(401)
    }, 180_000)

    it('shares an identity verified at one brokerage with another through the person’s link, and nothing of the first brokerage’s work crosses', async () => {
      const { as, viaLink, gateways, raw } = await setUp()
      /* The reuse simulator, under the provider name the database takes, as the identity check is. */
      const simulator = gateways.reuse
      const reuse = { ...simulator, provider: 'sumsub' }
      gateways.reuse = reuse as typeof simulator

      /* At Demo Realty: the person passes the identity check through their link, and compliance works on them. */
      const agent = as(C.agent)
      const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Reuse Court', unit: '1', tenure: 'freehold', priceAed: 1_000_000 })
      const { party: source } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Bound Reuse Buyer', residenceCountry: 'AE', nationalityCountry: 'AE' })
      const sourceLink = await issuePartyLink(agent, { partyId: source.id, dealId: deal.id })
      await giveLinkConsent(await viaLink(sourceLink.token), { textVersion: LINK_CONSENT_VERSION, agreed: true })
      await runIdentityCheck(await viaLink(sourceLink.token), { simulatedOutcome: 'pass' })
      await declareSourceOfFunds(await viaLink(sourceLink.token), { sourceType: 'savings', amountAed: 400_000, description: 'Demo savings held at a demo bank.' })
      expect(await code(submitLinkFlow(await viaLink(sourceLink.token)))).toBe('ok')
      expect(await code(flagSuspicion(as(C.officer), { reportType: 'STR', dealId: deal.id, partyId: source.id, reason: 'Demo grounds for a test.' }))).toBe('ok')
      expect(await code(recordDecision(as(C.officer), { subjectType: 'party', subjectId: source.id, decision: 'decline', reason: 'Demo reason: declined.' }))).toBe('ok')
      const passed = (await raw(C.officer.userId).verifications.list(REALTY, { partyId: source.id })).find((row) => row.reviewAnswer === 'GREEN')
      if (passed === undefined) throw new Error('no passed check at the source')

      /* At Demo Estates: the same person on a new deal, with a link. */
      const estatesAgent = as(C.estatesAgent)
      const { deal: estatesDeal } = await createDeal(estatesAgent, { type: 'sale', emirate: 'Dubai', community: 'Demo Reuse Bay', unit: '2', tenure: 'freehold', priceAed: 900_000 })
      const { party } = await addParty(estatesAgent, { dealId: estatesDeal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Bound Reuse Buyer', residenceCountry: 'AE', nationalityCountry: 'AE' })
      const link = await issuePartyLink(estatesAgent, { partyId: party.id, dealId: estatesDeal.id })
      simulator.register({ sourceOrgId: REALTY, sourcePartyId: source.id, verifiedAt: passed.createdAt, alsoHeldBy: [{ orgId: ESTATES, partyId: party.id }] })

      const offer = await reuseOfferForLink(await viaLink(link.token))
      expect(offer.state).toBe('offer')
      expect(JSON.stringify(offer)).not.toMatch(REALTY_MATERIAL)
      expect(await shareReusedIdentity(await viaLink(link.token), { textVersion: REUSE_CONSENT_VERSION, agreed: true })).toMatchObject({ state: 'shared', documents: 1 })
      expect((await linkFlowView(await viaLink(link.token))).identity.state).toBe('passed')
      /* A second share is refused: it is already here. */
      expect(await code(shareReusedIdentity(await viaLink(link.token), { textVersion: REUSE_CONSENT_VERSION, agreed: true }))).toBe('conflict')

      /* The receiving officer, on a store bound to them, reads the identity and none of Demo Realty's work. */
      const officer = as(C.estatesOfficer)
      const view = await reusedIdentitiesForOfficer(officer)
      const item = view.items.find((entry) => entry.partyId === party.id)
      expect(item?.own).toEqual({ screenedAt: null, openMatches: 0, rating: null, decision: null })
      expect(JSON.stringify(view)).not.toMatch(REALTY_MATERIAL)
      const rows = await raw(C.estatesOfficer.userId).verifications.list(ESTATES, { partyId: party.id })
      expect(rows).toHaveLength(1)
      expect(isReusedVerification(rows[0] ?? { level: null })).toBe(true)
      const events = (await raw(C.estatesOfficer.userId).events.list(C.estatesOfficer, ESTATES, { subjectId: party.id })) as EventRecord[]
      expect(events.map((event) => event.kind)).toEqual(expect.arrayContaining(['consent.reuse_identity', 'identity.reused']))
      expect(JSON.stringify(events)).not.toMatch(REALTY_MATERIAL)
      /* The officer here still screens and decides on their own. */
      expect(await code(runScreening(officer, { partyId: party.id }))).toBe('ok')

      /* Neither the receiving brokerage nor its agent reads anything at Demo Realty, in the app or in the database. */
      expect(await raw(C.estatesOfficer.userId).verifications.list(REALTY)).toEqual([])
      expect(await raw(C.estatesOfficer.userId).decisions.list(REALTY)).toEqual([])
      expect(await code(reusedIdentitiesForOfficer(as(C.estatesAgent)))).toBe('not_permitted')
      expect(await code(shareReusedIdentity(estatesAgent, { textVersion: REUSE_CONSENT_VERSION, agreed: true }))).toBe('not_permitted')

      /* The person withdraws: no other brokerage can receive it from now on; what Demo Estates received stays. */
      expect(await code(withdrawReuseConsent(await viaLink(link.token)))).toBe('ok')
      expect(await code(withdrawReuseConsent(officer))).toBe('not_permitted')
      expect(await raw(C.estatesOfficer.userId).verifications.list(ESTATES, { partyId: party.id })).toHaveLength(1)
    }, 180_000)
  })
}

suite('the API and reusable identity on the Postgres store (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  suite('the API and reusable identity on the Postgres store (Postgres server)', () => createServerTestDatabase(serverUrl))
}
