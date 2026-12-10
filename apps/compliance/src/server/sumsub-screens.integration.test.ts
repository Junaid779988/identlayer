/**
 * The sumsub screens pass, against the fake Sumsub at the HTTP boundary
 * (src/server/gateways/testing/sumsub-fake.ts): the officer-only provider
 * views and what agents may not see of them, the owner link retry, the
 * order of two monitoring refreshes, the WebSDK return address and access
 * token, and the sandbox switch on the webhook.
 */
import { createMemorySeenStore, createSlidingWindowRateLimiter, sha256Hex, type EventRecord } from '@identlayer/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import { createSumsubIdentityGateway } from './gateways/identity-sumsub'
import { FAKE_SUMSUB_APP_TOKEN, FAKE_SUMSUB_SECRET_KEY, FAKE_SUMSUB_WEBHOOK_SECRET, signedWebhook, startFakeSumsub, webhookFor, type FakeApplicant, type FakeSumsub } from './gateways/testing/sumsub-fake'
import type { IdentityGateway } from './gateways/types'
import { DEMO_ORGS } from './personas'
import {
  addParty,
  copyProviderDocuments,
  createDeal,
  declareOwner,
  giveLinkConsent,
  identitySdkToken,
  issuePartyLink,
  LINK_CONSENT_VERSION,
  linkReturnUrl,
  openPartyLink,
  partyForOfficer,
  providerAlertsForOfficer,
  providerDocumentForOfficer,
  providerMatchForOfficer,
  providerViewForOfficer,
  recordPayment,
  refreshProviderScreening,
  retryOwnerLinks,
  runIdentityCheck,
  UseCaseError,
  type Ctx,
} from './usecases'
import { OWNER_LINK_ATTEMPTS } from './usecases/_providerOwners'
import { handleSumsubWebhook, SUMSUB_WEBHOOK_ACTOR, sumsubSandboxOnly, type SumsubWebhookDeps } from './webhooks/sumsub'

const REALTY = DEMO_ORGS.realty.id
const consent = { textVersion: LINK_CONSENT_VERSION, agreed: true } as const
const ENV = {
  SUMSUB_APP_TOKEN: FAKE_SUMSUB_APP_TOKEN,
  SUMSUB_SECRET_KEY: FAKE_SUMSUB_SECRET_KEY,
  SUMSUB_LEVEL_INDIVIDUAL_STANDARD: 'demo-kyc-level',
  SUMSUB_LEVEL_COMPANY_STANDARD: 'demo-kyb-level',
} as unknown as NodeJS.ProcessEnv
const BENEFICIARIES = /\/fixedInfo\/companyInfo\/beneficiaries$/

let h: Harness
let fake: FakeSumsub
let identity: IdentityGateway
let simulator: IdentityGateway
let deps: SumsubWebhookDeps

function useIdentity(gateway: IdentityGateway) {
  ;(h.gateways as unknown as { identity: IdentityGateway }).identity = gateway
}

beforeEach(async () => {
  h = await seededHarness()
  fake = await startFakeSumsub()
  simulator = h.gateways.identity
  identity = createSumsubIdentityGateway({ env: ENV, fetch: fake.fetch })
  useIdentity(identity)
  deps = { secretKey: FAKE_SUMSUB_WEBHOOK_SECRET, seenStore: createMemorySeenStore(), system: h.system, contextFor: async (orgId) => h.asSystem(orgId, SUMSUB_WEBHOOK_ACTOR), refuseTestEvents: true }
})

afterEach(async () => {
  await fake.close()
})

async function open(token: string): Promise<Ctx> {
  const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'test' })
  if (!opened.ok) throw new Error(opened.reason)
  return h.viaLink(opened.actor)
}

async function events(partyId: string, persona: 'officer' | 'agent' = 'officer'): Promise<EventRecord[]> {
  const ctx = h.as(persona)
  return (await ctx.store.events.list(ctx.caller as never, REALTY, { subjectId: partyId })) as EventRecord[]
}
const kinds = async (partyId: string, persona: 'officer' | 'agent' = 'officer') => (await events(partyId, persona)).map((event) => event.kind)
const noWait = { wait: async () => undefined }

function amlCase(applicant: FakeApplicant, hits: Array<{ id: string; name: string; monitoringUpdatedAt?: string }>) {
  return {
    id: `case${applicant.id.slice(0, 20)}`,
    createdAt: '2026-12-10 08:04:00',
    targetEntityType: 'applicant',
    targetEntityId: applicant.id,
    vendorAttribution: 'Powered by ComplyAdvantage CSOM',
    ongoingMonitoring: { enabled: true },
    review: { reviewAnswer: hits.length > 0 ? 'RED' : 'GREEN' },
    riskLabels: hits.length > 0 ? ['crime'] : [],
    hits: hits.map((hit) => ({
      id: hit.id,
      name: hit.name,
      entityType: 'individual',
      birthYears: ['1970'],
      ...(hit.monitoringUpdatedAt ? { monitoringUpdatedAt: hit.monitoringUpdatedAt } : {}),
      sources: [{ type: 'watchlist', name: 'Demo Watchlist', url: 'https://example.com/demo-list' }],
      review: { matchStatus: 'potential_match', whitelisted: false, modifiedAt: '2026-12-10 08:04:00' },
      riskLabels: ['crime'],
    })),
  }
}

/** A company buyer with one owner, each with an applicant at the fake Sumsub. */
async function companyWithOwner() {
  const agent = h.as('agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Screens Court', unit: '7', tenure: 'freehold', priceAed: 2_000_000 })
  const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Screens Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
  await giveLinkConsent(await open(token), consent)
  /* As the link page's action calls it: with the holder's own link as the return address. */
  const started = await runIdentityCheck(await open(token), { returnUrl: linkReturnUrl(h.base(), token) })
  const added = await declareOwner(await open(token), { parentPartyId: company.id, type: 'person', displayName: 'Demo Screens Owner', ownershipPercent: 100 })
  const ownerToken = added.ownerLink?.url.split('/l/')[1] ?? ''
  return { deal, company, token, started, owner: { partyId: added.ownerPartyId, token: ownerToken } }
}

describe('officer-only provider screens', () => {
  it('shows the officer the checks, the provider view of a hit, alerts and copied documents, and none of it to anyone else', async () => {
    const flow = await companyWithOwner()
    await giveLinkConsent(await open(flow.owner.token), consent)
    await runIdentityCheck(await open(flow.owner.token))
    const owner = fake.byExternalUserId(flow.owner.partyId) as FakeApplicant
    owner.amlCase = amlCase(owner, [])
    await refreshProviderScreening(h.asSystem(REALTY, SUMSUB_WEBHOOK_ACTOR), { partyId: owner.externalUserId, reason: 'review' })
    owner.amlCase = amlCase(owner, [{ id: 'DEMOHIT0000101', name: 'Demo Screens Owner', monitoringUpdatedAt: '2026-12-10 09:00:00' }])
    await handleSumsubWebhook(signedWebhook(webhookFor(owner, 'applicantOnHold', { reviewMode: 'ongoingAml' })), deps)

    const front = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 4, 5, 6])
    owner.images.push({ id: '393800101', idDocType: 'ID_CARD', idDocSubType: 'FRONT_SIDE', country: 'ARE', contentType: 'image/jpeg', bytes: front })
    await recordPayment(h.as('agent'), { dealId: flow.deal.id, payerPartyId: flow.company.id, method: 'cash', amountAed: 60_000, paidOn: '2026-12-09' })

    const officer = h.as('officer')
    const before = await providerViewForOfficer(officer, { partyId: owner.externalUserId })
    expect(before.providerReference).toBe(owner.id)
    expect(before.checks).toHaveLength(1)
    expect(before.candidates.map((item) => ({ ref: item.listEntryReference, call: item.provider.matchStatus, monitoring: item.provider.fromOngoingMonitoring }))).toEqual([
      { ref: expect.stringContaining('DEMOHIT0000101'), call: 'potential_match', monitoring: true },
    ])
    expect(before.screenings.length).toBe(2)
    expect(before.screenings.every((row) => row.observedAt !== null)).toBe(true)
    expect(before.timeline.map((item) => item.kind)).toContain('screening.monitoring_alert')
    expect(before.copyFor.map((item) => item.type)).toEqual(['REAR'])
    expect(before.documents).toEqual([])

    const reportId = before.copyFor[0]?.reportId ?? ''
    expect(await copyProviderDocuments(officer, { partyId: owner.externalUserId, reportId })).toEqual({ copied: 1, missing: [] })
    const after = await providerViewForOfficer(officer, { partyId: owner.externalUserId })
    expect(after.documents).toEqual([expect.objectContaining({ sha256: sha256Hex(front), idDocType: 'ID_CARD', idDocSubType: 'FRONT_SIDE', country: 'ARE', reportId, intact: true })])
    const opened = await providerDocumentForOfficer(officer, { partyId: owner.externalUserId, sha256: sha256Hex(front) })
    expect([...opened.bytes]).toEqual([...front])
    expect(opened.contentType).toBe('image/jpeg')
    expect(await kinds(owner.externalUserId)).toContain('document.read')

    const match = await providerMatchForOfficer(officer, { partyId: owner.externalUserId, listEntryReference: before.candidates[0]?.listEntryReference ?? '' })
    expect(match).toEqual(expect.objectContaining({ name: 'sumsub', matchStatus: 'potential_match', riskLabels: ['crime'], sourceNames: ['Demo Watchlist'], fromOngoingMonitoring: true }))
    const alerts = await providerAlertsForOfficer(officer)
    expect(alerts.alerts.map((alert) => alert.partyId)).toEqual([owner.externalUserId])

    /* The owner reads; only an officer or deputy is offered the actions. */
    const asOwner = await providerViewForOfficer(h.as('owner'), { partyId: owner.externalUserId })
    expect(asOwner.copyFor).toEqual([])
    expect(asOwner.canRetryOwnerLinks).toBe(false)

    /* Tipping off: an agent, a viewer, the link holder and a webhook get nothing, and the same refusal whatever exists. */
    const ownerLink = await open(flow.owner.token)
    for (const ctx of [h.as('agent'), h.as('viewer'), ownerLink, h.asSystem(REALTY)]) {
      await expect(providerViewForOfficer(ctx, { partyId: owner.externalUserId })).rejects.toBeInstanceOf(UseCaseError)
      await expect(providerMatchForOfficer(ctx, { partyId: owner.externalUserId, listEntryReference: 'x' })).rejects.toBeInstanceOf(UseCaseError)
      await expect(providerAlertsForOfficer(ctx)).rejects.toBeInstanceOf(UseCaseError)
      await expect(providerDocumentForOfficer(ctx, { partyId: owner.externalUserId, sha256: sha256Hex(front) })).rejects.toBeInstanceOf(UseCaseError)
      await expect(copyProviderDocuments(ctx, { partyId: owner.externalUserId, reportId })).rejects.toBeInstanceOf(UseCaseError)
      await expect(retryOwnerLinks(ctx, { partyId: flow.company.id }, noWait)).rejects.toBeInstanceOf(UseCaseError)
    }
    const agentKinds = await kinds(owner.externalUserId, 'agent')
    for (const hidden of ['screening.monitoring_alert', 'screening.provider_refreshed', 'document.copied_from_provider', 'document.read']) expect(agentKinds).not.toContain(hidden)
    /* The owner of another brokerage is told nothing about this party. */
    await expect(providerViewForOfficer(h.asUser('user-demo-estates-owner'), { partyId: owner.externalUserId })).rejects.toMatchObject({ code: 'not_found' })
  })

  it('refuses a copy whose record was changed, and a document the party never had copied', async () => {
    const flow = await companyWithOwner()
    await giveLinkConsent(await open(flow.owner.token), consent)
    await runIdentityCheck(await open(flow.owner.token))
    const owner = fake.byExternalUserId(flow.owner.partyId) as FakeApplicant
    const front = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 7, 7, 7])
    owner.images.push({ id: '393800201', idDocType: 'PASSPORT', idDocSubType: null, country: 'ARE', contentType: 'image/jpeg', bytes: front })
    await recordPayment(h.as('agent'), { dealId: flow.deal.id, payerPartyId: flow.company.id, method: 'cash', amountAed: 60_000, paidOn: '2026-12-09' })
    const officer = h.as('officer')
    const reportId = (await providerViewForOfficer(officer, { partyId: owner.externalUserId })).copyFor[0]?.reportId ?? ''
    await copyProviderDocuments(officer, { partyId: owner.externalUserId, reportId })
    await expect(providerDocumentForOfficer(officer, { partyId: owner.externalUserId, sha256: sha256Hex(new Uint8Array([1])) })).rejects.toMatchObject({ code: 'not_found' })
    /* The same document asked for under another party is not found either. */
    await expect(providerDocumentForOfficer(officer, { partyId: flow.company.id, sha256: sha256Hex(front) })).rejects.toMatchObject({ code: 'not_found' })
    /* Stored bytes changed under the record: refused, never sent. */
    await h.gateways.storage.put({ path: `provider-documents/${REALTY}/${owner.externalUserId}/${sha256Hex(front)}.jpg`, bytes: new Uint8Array([0xff, 0xd8, 0]) })
    await expect(providerDocumentForOfficer(officer, { partyId: owner.externalUserId, sha256: sha256Hex(front) })).rejects.toMatchObject({ code: 'blocked' })
  })

  it('keeps the party page working for the officer when the provider is the simulator', async () => {
    const agent = h.as('agent')
    useIdentity(simulator)
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Simulated Court', unit: '1', tenure: 'freehold', priceAed: 1_000_000 })
    const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Simulated Buyer', residenceCountry: 'AE', nationalityCountry: 'AE' })
    const view = await providerViewForOfficer(h.as('officer'), { partyId: party.id })
    expect(view.simulated).toBe(true)
    expect(view.copyFor).toEqual([])
    expect(view.canRetryOwnerLinks).toBe(false)
    await expect(partyForOfficer(h.as('officer'), { partyId: party.id })).resolves.toBeDefined()
  })
})

describe('owner links: retried with backoff, recorded, never made twice', () => {
  it('tries a failing link again and records each try', async () => {
    const flow = await companyWithOwner()
    fake.failNext('POST', BENEFICIARIES, 503, 2)
    await giveLinkConsent(await open(flow.owner.token), consent)
    await runIdentityCheck(await open(flow.owner.token))
    const company = fake.byExternalUserId(flow.company.id) as FakeApplicant
    expect(company.beneficiaries).toHaveLength(1)
    const seen = await kinds(flow.company.id)
    expect(seen.filter((kind) => kind === 'verification.owner_link_retried')).toHaveLength(2)
    expect(seen.filter((kind) => kind === 'verification.owner_linked')).toHaveLength(1)
    expect(seen).not.toContain('verification.owner_link_failed')
  }, 15_000)

  it('gives up after the last try, and the officer can try again without linking twice', async () => {
    const flow = await companyWithOwner()
    fake.failNext('POST', BENEFICIARIES, 503, OWNER_LINK_ATTEMPTS)
    await giveLinkConsent(await open(flow.owner.token), consent)
    await runIdentityCheck(await open(flow.owner.token))
    const company = fake.byExternalUserId(flow.company.id) as FakeApplicant
    expect(company.beneficiaries).toHaveLength(0)
    expect((await kinds(flow.company.id)).filter((kind) => kind === 'verification.owner_link_failed')).toHaveLength(1)

    expect(await retryOwnerLinks(h.as('officer'), { partyId: flow.company.id }, noWait)).toEqual({ linked: 1, failed: 0 })
    expect(company.beneficiaries).toHaveLength(1)
    /* Asked again: the provider already has the owner, so nothing is sent. */
    const posts = () => fake.requests.filter((request) => request.method === 'POST' && BENEFICIARIES.test(request.path)).length
    const sent = posts()
    expect(await retryOwnerLinks(h.as('officer'), { partyId: flow.owner.partyId }, noWait)).toEqual({ linked: 1, failed: 0 })
    expect(posts()).toBe(sent)
    expect(company.beneficiaries).toHaveLength(1)
  }, 15_000)

  it('does not retry a request the provider refused as such', async () => {
    const flow = await companyWithOwner()
    fake.failNext('POST', BENEFICIARIES, 400, 1)
    await giveLinkConsent(await open(flow.owner.token), consent)
    await runIdentityCheck(await open(flow.owner.token))
    const seen = await kinds(flow.company.id)
    expect(seen).not.toContain('verification.owner_link_retried')
    expect(seen).toContain('verification.owner_link_failed')
  })
})

describe('two monitoring refreshes at once', () => {
  it('never leaves the older answer last: the newer one stands and the older is recorded as superseded', async () => {
    const flow = await companyWithOwner()
    const company = fake.byExternalUserId(flow.company.id) as FakeApplicant
    company.amlCase = amlCase(company, [])
    let releaseFirst: () => void = () => undefined
    const firstHeld = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })
    let readFirst: () => void = () => undefined
    const firstRead = new Promise<void>((resolve) => {
      readFirst = resolve
    })
    let calls = 0
    useIdentity({
      ...identity,
      async screen(input) {
        const answer = await identity.screen(input)
        calls += 1
        if (calls === 1) {
          readFirst()
          await firstHeld
        }
        return answer
      },
    })
    const system = h.asSystem(REALTY, SUMSUB_WEBHOOK_ACTOR)
    /* A reads the case with no hit and is held before it writes. */
    const first = refreshProviderScreening(system, { partyId: flow.company.id, reason: 'ongoing_aml' })
    await firstRead
    /* Monitoring finds a hit; B reads and writes it. */
    company.amlCase = amlCase(company, [{ id: 'DEMOHIT0000301', name: 'Demo Screens Holdings', monitoringUpdatedAt: '2026-12-10 09:30:00' }])
    await new Promise((resolve) => setTimeout(resolve, 5))
    await refreshProviderScreening(h.asSystem(REALTY, SUMSUB_WEBHOOK_ACTOR), { partyId: flow.company.id, reason: 'ongoing_aml' })
    releaseFirst()
    await first

    const officer = h.as('officer')
    const rows = (await officer.store.screenings.list(REALTY, { partyId: flow.company.id })).filter((row) => row.listId === 'provider:sumsub')
    const newest = [...rows].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0]
    expect(newest?.matches).toHaveLength(1)
    expect(rows).toHaveLength(1)
    const seen = await kinds(flow.company.id)
    expect(seen).toContain('screening.provider_refresh_superseded')
    expect((await events(flow.company.id)).find((event) => event.kind === 'screening.provider_refresh_superseded')?.officerOnly).toBe(true)
    /* The hit is still the officer's to decide. */
    const view = await providerViewForOfficer(officer, { partyId: flow.company.id })
    expect(view.candidates).toHaveLength(1)
  })

  it('is refused by the store itself when the check above cannot see the race', async () => {
    const flow = await companyWithOwner()
    const store = h.host.store
    const at = (iso: string) => ({ partyId: flow.company.id, listId: 'provider:sumsub', listVersionHash: 'a'.repeat(64), result: 'clear', matches: [], providerObservedAt: iso })
    await store.screenings.insert(REALTY, at('2026-12-10T09:00:01.000Z'))
    await expect(store.screenings.insert(REALTY, at('2026-12-10T09:00:00.000Z'))).rejects.toMatchObject({ name: 'StaleProviderScreeningError' })
    await expect(store.screenings.insert(REALTY, at('2026-12-10T09:00:02.000Z'))).resolves.toBeDefined()
    /* Our own screening has no provider time and is never ordered. */
    await expect(store.screenings.insert(REALTY, { ...at('2026-12-10T09:00:00.000Z'), providerObservedAt: null })).resolves.toBeDefined()
  })
})

describe('the WebSDK: back to the link, and an access token for the embedded check', () => {
  it('asks Sumsub to send the person back to their own link when they finish', async () => {
    const flow = await companyWithOwner()
    const sent = fake.requests.filter((request) => request.path.startsWith('/resources/sdkIntegrations/levels/-/websdkLink'))
    expect(sent).toHaveLength(1)
    expect(JSON.parse(sent[0]?.body ?? '{}')).toEqual(expect.objectContaining({ redirect: { successUrl: linkReturnUrl(h.base(), flow.token) } }))
    expect(flow.started.hostedUrl).toMatch(/^https:\/\/in\.sumsub\.com\/websdk\/p\//)
  })

  it('never sends an address that is not one of our link pages', async () => {
    const flow = await companyWithOwner()
    await giveLinkConsent(await open(flow.owner.token), consent)
    await runIdentityCheck(await open(flow.owner.token), { returnUrl: 'https://example.com/elsewhere' })
    const last = fake.requests.filter((request) => request.path.startsWith('/resources/sdkIntegrations/levels/-/websdkLink')).at(-1)
    expect(JSON.parse(last?.body ?? '{}')).not.toHaveProperty('redirect')
  })

  it('gives the link holder an access token for their own applicant, and nobody else one', async () => {
    const flow = await companyWithOwner()
    const token = await identitySdkToken(await open(flow.token))
    expect(token.ttlInSecs).toBe(600)
    expect(token.token.length).toBeGreaterThan(0)
    const asked = fake.requests.filter((request) => request.path === '/resources/accessTokens/sdk')
    expect(JSON.parse(asked[0]?.body ?? '{}')).toEqual({ userId: flow.company.id, levelName: 'demo-kyb-level', ttlInSecs: 600 })
    /* Before consent, before a check, or for anyone signed in: refused. */
    await expect(identitySdkToken(await open(flow.owner.token))).rejects.toMatchObject({ code: 'blocked' })
    await giveLinkConsent(await open(flow.owner.token), consent)
    await expect(identitySdkToken(await open(flow.owner.token))).rejects.toMatchObject({ code: 'blocked' })
    await expect(identitySdkToken(h.as('agent'))).rejects.toMatchObject({ code: 'not_permitted' })
    await expect(identitySdkToken(h.as('officer'))).rejects.toMatchObject({ code: 'not_permitted' })
  })
})

describe('the sandbox switch on the webhook', () => {
  it('is off unless set to exactly true', () => {
    expect(sumsubSandboxOnly({} as NodeJS.ProcessEnv)).toBe(false)
    expect(sumsubSandboxOnly({ SUMSUB_WEBHOOK_SANDBOX_ONLY: '1' } as unknown as NodeJS.ProcessEnv)).toBe(false)
    expect(sumsubSandboxOnly({ SUMSUB_WEBHOOK_SANDBOX_ONLY: 'true' } as unknown as NodeJS.ProcessEnv)).toBe(true)
  })

  it('takes sandbox webhooks and ignores live ones when on, and the reverse when off', async () => {
    const flow = await companyWithOwner()
    const company = fake.byExternalUserId(flow.company.id) as FakeApplicant
    fake.review(company.id, 'GREEN')
    company.amlCase = amlCase(company, [])
    const sandbox = signedWebhook(webhookFor(company, 'applicantReviewed', { sandboxMode: true }))
    const live = signedWebhook(webhookFor(company, 'applicantReviewed', { sandboxMode: false, correlationId: 'req-live-demo' }))
    const test = signedWebhook(webhookFor(company, 'applicantReviewed', { sandboxMode: true, testMode: true, correlationId: 'req-test-demo' }))

    expect((await handleSumsubWebhook(sandbox, deps)).body.outcome).toBe('ignored_test_event')
    const on = { ...deps, seenStore: createMemorySeenStore(), sandboxOnly: true }
    expect((await handleSumsubWebhook(live, on)).body.outcome).toBe('ignored_live_event')
    expect((await handleSumsubWebhook(test, on)).body.outcome).toBe('ignored_test_event')
    expect((await handleSumsubWebhook(sandbox, on)).body.outcome).toBe('applied')
  })
})
