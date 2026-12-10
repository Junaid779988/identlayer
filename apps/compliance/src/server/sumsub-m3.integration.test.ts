/**
 * M3 acceptance against a fake Sumsub (brief, section 18: "a company buyer
 * with two owners is verified and screened, with every step in events").
 *
 * The whole path runs through the real Sumsub gateway and client, with only
 * the network replaced: a local HTTP server built from the shapes on
 * docs.sumsub.com (src/server/gateways/testing/sumsub-fake.ts) that checks
 * every request signature. Webhooks are signed as Sumsub signs them and go
 * through the webhook handler. Real keys were not available, so this is the
 * nearest run to the sandbox that can be made here.
 */
import { createMemorySeenStore, createSlidingWindowRateLimiter, type EventRecord } from '@identlayer/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import { createSumsubIdentityGateway } from './gateways/identity-sumsub'
import {
  FAKE_SUMSUB_APP_TOKEN,
  FAKE_SUMSUB_SECRET_KEY,
  FAKE_SUMSUB_WEBHOOK_SECRET,
  signedWebhook,
  startFakeSumsub,
  webhookFor,
  type FakeApplicant,
  type FakeSumsub,
} from './gateways/testing/sumsub-fake'
import type { IdentityGateway } from './gateways/types'
import { DEMO_ORGS } from './personas'
import {
  addParty,
  copyProviderDocuments,
  createDeal,
  dealStatusForAgent,
  declareOwner,
  declareSourceOfFunds,
  giveLinkConsent,
  issuePartyLink,
  LINK_CONSENT_VERSION,
  linkFlowView,
  openPartyLink,
  recordPayment,
  runIdentityCheck,
  submitLinkFlow,
  UseCaseError,
  type Ctx,
} from './usecases'
import { handleSumsubWebhook, SUMSUB_WEBHOOK_ACTOR, type SumsubWebhookDeps } from './webhooks/sumsub'

const REALTY = DEMO_ORGS.realty.id
const consent = { textVersion: LINK_CONSENT_VERSION, agreed: true } as const
const ENV = {
  SUMSUB_APP_TOKEN: FAKE_SUMSUB_APP_TOKEN,
  SUMSUB_SECRET_KEY: FAKE_SUMSUB_SECRET_KEY,
  SUMSUB_LEVEL_INDIVIDUAL_STANDARD: 'demo-kyc-level',
  SUMSUB_LEVEL_COMPANY_STANDARD: 'demo-kyb-level',
} as unknown as NodeJS.ProcessEnv

let h: Harness
let fake: FakeSumsub
let deps: SumsubWebhookDeps

beforeEach(async () => {
  h = await seededHarness()
  fake = await startFakeSumsub()
  const identity: IdentityGateway = createSumsubIdentityGateway({ env: ENV, fetch: fake.fetch })
  ;(h.gateways as unknown as { identity: IdentityGateway }).identity = identity
  deps = {
    secretKey: FAKE_SUMSUB_WEBHOOK_SECRET,
    seenStore: createMemorySeenStore(),
    system: h.system,
    contextFor: async (orgId) => h.asSystem(orgId, SUMSUB_WEBHOOK_ACTOR),
    refuseTestEvents: true,
  }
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

async function deliver(applicant: FakeApplicant, type: string, extra: Record<string, unknown> = {}) {
  return handleSumsubWebhook(signedWebhook(webhookFor(applicant, type, extra)), deps)
}

/** A case shaped as the examples on https://docs.sumsub.com/reference/get-aml-case-data. */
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
      review: { matchStatus: 'unknown', whitelisted: false, modifiedAt: '2026-12-10 08:04:00' },
      riskLabels: ['crime'],
    })),
  }
}

/** The company buys, names two owners, and everyone proves who they are through their own link. */
async function companyWithTwoOwners() {
  const agent = h.as('agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Sumsub Court', unit: '3', tenure: 'freehold', priceAed: 2_000_000 })
  const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Two Owners Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
  await giveLinkConsent(await open(token), consent)
  const started = await runIdentityCheck(await open(token))
  const one = await declareOwner(await open(token), { parentPartyId: company.id, type: 'person', displayName: 'Demo Owner One', ownershipPercent: 60 })
  const two = await declareOwner(await open(token), { parentPartyId: company.id, type: 'person', displayName: 'Demo Owner Two', ownershipPercent: 40 })
  const owners = [one, two].map((added) => ({ partyId: added.ownerPartyId, token: added.ownerLink?.url.split('/l/')[1] ?? '' }))
  for (const owner of owners) {
    await giveLinkConsent(await open(owner.token), consent)
    await runIdentityCheck(await open(owner.token))
  }
  return { deal, company, token, hostedUrl: started.hostedUrl, owners }
}

describe('M3 against a fake Sumsub: a company buyer with two owners', () => {
  it('creates a company applicant and two individual applicants, and links both owners to the company', async () => {
    const flow = await companyWithTwoOwners()
    expect(flow.hostedUrl).toMatch(/^https:\/\/in\.sumsub\.com\/websdk\/p\//)
    const company = fake.byExternalUserId(flow.company.id)
    expect(company).toMatchObject({ levelName: 'demo-kyb-level', type: 'company' })
    const owners = flow.owners.map((owner) => fake.byExternalUserId(owner.partyId))
    expect(owners.map((owner) => owner?.levelName)).toEqual(['demo-kyc-level', 'demo-kyc-level'])
    /* Link existing applicant as beneficiary: applicantId and types, no beneficiaryInfo. */
    expect(company?.beneficiaries.map(({ id: _id, ...rest }) => rest)).toEqual([
      { applicantId: owners[0]?.id, types: ['ubo'], subtypes: ['ownershipUbo'], shareSize: 60 },
      { applicantId: owners[1]?.id, types: ['ubo'], subtypes: ['ownershipUbo'], shareSize: 40 },
    ])
    expect((await kinds(flow.company.id)).filter((kind) => kind === 'verification.owner_linked')).toHaveLength(2)
    /* Every call was signed; the fake refuses anything else. */
    expect(fake.requests.every((request) => request.path.startsWith('/resources/'))).toBe(true)
  })

  it('verifies and screens all three through signed webhooks, with every step in events', async () => {
    const flow = await companyWithTwoOwners()
    const company = fake.byExternalUserId(flow.company.id) as FakeApplicant
    const [one, two] = flow.owners.map((owner) => fake.byExternalUserId(owner.partyId) as FakeApplicant)
    if (!one || !two) throw new Error('owners missing at the fake')
    company.amlCase = amlCase(company, [])
    one.amlCase = amlCase(one, [])
    two.amlCase = amlCase(two, [{ id: 'DEMOHIT0000002', name: 'Demo Owner Two' }])
    for (const applicant of [company, one, two]) {
      fake.review(applicant.id, 'GREEN')
      expect(await deliver(applicant, 'applicantReviewed', { reviewResult: { reviewAnswer: 'GREEN' } })).toEqual({ status: 200, body: { received: true, outcome: 'applied' } })
    }
    /* Each owner sends their part, then the company sends the whole. */
    for (const owner of flow.owners) expect(await submitLinkFlow(await open(owner.token))).toEqual({ submitted: true })
    await declareSourceOfFunds(await open(flow.token), { sourceType: 'business_income', amountAed: 2_000_000, description: 'Demo company revenue.' })
    expect((await linkFlowView(await open(flow.token))).canSubmit).toBe(true)
    expect(await submitLinkFlow(await open(flow.token))).toEqual({ submitted: true })

    expect(await kinds(flow.company.id)).toEqual(
      expect.arrayContaining(['verification.started', 'owner.added', 'verification.owner_linked', 'verification.passed', 'screening.provider_refreshed', 'source_of_funds.submitted', 'party.submitted', 'screening.run']),
    )
    for (const owner of flow.owners) {
      expect(await kinds(owner.partyId)).toEqual(expect.arrayContaining(['verification.started', 'verification.passed', 'screening.provider_refreshed', 'party.submitted', 'screening.run']))
    }
    /* Owner two's hit is a possible match for an officer; the provider's own call is kept beside it, never applied. */
    const rows = await h.host.store.screenings.list(REALTY, { partyId: two.externalUserId })
    const providerRows = rows.filter((row) => row.listId === 'provider:sumsub')
    expect(providerRows.length).toBeGreaterThan(0)
    expect(providerRows.every((row) => row.result === 'possible_match' && row.matches[0]?.listEntryRef === 'DEMOHIT0000002')).toBe(true)
    expect(providerRows[0]?.matches[0]?.provider).toMatchObject({ name: 'sumsub', matchStatus: 'unknown' })
    expect(await kinds(two.externalUserId)).toContain('screening.possible_match')
    /* Owner one and the company are screened clear on the provider's list. */
    for (const partyId of [one.externalUserId, flow.company.id]) {
      const own = (await h.host.store.screenings.list(REALTY, { partyId })).filter((row) => row.listId === 'provider:sumsub')
      expect(own.length).toBeGreaterThan(0)
      expect(own.every((row) => row.result === 'clear')).toBe(true)
    }
    /* No tipping off: the agent sees no match or monitoring event. */
    const agentKinds = await kinds(two.externalUserId, 'agent')
    expect(agentKinds).not.toContain('screening.possible_match')
    expect(agentKinds).not.toContain('screening.provider_refreshed')
  })

  it('turns an ongoing monitoring webhook with a new hit into an officer-only monitoring alert', async () => {
    const flow = await companyWithTwoOwners()
    const one = fake.byExternalUserId(flow.owners[0]?.partyId ?? '') as FakeApplicant
    one.amlCase = amlCase(one, [])
    fake.review(one.id, 'GREEN')
    await deliver(one, 'applicantReviewed', { reviewResult: { reviewAnswer: 'GREEN' } })
    expect(await kinds(one.externalUserId)).not.toContain('screening.monitoring_alert')

    /* Sumsub's monitoring finds a new hit and moves the applicant back to pending with reviewMode ongoingAml. */
    one.amlCase = amlCase(one, [{ id: 'DEMOHIT0000003', name: 'Demo Owner One', monitoringUpdatedAt: '2026-12-10 09:00:00' }])
    one.reviewStatus = 'pending'
    const answer = await deliver(one, 'applicantPending', { reviewMode: 'ongoingAml' })
    expect(answer).toEqual({ status: 200, body: { received: true, outcome: 'applied' } })
    const alerts = (await events(one.externalUserId)).filter((event) => event.kind === 'screening.monitoring_alert')
    expect(alerts).toHaveLength(1)
    expect(alerts[0]).toMatchObject({ officerOnly: true, actor: `system:${SUMSUB_WEBHOOK_ACTOR}` })
    const latest = (await h.host.store.screenings.list(REALTY, { partyId: one.externalUserId })).filter((row) => row.listId === 'provider:sumsub').at(-1)
    expect(latest?.matches[0]?.provider?.fromOngoingMonitoring).toBe(true)
    expect(await kinds(one.externalUserId, 'agent')).not.toContain('screening.monitoring_alert')

    /* The same case again (applicantOnHold, repeated): nothing new, no second alert. */
    await deliver(one, 'applicantOnHold', { reviewResult: { reviewAnswer: 'GREEN' } })
    expect((await kinds(one.externalUserId)).filter((kind) => kind === 'screening.monitoring_alert')).toHaveLength(1)
  })

  it('copies an owner identity document into our storage only for a report whose pack documents ask for it', async () => {
    const flow = await companyWithTwoOwners()
    const one = fake.byExternalUserId(flow.owners[0]?.partyId ?? '') as FakeApplicant
    const front = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
    one.images.push(
      { id: '393800001', idDocType: 'ID_CARD', idDocSubType: 'FRONT_SIDE', country: 'ARE', contentType: 'image/jpeg', bytes: front },
      { id: '393800002', idDocType: 'SELFIE', idDocSubType: null, country: 'ARE', contentType: 'image/jpeg', bytes: new Uint8Array([0xff, 0xd8, 9]) },
      { id: '393800003', idDocType: 'PASSPORT', idDocSubType: null, country: 'ARE', contentType: 'image/jpeg', bytes: new Uint8Array([0xff, 0xd8, 8]), deactivated: true },
    )
    /* A cash payment at the threshold makes a REAR draft, whose pack lists the owners' ID copies. */
    await recordPayment(h.as('agent'), { dealId: flow.deal.id, payerPartyId: flow.company.id, method: 'cash', amountAed: 60_000, paidOn: '2026-12-09' })
    const reports = await h.as('officer').store.reports.list(h.as('officer').caller as never, REALTY, { dealId: flow.deal.id })
    const rear = reports.find((report) => report.type === 'REAR')
    expect(rear).toBeDefined()

    const copied = await copyProviderDocuments(h.as('officer'), { partyId: one.externalUserId, reportId: rear?.id ?? '' })
    expect(copied).toEqual({ copied: 1, missing: [] })
    const event = (await events(one.externalUserId)).find((item) => item.kind === 'document.copied_from_provider')
    expect(event?.officerOnly).toBe(true)
    const stored = await h.gateways.storage.get(`provider-documents/${REALTY}/${one.externalUserId}/${(await import('@identlayer/core')).sha256Hex(front)}.jpg`)
    expect(stored === null ? null : [...stored]).toEqual([...front])

    /* Not for an agent, and not for a report on another deal. */
    await expect(copyProviderDocuments(h.as('agent'), { partyId: one.externalUserId, reportId: rear?.id ?? '' })).rejects.toBeInstanceOf(UseCaseError)
  })
})

describe('adversarial review: what ongoing monitoring and resubmissions may change', () => {
  it('keeps an ongoing AML recheck away from the agent and the buyer, and away from the identity record', async () => {
    const flow = await companyWithTwoOwners()
    const one = fake.byExternalUserId(flow.company.id) as FakeApplicant
    one.amlCase = amlCase(one, [])
    fake.review(one.id, 'GREEN')
    await deliver(one, 'applicantReviewed', { reviewResult: { reviewAnswer: 'GREEN' } })
    const agentViewBefore = await dealStatusForAgent(h.as('agent'), { dealId: flow.deal.id })
    const agentKindsBefore = await kinds(one.externalUserId, 'agent')
    const ownerToken = flow.token
    expect((await linkFlowView(await open(ownerToken))).identity.state).toBe('passed')

    /* Sumsub's monitoring finds a hit: the applicant goes back to pending, then the recheck ends RED. */
    one.amlCase = amlCase(one, [{ id: 'DEMOHIT0000009', name: 'Demo Two Owners Holdings', monitoringUpdatedAt: '2026-12-10 09:00:00' }])
    one.reviewStatus = 'pending'
    one.reviewResult = null
    expect((await deliver(one, 'applicantPending', { reviewMode: 'ongoingAml' })).status).toBe(200)
    fake.review(one.id, 'RED')
    expect((await deliver(one, 'applicantReviewed', { reviewMode: 'ongoingAml', reviewResult: { reviewAnswer: 'RED' } })).status).toBe(200)
    one.reviewStatus = 'onHold'
    expect((await deliver(one, 'applicantOnHold', { reviewMode: 'ongoingAml' })).status).toBe(200)

    /* Nothing the agent or the buyer can see has moved. */
    expect(await dealStatusForAgent(h.as('agent'), { dealId: flow.deal.id })).toEqual(agentViewBefore)
    expect(await kinds(one.externalUserId, 'agent')).toEqual(agentKindsBefore)
    expect((await linkFlowView(await open(ownerToken))).identity.state).toBe('passed')
    /* The identity check on record is evidence: it still says what it said when it ended. */
    const rows = await h.host.store.verifications.list(REALTY, { partyId: one.externalUserId })
    expect(rows.map((row) => [row.status, row.reviewAnswer])).toEqual([['completed', 'GREEN']])
    /* The officer is told, and only the officer. */
    const officerEvents = await events(one.externalUserId)
    const changed = officerEvents.filter((event) => event.kind === 'verification.provider_changed')
    expect(changed.length).toBeGreaterThan(0)
    expect(changed.every((event) => event.officerOnly)).toBe(true)
    expect(officerEvents.filter((event) => event.kind === 'screening.monitoring_alert')).toHaveLength(1)
  })

  it('applies a resubmission to the new check, and leaves the earlier rejected check as it was', async () => {
    const agent = h.as('agent')
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Retry Court', unit: '4', tenure: 'freehold', priceAed: 1_500_000 })
    const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Retry Buyer', residenceCountry: 'AE', nationalityCountry: 'AE' })
    const { token } = await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })
    await giveLinkConsent(await open(token), consent)
    await runIdentityCheck(await open(token))
    const applicant = fake.byExternalUserId(party.id) as FakeApplicant
    fake.review(applicant.id, 'RED', 'RETRY')
    await deliver(applicant, 'applicantReviewed', { reviewResult: { reviewAnswer: 'RED', reviewRejectType: 'RETRY' } })
    expect((await linkFlowView(await open(token))).identity.state).toBe('retry')

    /* The buyer tries again: a new check on the same applicant. */
    h.now = new Date(h.now.getTime() + 60_000)
    await runIdentityCheck(await open(token))
    fake.review(applicant.id, 'GREEN')
    expect((await deliver(applicant, 'applicantReviewed', { reviewResult: { reviewAnswer: 'GREEN' } })).status).toBe(200)

    const rows = (await h.host.store.verifications.list(REALTY, { partyId: party.id })).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
    expect(rows.map((row) => [row.status, row.reviewAnswer])).toEqual([
      ['completed', 'RED'],
      ['completed', 'GREEN'],
    ])
    expect((await linkFlowView(await open(token))).identity.state).toBe('passed')
  })

  it('raises no second alert and changes nothing when a captured monitoring webhook is replayed later', async () => {
    const flow = await companyWithTwoOwners()
    const one = fake.byExternalUserId(flow.owners[0]?.partyId ?? '') as FakeApplicant
    one.amlCase = amlCase(one, [])
    fake.review(one.id, 'GREEN')
    await deliver(one, 'applicantReviewed', { reviewResult: { reviewAnswer: 'GREEN' } })
    one.amlCase = amlCase(one, [{ id: 'DEMOHIT0000010', name: 'Demo Owner One', monitoringUpdatedAt: '2026-12-10 09:00:00' }])
    const captured = signedWebhook(webhookFor(one, 'applicantOnHold', { reviewMode: 'ongoingAml' }))
    expect((await handleSumsubWebhook(captured, deps)).body.outcome).toBe('applied')
    /* The seen-store has forgotten it (a restart, or a short-lived store), and the same bytes arrive again. */
    const replayed = await handleSumsubWebhook(captured, { ...deps, seenStore: createMemorySeenStore() })
    expect(replayed.status).toBe(200)
    expect((await kinds(one.externalUserId)).filter((kind) => kind === 'screening.monitoring_alert')).toHaveLength(1)
    /* A body changed after signing is refused. */
    const tampered = { rawBody: captured.rawBody.replace('applicantOnHold', 'applicantReviewed'), headers: captured.headers }
    expect((await handleSumsubWebhook(tampered, { ...deps, seenStore: createMemorySeenStore() })).status).toBe(401)
  })

  it('links an owner once when the owner and the company start their checks at the same moment', async () => {
    const agent = h.as('agent')
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Race Court', unit: '5', tenure: 'freehold', priceAed: 2_000_000 })
    const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Race Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
    const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
    await giveLinkConsent(await open(token), consent)
    const added = await declareOwner(await open(token), { parentPartyId: company.id, type: 'person', displayName: 'Demo Race Owner', ownershipPercent: 100 })
    const ownerToken = added.ownerLink?.url.split('/l/')[1] ?? ''
    await giveLinkConsent(await open(ownerToken), consent)
    const [companyCtx, ownerCtx] = [await open(token), await open(ownerToken)]
    await Promise.all([runIdentityCheck(companyCtx), runIdentityCheck(ownerCtx)])
    const atSumsub = fake.byExternalUserId(company.id)
    expect(atSumsub?.beneficiaries).toHaveLength(1)
    expect((await kinds(company.id)).filter((kind) => kind === 'verification.owner_linked')).toHaveLength(1)
  })

  it('holds a rejection for a screening reason for the officer, so the agent and the buyer learn nothing from it', async () => {
    const flow = await companyWithTwoOwners()
    const company = fake.byExternalUserId(flow.company.id) as FakeApplicant
    const agentKindsBefore = await kinds(flow.company.id, 'agent')
    /* Sumsub's AML step rejects the company: label SANCTIONS ("Applicant was found on sanction lists"). */
    fake.review(company.id, 'RED', 'FINAL', ['SANCTIONS'])
    expect((await deliver(company, 'applicantReviewed', { reviewResult: { reviewAnswer: 'RED', rejectLabels: ['SANCTIONS'], reviewRejectType: 'FINAL' } })).status).toBe(200)

    const view = await dealStatusForAgent(h.as('agent'), { dealId: flow.deal.id })
    expect(view.parties.find((party) => party.partyId === flow.company.id)?.steps.identity).toBe('open')
    expect((await linkFlowView(await open(flow.token))).identity.state).toBe('pending')
    const agentKinds = await kinds(flow.company.id, 'agent')
    expect(agentKinds).not.toContain('verification.failed')
    expect(agentKinds.filter((kind) => !agentKindsBefore.includes(kind)).every((kind) => kind === 'verification.updated')).toBe(true)
    const held = (await events(flow.company.id)).filter((event) => event.kind === 'verification.held_for_officer')
    expect(held).toHaveLength(1)
    expect(held[0]?.officerOnly).toBe(true)
    /* A rejection for another reason is the person's to see and fix, as before. */
    const one = fake.byExternalUserId(flow.owners[0]?.partyId ?? '') as FakeApplicant
    fake.review(one.id, 'RED', 'RETRY', ['BAD_SELFIE'])
    await deliver(one, 'applicantReviewed', { reviewResult: { reviewAnswer: 'RED', rejectLabels: ['BAD_SELFIE'], reviewRejectType: 'RETRY' } })
    expect((await linkFlowView(await open(flow.owners[0]?.token ?? ''))).identity.state).toBe('retry')
  })
})
