import { createHmac } from 'node:crypto'
import { createMemorySeenStore, type EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { addParty, createDeal, startVerification } from '../usecases'
import { handleSumsubWebhook, SUMSUB_WEBHOOK_ACTOR, type SumsubWebhookDeps } from './sumsub'

const SECRET = 'demo-webhook-secret'
const REALTY = DEMO_ORGS.realty.id

function signed(payload: unknown, secret = SECRET) {
  const rawBody = JSON.stringify(payload)
  return { rawBody, headers: { 'x-payload-digest': createHmac('sha256', secret).update(rawBody).digest('hex'), 'x-payload-digest-alg': 'HMAC_SHA256_HEX' } }
}

let h: Harness
let deps: SumsubWebhookDeps
let reference: string
let partyId: string

beforeEach(async () => {
  h = await seededHarness()
  const { deal } = await createDeal(h.as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Hook Court', unit: '9' })
  const { party } = await addParty(h.as('agent'), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Hook' })
  partyId = party.id
  await startVerification(h.as('agent'), { partyId })
  const [verification] = await h.host.store.verifications.list(REALTY, { partyId })
  reference = verification?.providerReference ?? ''
  deps = {
    secretKey: SECRET,
    seenStore: createMemorySeenStore(),
    system: h.system,
    contextFor: async (orgId) => h.asSystem(orgId, SUMSUB_WEBHOOK_ACTOR),
    refuseTestEvents: false,
  }
})

const passed = async () =>
  ((await h.as('officer').store.events.list(h.as('officer').caller as never, REALTY, { subjectId: partyId })) as EventRecord[]).filter((event) => event.kind === 'verification.passed')

describe('sumsub webhook', () => {
  it('answers 503 when the secret is not set, so nothing is accepted unsigned', async () => {
    const answer = await handleSumsubWebhook(signed({ type: 'applicantReviewed', applicantId: reference }), { ...deps, secretKey: undefined })
    expect(answer).toEqual({ status: 503, body: { received: false, outcome: 'not_configured' } })
    expect(await passed()).toHaveLength(0)
  })

  it('rejects a wrong or missing signature and changes nothing', async () => {
    const wrong = await handleSumsubWebhook(signed({ type: 'applicantReviewed', applicantId: reference }, 'other-secret'), deps)
    expect(wrong.status).toBe(401)
    const none = await handleSumsubWebhook({ rawBody: '{}', headers: {} }, deps)
    expect(none.status).toBe(401)
    expect(await passed()).toHaveLength(0)
  })

  it('fetches the result from the provider and stores it once, however often the webhook arrives', async () => {
    const delivery = signed({ type: 'applicantReviewed', applicantId: reference, reviewResult: { reviewAnswer: 'RED' } })
    expect(await handleSumsubWebhook(delivery, deps)).toEqual({ status: 200, body: { received: true, outcome: 'applied' } })
    expect(await handleSumsubWebhook(delivery, deps)).toEqual({ status: 200, body: { received: true, outcome: 'duplicate' } })
    /* The same event with different bytes is handled again, and the use-case writes nothing new. */
    const again = signed({ applicantId: reference, type: 'applicantReviewed' })
    expect((await handleSumsubWebhook(again, deps)).body.outcome).toBe('applied')
    const events = await passed()
    /* The body said RED. The stored answer is what the provider's API said: the body is never trusted. */
    expect(events).toHaveLength(1)
    expect(events[0]?.actor).toBe(`system:${SUMSUB_WEBHOOK_ACTOR}`)
  })

  it('asks for a retry with 503, never 401, 403 or 404, when the applicant is unknown or our side fails', async () => {
    const unknown = await handleSumsubWebhook(signed({ type: 'applicantReviewed', applicantId: 'DEMO-UNKNOWN' }), deps)
    expect(unknown).toEqual({ status: 503, body: { received: false, outcome: 'unknown_applicant' } })
    const delivery = signed({ type: 'applicantReviewed', applicantId: reference })
    const failing = await handleSumsubWebhook(delivery, { ...deps, contextFor: async () => { throw new Error('down') } })
    expect(failing).toEqual({ status: 503, body: { received: false, outcome: 'failed' } })
    /* The delivery was given back, so the retry is handled. */
    expect((await handleSumsubWebhook(delivery, deps)).body.outcome).toBe('applied')
  })

  it('ignores test and sandbox events where they must not change records', async () => {
    const answer = await handleSumsubWebhook(signed({ type: 'applicantReviewed', applicantId: reference, sandboxMode: true }), { ...deps, refuseTestEvents: true })
    expect(answer).toEqual({ status: 200, body: { received: true, outcome: 'ignored_test_event' } })
    expect(await passed()).toHaveLength(0)
  })
})

describe('sumsub webhook: signature algorithms and monitoring', () => {
  const sha1 = (payload: unknown) => {
    const rawBody = JSON.stringify(payload)
    return { rawBody, headers: { 'x-payload-digest': createHmac('sha1', SECRET).update(rawBody).digest('hex'), 'x-payload-digest-alg': 'HMAC_SHA1_HEX' } }
  }

  it('refuses the legacy SHA-1 digest unless it is switched on', async () => {
    expect((await handleSumsubWebhook(sha1({ type: 'applicantReviewed', applicantId: reference }), deps)).status).toBe(401)
    expect((await handleSumsubWebhook(sha1({ type: 'applicantReviewed', applicantId: reference }), { ...deps, allowLegacySha1: true })).body.outcome).toBe('applied')
  })

  it('accepts a SHA-512 digest', async () => {
    const rawBody = JSON.stringify({ type: 'applicantReviewed', applicantId: reference })
    const headers = { 'x-payload-digest': createHmac('sha512', SECRET).update(rawBody).digest('hex'), 'x-payload-digest-alg': 'HMAC_SHA512_HEX' }
    expect((await handleSumsubWebhook({ rawBody, headers }, deps)).body.outcome).toBe('applied')
  })

  it('reads the provider screening again after a review or an ongoing monitoring webhook, and not after others', async () => {
    const officerKinds = async () => ((await h.as('officer').store.events.list(h.as('officer').caller as never, REALTY, { subjectId: partyId })) as EventRecord[]).map((event) => event.kind)
    await handleSumsubWebhook(signed({ type: 'applicantCreated', applicantId: reference }), deps)
    expect(await officerKinds()).not.toContain('screening.provider_refreshed')
    await handleSumsubWebhook(signed({ type: 'applicantPending', applicantId: reference, reviewMode: 'ongoingAml' }), deps)
    expect((await officerKinds()).filter((kind) => kind === 'screening.provider_refreshed')).toHaveLength(1)
    /* Same answer to Sumsub whatever the screening found. */
    expect((await handleSumsubWebhook(signed({ type: 'applicantOnHold', applicantId: reference }), deps)).body).toEqual({ received: true, outcome: 'applied' })
  })
})
