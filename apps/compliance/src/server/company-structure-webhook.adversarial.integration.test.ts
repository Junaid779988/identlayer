/**
 * Review of the sumsub pass, 10 December 2026: attacks on the
 * `companyStructureChanged` webhook (https://docs.sumsub.com/docs/user-verification-webhooks,
 * read 10 December 2026: "Direct API call: beneficiary is added to the
 * company applicant using the corresponding API method" triggers it, and
 * "Consecutive add, remove, or unlink operations each produce a separate
 * webhook").
 *
 * Our own link call is one of the triggers, so the webhook can arrive while
 * the person whose check made the link is still writing its event. Two
 * deliveries with different bytes can arrive at once. Neither may leave the
 * record with two events for one link.
 */
import { createMemorySeenStore, createSlidingWindowRateLimiter, type EventRecord } from '@identlayer/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import { createSumsubIdentityGateway } from './gateways/identity-sumsub'
import { FAKE_SUMSUB_APP_TOKEN, FAKE_SUMSUB_SECRET_KEY, FAKE_SUMSUB_WEBHOOK_SECRET, signedWebhook, startFakeSumsub, webhookFor, type FakeApplicant, type FakeSumsub } from './gateways/testing/sumsub-fake'
import type { IdentityGateway } from './gateways/types'
import { DEMO_ORGS } from './personas'
import { addParty, createDeal, declareOwner, giveLinkConsent, issuePartyLink, LINK_CONSENT_VERSION, openPartyLink, runIdentityCheck, type Ctx } from './usecases'
import { handleSumsubWebhook, SUMSUB_WEBHOOK_ACTOR, type SumsubWebhookAnswer, type SumsubWebhookDeps } from './webhooks/sumsub'

const REALTY = DEMO_ORGS.realty.id
const officer = { userId: 'user-demo-officer', orgId: REALTY, role: 'officer' as const, orgType: 'brokerage' as const }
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
  ;(h.gateways as unknown as { identity: IdentityGateway }).identity = createSumsubIdentityGateway({ env: ENV, fetch: fake.fetch })
  deps = {
    secretKey: FAKE_SUMSUB_WEBHOOK_SECRET,
    seenStore: createMemorySeenStore(),
    system: h.system,
    contextFor: async (orgId) => h.asSystem(orgId, SUMSUB_WEBHOOK_ACTOR),
    refuseTestEvents: false,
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

async function linkedEvents(as: 'officer' | 'agent', partyId: string): Promise<EventRecord[]> {
  const ctx = h.as(as)
  return ((await ctx.store.events.list(ctx.caller as never, REALTY, { subjectId: partyId })) as EventRecord[]).filter((event) => event.kind === 'verification.owner_linked')
}

/** A company buyer with a check at Sumsub and a declared owner who has not started theirs. */
async function companyAndOwner() {
  const agent = h.as('agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Race Court', unit: '7', tenure: 'freehold', priceAed: 2_000_000 })
  const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Race Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
  await giveLinkConsent(await open(token), consent)
  await runIdentityCheck(await open(token))
  const added = await declareOwner(await open(token), { parentPartyId: company.id, type: 'person', displayName: 'Demo Race Owner', ownershipPercent: 100 })
  const ownerToken = added.ownerLink?.url.split('/l/')[1] ?? ''
  await giveLinkConsent(await open(ownerToken), consent)
  return { company, ownerToken, ownerPartyId: added.ownerPartyId, atSumsub: fake.byExternalUserId(company.id) as FakeApplicant }
}

describe('the companyStructureChanged webhook under races', () => {
  it('records one event when the webhook for our own link arrives before the link holder writes theirs', async () => {
    const flow = await companyAndOwner()
    const identity = h.gateways.identity
    const answers: SumsubWebhookAnswer[] = []
    /* Sumsub answers the link call, and its webhook for that change is handled before our own write. */
    const racing = {
      ...identity,
      linkOwner: async (input: Parameters<NonNullable<IdentityGateway['linkOwner']>>[0]) => {
        const made = await (identity.linkOwner as NonNullable<IdentityGateway['linkOwner']>).call(identity, input)
        answers.push(await handleSumsubWebhook(signedWebhook(webhookFor(flow.atSumsub, 'companyStructureChanged')), deps))
        return made
      },
    } as IdentityGateway
    ;(h.gateways as unknown as { identity: IdentityGateway }).identity = racing
    await runIdentityCheck(await open(flow.ownerToken))
    ;(h.gateways as unknown as { identity: IdentityGateway }).identity = identity

    expect(answers.map((answer) => answer.body.outcome)).toEqual(['owners_reconciled'])
    expect(flow.atSumsub.beneficiaries).toHaveLength(1)
    expect(await linkedEvents('officer', flow.company.id)).toHaveLength(1)
    expect((await h.host.store.events.verify(REALTY)).ok).toBe(true)
  }, 20_000)

  it('records one event when two different deliveries for the same change arrive at once', async () => {
    const flow = await companyAndOwner()
    const identity = h.gateways.identity
    /* The owner's start cannot link, so only a dashboard change makes the link. */
    ;(h.gateways as unknown as { identity: IdentityGateway }).identity = { ...identity, linkOwner: async () => Promise.reject(Object.assign(new Error('Demo refusal'), { status: 400 })) } as IdentityGateway
    await runIdentityCheck(await open(flow.ownerToken))
    ;(h.gateways as unknown as { identity: IdentityGateway }).identity = identity
    const owner = fake.byExternalUserId(flow.ownerPartyId) as FakeApplicant
    const first = fake.addBeneficiary(flow.atSumsub.id, owner.id)
    const second = { ...first, correlationId: 'req-demo-second' }
    const answers = await Promise.all([handleSumsubWebhook(signedWebhook(first), deps), handleSumsubWebhook(signedWebhook(second), deps)])
    expect(answers.map((answer) => answer.body.outcome)).toEqual(['owners_reconciled', 'owners_reconciled'])
    expect(await linkedEvents('officer', flow.company.id)).toHaveLength(1)
    expect(await linkedEvents('agent', flow.company.id)).toHaveLength(0)
  }, 20_000)

  it('writes nothing for an individual applicant named in a companyStructureChanged body', async () => {
    const flow = await companyAndOwner()
    await runIdentityCheck(await open(flow.ownerToken))
    const owner = fake.byExternalUserId(flow.ownerPartyId) as FakeApplicant
    const before = (await linkedEvents('officer', flow.company.id)).length
    const answer = await handleSumsubWebhook(signedWebhook(webhookFor(owner, 'companyStructureChanged')), deps)
    expect(answer.status).toBe(200)
    expect(await linkedEvents('officer', flow.company.id)).toHaveLength(before)
  }, 20_000)
})
