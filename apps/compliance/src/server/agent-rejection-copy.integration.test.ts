/**
 * What an agent sees when Sumsub rejects a party (webhook pass, critic
 * finding 7). Pinned word for word, through the real path: the party's link,
 * the Sumsub gateway against the fake Sumsub server, a signed
 * `applicantReviewed` webhook, then the agent's own use cases and the words
 * in messages/en/workspace.json.
 *
 * Sumsub's two kinds of rejection (https://docs.sumsub.com/docs/receive-and-interpret-results-via-api,
 * read 10 December 2026): with `RETRY` "applicants are allowed to resubmit
 * their documents, for example, by uploading an image of better quality";
 * `FINAL` "indicates a final rejection, for example, when the applicant is
 * considered to be a fraudster". So for a FINAL rejection the person cannot
 * try again, and the agent's words must not say they were asked to.
 *
 * The words say only what is true of both: the check did not confirm who the
 * person is, and their link still works and shows them what to do next (a
 * RETRY shows them how to try again; a FINAL tells them they need not, and to
 * carry on with the other steps). FINAL and RETRY read the same, so the agent
 * learns nothing more than before. A rejection carrying one of the screening
 * labels the app holds for the officer (core SUMSUB_SCREENING_REJECT_LABELS)
 * reads as a check not yet done. Whether agents should see even this is the
 * owner's question 229.
 */
import { createMemorySeenStore, createSlidingWindowRateLimiter, SUMSUB_SCREENING_REJECT_LABELS } from '@identlayer/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import api from '../messages/en/api.json'
import workspace from '../messages/en/workspace.json'
import { openApiDocument } from './api/openapi'
import { seededHarness, type Harness } from '../test/harness'
import { createSumsubIdentityGateway } from './gateways/identity-sumsub'
import { FAKE_SUMSUB_APP_TOKEN, FAKE_SUMSUB_SECRET_KEY, FAKE_SUMSUB_WEBHOOK_SECRET, signedWebhook, startFakeSumsub, webhookFor, type FakeApplicant, type FakeSumsub } from './gateways/testing/sumsub-fake'
import type { IdentityGateway } from './gateways/types'
import { addParty, createDeal, dealFileForAgent, giveLinkConsent, issuePartyLink, LINK_CONSENT_VERSION, linkFlowView, openPartyLink, partyForAgent, runIdentityCheck, type Ctx } from './usecases'
import { handleSumsubWebhook, SUMSUB_WEBHOOK_ACTOR, type SumsubWebhookDeps } from './webhooks/sumsub'

const consent = { textVersion: LINK_CONSENT_VERSION, agreed: true } as const
const ENV = {
  SUMSUB_APP_TOKEN: FAKE_SUMSUB_APP_TOKEN,
  SUMSUB_SECRET_KEY: FAKE_SUMSUB_SECRET_KEY,
  SUMSUB_LEVEL_INDIVIDUAL_STANDARD: 'demo-kyc-level',
  SUMSUB_LEVEL_COMPANY_STANDARD: 'demo-kyb-level',
} as unknown as NodeJS.ProcessEnv

/** Exactly what the agent reads for a rejected party, on the deal, the party page and the ring. */
export const AGENT_REJECTION_WORDS = {
  stage: 'Identity not confirmed',
  hint: 'Their identity check did not confirm who they are. Their link still works and shows them what to do next.',
  identity: 'Identity not confirmed',
  ring: 'Identity: Not confirmed',
} as const

/** Words the agent must never read about a rejection: the provider's answer, its kind and its labels. */
const NEVER = ['RED', 'FINAL', 'RETRY', 'FORGERY', 'HIGH_RISK', 'SANCTIONS', 'reject', 'Asked to try again', 'try again', ...SUMSUB_SCREENING_REJECT_LABELS]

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

/** A buyer who starts a check at Sumsub through their link, and Sumsub's answer, delivered as its signed webhook. */
async function rejected(name: string, rejectType: 'RETRY' | 'FINAL', labels: string[]) {
  const agent = h.as('agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: `Demo ${name} Court`, unit: '3', tenure: 'freehold', priceAed: 1_500_000 })
  const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: `Demo ${name} Buyer`, residenceCountry: 'AE', nationalityCountry: 'AE' })
  const { token } = await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })
  await giveLinkConsent(await open(token), consent)
  await runIdentityCheck(await open(token))
  const applicant = fake.byExternalUserId(party.id) as FakeApplicant
  fake.review(applicant.id, 'RED', rejectType, labels)
  const answer = await handleSumsubWebhook(signedWebhook(webhookFor(applicant, 'applicantReviewed', { reviewResult: { reviewAnswer: 'RED', reviewRejectType: rejectType } })), deps)
  expect(answer).toEqual({ status: 200, body: { received: true, outcome: 'applied' } })
  return { dealId: deal.id, partyId: party.id, token }
}

/** What the agent's screens render for one party, in the words of workspace.json. */
async function agentSees(dealId: string, partyId: string) {
  const agent = h.as('agent')
  const file = await dealFileForAgent(agent, { dealId })
  const onDeal = file.deal.parties.find((party) => party.partyId === partyId)
  const page = await partyForAgent(agent, { partyId })
  if (onDeal === undefined) throw new Error('The party is not on the deal')
  return {
    stage: workspace.stage[onDeal.stage],
    hint: workspace.stageHint[onDeal.stage],
    identity: workspace.party.identity[page.party.steps.identity],
    ring: `${workspace.step.identity}: ${workspace.stepState[onDeal.steps.identity]}`,
    waitingOn: onDeal.waitingOn,
    outstanding: page.outstanding,
    raw: JSON.stringify({ file, page }),
  }
}

describe('what an agent sees when Sumsub rejects a party', () => {
  it('a FINAL rejection: the words are true for a check that cannot be tried again, and name nothing of the answer', async () => {
    const final = await rejected('Final', 'FINAL', ['FORGERY'])
    const seen = await agentSees(final.dealId, final.partyId)
    expect({ stage: seen.stage, hint: seen.hint, identity: seen.identity, ring: seen.ring }).toEqual(AGENT_REJECTION_WORDS)
    expect(seen.waitingOn).toBe('party')
    for (const word of NEVER) expect(seen.raw, word).not.toContain(word)

    /* The hint is true: the link still opens, and it tells the person they need not try again and what comes next. */
    const view = await linkFlowView(await open(final.token))
    expect(view.identity.state).toBe('failed')
    expect(view.stepsDone).toContain('identity')
    expect(view.next).not.toBe('identity')
  }, 30_000)

  it('a RED rejection with a label outside the held screening labels reads the same as a FINAL one', async () => {
    expect(SUMSUB_SCREENING_REJECT_LABELS).not.toContain('HIGH_RISK')
    const retry = await rejected('High Risk', 'RETRY', ['HIGH_RISK'])
    const final = await rejected('Final Other', 'FINAL', ['FORGERY'])
    const one = await agentSees(retry.dealId, retry.partyId)
    const two = await agentSees(final.dealId, final.partyId)
    expect({ stage: one.stage, hint: one.hint, identity: one.identity, ring: one.ring }).toEqual(AGENT_REJECTION_WORDS)
    /* FINAL and RETRY cannot be told apart by the agent. */
    expect({ ...one, raw: undefined }).toEqual({ ...two, raw: undefined })
    for (const word of NEVER) expect(one.raw, word).not.toContain(word)
    /* The link holder of a RETRY is asked to try again; that is theirs to read, not the agent's. */
    expect((await linkFlowView(await open(retry.token))).identity.state).toBe('retry')
  }, 30_000)

  it('a rejection with a held screening label reads as a check not yet done', async () => {
    const held = await rejected('Held', 'FINAL', ['SANCTIONS'])
    const seen = await agentSees(held.dealId, held.partyId)
    expect({ stage: seen.stage, identity: seen.identity, ring: seen.ring }).toEqual({ stage: 'Completing steps', identity: 'Identity not checked yet', ring: 'Identity: To do' })
    for (const word of NEVER) expect(seen.raw, word).not.toContain(word)
  }, 30_000)

  /*
   * Review of the webhook pass: a held screening rejection must read exactly as a check still with
   * the provider, also when Sumsub gives a held label together with one that is not held (the gateway
   * holds the whole rejection when any label is held, core screeningRejectLabels). Otherwise the
   * agent could tell a screening finding from a check in progress.
   */
  it('a held rejection, alone or mixed with another label, reads exactly as a check still with the provider', async () => {
    const agent = h.as('agent')
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Pending Court', unit: '4', tenure: 'freehold', priceAed: 1_500_000 })
    const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Pending Buyer', residenceCountry: 'AE', nationalityCountry: 'AE' })
    const { token } = await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })
    await giveLinkConsent(await open(token), consent)
    await runIdentityCheck(await open(token))
    const pending = await agentSees(deal.id, party.id)
    const mixed = await rejected('Mixed', 'FINAL', ['FORGERY', 'SANCTIONS'])
    const held = await rejected('Held Alone', 'RETRY', ['PEP'])
    for (const seen of [await agentSees(mixed.dealId, mixed.partyId), await agentSees(held.dealId, held.partyId)]) {
      expect({ ...seen, raw: undefined }).toEqual({ ...pending, raw: undefined })
      for (const word of NEVER) expect(seen.raw, word).not.toContain(word)
    }
    expect((await linkFlowView(await open(mixed.token))).identity.state).toBe('pending')
  }, 30_000)

  /*
   * Review of the webhook pass: an agent's software reads the same stage through the API, as the
   * machine word `try_again` (openapi.ts, kept so no client breaks). For a FINAL rejection that word
   * alone says something false, so the reference and the OpenAPI document say what it means, in the
   * words the screens use, true of RETRY and FINAL alike.
   */
  it('the API reference says what try_again means, in the words the screens use', () => {
    const meaning = 'try_again means the identity check did not confirm who the party is. Their link still works and shows them what to do next.'
    expect(api.reference.statusWordsBody).toContain(meaning)
    expect(api.reference.fields.steps).toBe('Each check: done, open, try_again (identity not confirmed) or not_needed')
    const doc = openApiDocument('https://demo.identlayer.test') as { components: { schemas: Record<string, { properties: Record<string, { description?: string }> }> } }
    expect(doc.components.schemas['Party']?.properties['status']?.description).toContain(meaning)
    for (const word of ['asked to try again', 'FINAL', 'RETRY', 'RED']) expect(JSON.stringify(api.reference), word).not.toContain(word)
  })
})
