/**
 * Sumsub pass, 10 December 2026: the `companyStructureChanged` webhook.
 *
 * Sumsub sends it when the "List of beneficiaries for a company applicant
 * changes" (an operator, an API call, the WebSDK or a beneficiary's cleanup),
 * "once for each affected company", and "Each beneficiary change triggers the
 * webhook once" (https://docs.sumsub.com/docs/user-verification-webhooks,
 * overview table and payload example, read 10 December 2026). Its body names
 * the company applicant and nothing about the beneficiaries, so the handler
 * reads `info.companyInfo.beneficiaries` again
 * (https://docs.sumsub.com/reference/get-applicant-data) through the
 * owner-link reconcile for that company, and records a link Sumsub holds that
 * the record does not, once, as an officer-only event.
 *
 * Against the fake Sumsub at the HTTP boundary
 * (src/server/gateways/testing/sumsub-fake.ts), as owner-link-reconcile.integration.test.ts.
 */
import { createMemorySeenStore, createSlidingWindowRateLimiter, type EventRecord, type Store } from '@identlayer/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import { createSumsubIdentityGateway } from './gateways/identity-sumsub'
import { FAKE_SUMSUB_APP_TOKEN, FAKE_SUMSUB_SECRET_KEY, FAKE_SUMSUB_WEBHOOK_SECRET, signedWebhook, startFakeSumsub, webhookFor, type FakeApplicant, type FakeSumsub } from './gateways/testing/sumsub-fake'
import type { IdentityGateway } from './gateways/types'
import { DEMO_ORGS } from './personas'
import { addParty, createDeal, declareOwner, giveLinkConsent, issuePartyLink, LINK_CONSENT_VERSION, openPartyLink, runIdentityCheck, type Ctx } from './usecases'
import { reconcileOwnerLinks } from './usecases/_providerOwners'
import { COMPANY_STRUCTURE_LINK_SUMMARY, handleSumsubWebhook, SUMSUB_WEBHOOK_ACTOR, type SumsubWebhookDeps } from './webhooks/sumsub'

const REALTY = DEMO_ORGS.realty.id
const officer = { userId: 'user-demo-officer', orgId: REALTY, role: 'officer' as const, orgType: 'brokerage' as const }
const consent = { textVersion: LINK_CONSENT_VERSION, agreed: true } as const
const ENV = {
  SUMSUB_APP_TOKEN: FAKE_SUMSUB_APP_TOKEN,
  SUMSUB_SECRET_KEY: FAKE_SUMSUB_SECRET_KEY,
  SUMSUB_LEVEL_INDIVIDUAL_STANDARD: 'demo-kyc-level',
  SUMSUB_LEVEL_COMPANY_STANDARD: 'demo-kyb-level',
} as unknown as NodeJS.ProcessEnv
const BENEFICIARIES = /\/fixedInfo\/companyInfo\/beneficiaries$/
const APPLICANT_DATA = /^\/resources\/applicants\/[0-9a-z]+\/one$/

let h: Harness
let fake: FakeSumsub
let deps: SumsubWebhookDeps

beforeEach(async () => {
  h = await seededHarness()
  fake = await startFakeSumsub()
  ;(h.gateways as unknown as { identity: IdentityGateway }).identity = createSumsubIdentityGateway({ env: ENV, fetch: fake.fetch })
  deps = {
    secretKey: FAKE_SUMSUB_WEBHOOK_SECRET,
    seenStore: createMemorySeenStore(),
    system: h.system,
    contextFor: async (orgId) => h.asSystem(orgId, SUMSUB_WEBHOOK_ACTOR),
    refuseTestEvents: false,
    /* As context.ts: the officer reads through the server's store. */
    ownerLinkReader: async () => ({ caller: officer, store: h.host.store }),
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

/** Every `verification.owner_linked` write refused, as a store that fails right after Sumsub answered. */
function refusingLinked(ctx: Ctx): Ctx {
  const store: Store = {
    ...ctx.store,
    events: {
      ...ctx.store.events,
      append: async (orgId, event) => (event.kind === 'verification.owner_linked' ? Promise.reject(new Error('Demo fault after Sumsub linked')) : ctx.store.events.append(orgId, event)),
    },
  }
  return { ...ctx, store }
}

async function eventsOn(as: 'officer' | 'agent', partyId: string): Promise<EventRecord[]> {
  const ctx = h.as(as)
  return (await ctx.store.events.list(ctx.caller as never, REALTY, { subjectId: partyId })) as EventRecord[]
}
const linkedEvents = async (as: 'officer' | 'agent', partyId: string) => (await eventsOn(as, partyId)).filter((event) => event.kind === 'verification.owner_linked')
const posts = () => fake.requests.filter((request) => request.method === 'POST' && BENEFICIARIES.test(request.path)).length
const reads = () => fake.requests.filter((request) => request.method === 'GET' && APPLICANT_DATA.test(request.path)).length

/**
 * A company buyer and its owner, both with a check at Sumsub. With `link`
 * the owner's start links them at Sumsub while the "owner linked" write
 * fails; without it the owner link is never made by us (the link use case is
 * stubbed out), so only a dashboard change at Sumsub can make it.
 */
async function companyWithOwner(options: { link: boolean }) {
  const agent = h.as('agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Structure Court', unit: '5', tenure: 'freehold', priceAed: 2_000_000 })
  const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Structure Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
  await giveLinkConsent(await open(token), consent)
  await runIdentityCheck(await open(token))
  const added = await declareOwner(await open(token), { parentPartyId: company.id, type: 'person', displayName: 'Demo Structure Owner', ownershipPercent: 100 })
  const ownerToken = added.ownerLink?.url.split('/l/')[1] ?? ''
  await giveLinkConsent(await open(ownerToken), consent)
  if (options.link) {
    await runIdentityCheck(refusingLinked(await open(ownerToken)))
  } else {
    const identity = h.gateways.identity
    const unlinking = { ...identity, linkOwner: async () => Promise.reject(Object.assign(new Error('Demo refusal'), { status: 400 })) } as IdentityGateway
    ;(h.gateways as unknown as { identity: IdentityGateway }).identity = unlinking
    await runIdentityCheck(refusingLinked(await open(ownerToken)))
    ;(h.gateways as unknown as { identity: IdentityGateway }).identity = identity
  }
  const atSumsub = fake.byExternalUserId(company.id) as FakeApplicant
  const ownerAtSumsub = fake.byExternalUserId(added.ownerPartyId) as FakeApplicant
  return { company, ownerPartyId: added.ownerPartyId, atSumsub, ownerAtSumsub }
}

describe('the Sumsub companyStructureChanged webhook', () => {
  it('records a link Sumsub holds once, officer-only, and a replay writes nothing', async () => {
    const flow = await companyWithOwner({ link: true })
    expect(flow.atSumsub.beneficiaries).toHaveLength(1)
    expect(await linkedEvents('officer', flow.company.id)).toHaveLength(0)
    const before = { posts: posts(), reads: reads() }

    const delivery = signedWebhook(webhookFor(flow.atSumsub, 'companyStructureChanged'))
    expect(await handleSumsubWebhook(delivery, deps)).toEqual({ status: 200, body: { received: true, outcome: 'owners_reconciled' } })
    const linked = await linkedEvents('officer', flow.company.id)
    expect(linked).toHaveLength(1)
    expect(linked[0]).toMatchObject({ actor: `system:${SUMSUB_WEBHOOK_ACTOR}`, summary: COMPANY_STRUCTURE_LINK_SUMMARY, officerOnly: true })
    /* It read Sumsub once and linked nothing. */
    expect(posts()).toBe(before.posts)
    expect(reads()).toBe(before.reads + 1)
    /* Rule 3 in the data layer: an agent's read of the company's events does not hold it. */
    expect(await linkedEvents('agent', flow.company.id)).toHaveLength(0)

    /* The same delivery again is a duplicate. */
    expect(await handleSumsubWebhook(delivery, deps)).toEqual({ status: 200, body: { received: true, outcome: 'duplicate' } })
    /* A replay once the key has left the seen-store: the link is found recorded, and Sumsub is not even asked. */
    expect(await handleSumsubWebhook(delivery, { ...deps, seenStore: createMemorySeenStore() })).toEqual({ status: 200, body: { received: true, outcome: 'owners_reconciled' } })
    expect(await linkedEvents('officer', flow.company.id)).toHaveLength(1)
    expect(reads()).toBe(before.reads + 1)
    expect((await h.host.store.events.verify(REALTY)).ok).toBe(true)
  }, 20_000)

  it('records an owner an operator links in the Sumsub dashboard, and nothing when one is removed', async () => {
    const flow = await companyWithOwner({ link: false })
    expect(flow.atSumsub.beneficiaries).toHaveLength(0)
    expect(await linkedEvents('officer', flow.company.id)).toHaveLength(0)

    const added = fake.addBeneficiary(flow.atSumsub.id, flow.ownerAtSumsub.id)
    expect(added).toMatchObject({ type: 'companyStructureChanged', applicantId: flow.atSumsub.id })
    expect((await handleSumsubWebhook(signedWebhook(added), deps)).body.outcome).toBe('owners_reconciled')
    expect(await linkedEvents('officer', flow.company.id)).toHaveLength(1)

    /* Removed at Sumsub: the record keeps the link and adds nothing (open question 203). */
    const removed = fake.removeBeneficiary(flow.atSumsub.id, flow.ownerAtSumsub.id)
    expect((await handleSumsubWebhook(signedWebhook(removed), deps)).body.outcome).toBe('owners_reconciled')
    expect(await linkedEvents('officer', flow.company.id)).toHaveLength(1)
    /* Added again: already recorded, so still one. */
    expect((await handleSumsubWebhook(signedWebhook(fake.addBeneficiary(flow.atSumsub.id, flow.ownerAtSumsub.id)), deps)).body.outcome).toBe('owners_reconciled')
    expect(await linkedEvents('officer', flow.company.id)).toHaveLength(1)
    expect(posts()).toBe(0)
  }, 20_000)

  it('asks for a retry for an unknown applicant and writes nothing', async () => {
    const flow = await companyWithOwner({ link: true })
    const unknown = signedWebhook({ ...webhookFor(flow.atSumsub, 'companyStructureChanged'), applicantId: 'demo0000000000000000000a' })
    const before = { reads: reads(), events: (await eventsOn('officer', flow.company.id)).length }
    expect(await handleSumsubWebhook(unknown, deps)).toEqual({ status: 503, body: { received: false, outcome: 'unknown_applicant' } })
    /* The key was given back: the retry is handled, not dropped as a duplicate. */
    expect(await handleSumsubWebhook(unknown, deps)).toEqual({ status: 503, body: { received: false, outcome: 'unknown_applicant' } })
    expect(reads()).toBe(before.reads)
    expect(await eventsOn('officer', flow.company.id)).toHaveLength(before.events)
  }, 20_000)

  it('asks for a retry when Sumsub cannot be read, then records the link on the retry', async () => {
    const flow = await companyWithOwner({ link: true })
    const delivery = signedWebhook(webhookFor(flow.atSumsub, 'companyStructureChanged'))
    fake.failNext('GET', APPLICANT_DATA, 503, 1)
    expect(await handleSumsubWebhook(delivery, deps)).toEqual({ status: 503, body: { received: false, outcome: 'failed' } })
    expect(await linkedEvents('officer', flow.company.id)).toHaveLength(0)
    expect(await handleSumsubWebhook(delivery, deps)).toEqual({ status: 200, body: { received: true, outcome: 'owners_reconciled' } })
    expect(await linkedEvents('officer', flow.company.id)).toHaveLength(1)
  }, 20_000)

  it('defers when the organisation has no officer to read the record, and the officer\'s run records it once; refuses a bad signature', async () => {
    const flow = await companyWithOwner({ link: true })
    const delivery = signedWebhook(webhookFor(flow.atSumsub, 'companyStructureChanged'))
    expect(await handleSumsubWebhook(delivery, { ...deps, ownerLinkReader: async () => undefined })).toEqual({ status: 200, body: { received: true, outcome: 'deferred_no_officer' } })
    expect(await handleSumsubWebhook(signedWebhook(webhookFor(flow.atSumsub, 'companyStructureChanged'), 'demo-other-secret'), deps)).toMatchObject({ status: 401 })
    expect(await linkedEvents('officer', flow.company.id)).toHaveLength(0)
    /* Webhook pass: the record is the pending reconcile. The officer's run (as "Screen again" and the daily job) records the link, once. */
    expect(await reconcileOwnerLinks(h.as('officer'))).toEqual({ recorded: 1, unreadable: 0 })
    expect(await reconcileOwnerLinks(h.as('officer'))).toEqual({ recorded: 0, unreadable: 0 })
    /* A replay of the deferred delivery, now with an officer, finds it recorded and writes nothing. */
    expect(await handleSumsubWebhook(delivery, { ...deps, seenStore: createMemorySeenStore() })).toEqual({ status: 200, body: { received: true, outcome: 'owners_reconciled' } })
    expect(await linkedEvents('officer', flow.company.id)).toHaveLength(1)
  }, 20_000)
})
