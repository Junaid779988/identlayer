/**
 * The identity provider actions through the desk, on their success path
 * (desk pass, 10 December 2026): copying documents from the provider, reading
 * a copy and trying an owner link again, by the managed officer named for
 * Demo Estates, against the fake Sumsub at the HTTP boundary
 * (src/server/gateways/testing/sumsub-fake.ts, built from Sumsub's documented
 * shapes; see sumsub-screens.integration.test.ts for the console's own run).
 * Before, only the gates and refusals were tested, as the in-memory provider
 * supports neither a copy nor an owner link.
 */
import { createSlidingWindowRateLimiter, sha256Hex, type EventRecord } from '@identlayer/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import { createSumsubIdentityGateway } from './gateways/identity-sumsub'
import { FAKE_SUMSUB_APP_TOKEN, FAKE_SUMSUB_SECRET_KEY, startFakeSumsub, type FakeApplicant, type FakeSumsub } from './gateways/testing/sumsub-fake'
import type { IdentityGateway } from './gateways/types'
import { DEMO_ORGS } from './personas'
import {
  addParty,
  createDeal,
  declareOwner,
  deskConsole,
  deskCopyProviderDocuments,
  deskProviderDocument,
  deskRetryOwnerLinks,
  giveLinkConsent,
  issuePartyLink,
  LINK_CONSENT_VERSION,
  openPartyLink,
  providerViewForOfficer,
  recordPayment,
  runIdentityCheck,
  type Ctx,
} from './usecases'
import { OWNER_LINK_ATTEMPTS } from './usecases/_providerOwners'

const DESK = DEMO_ORGS.desk.id
const ESTATES = DEMO_ORGS.estates.id
const FATIMA = 'user-demo-managed-officer'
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

beforeEach(async () => {
  h = await seededHarness()
  fake = await startFakeSumsub()
  ;(h.gateways as unknown as { identity: IdentityGateway }).identity = createSumsubIdentityGateway({ env: ENV, fetch: fake.fetch })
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

async function eventsOf(orgId: string): Promise<EventRecord[]> {
  return (await h.host.store.events.list({ userId: FATIMA, orgId: DESK, role: 'officer', orgType: 'managed_service' }, orgId)) as EventRecord[]
}

const inEstates = () => h.as('managed-officer', ESTATES)

/** A company buyer at Demo Estates with one owner, each with an applicant at the fake Sumsub, made by the brokerage's own agent. */
async function companyWithOwner() {
  const agent = h.asUser('user-demo-estates-agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Desk Screens Court', unit: '9', tenure: 'freehold', priceAed: 2_000_000 })
  const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Desk Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
  await giveLinkConsent(await open(token), consent)
  await runIdentityCheck(await open(token))
  const added = await declareOwner(await open(token), { parentPartyId: company.id, type: 'person', displayName: 'Demo Desk Owner', ownershipPercent: 100 })
  const ownerToken = added.ownerLink?.url.split('/l/')[1] ?? ''
  return { deal, company, owner: { partyId: added.ownerPartyId, token: ownerToken } }
}

describe('the identity provider actions through the desk: success', () => {
  it('copies the documents for a report, reads the copy, and writes both records, the desk line naming the party only', async () => {
    const flow = await companyWithOwner()
    await giveLinkConsent(await open(flow.owner.token), consent)
    await runIdentityCheck(await open(flow.owner.token))
    const owner = fake.byExternalUserId(flow.owner.partyId) as FakeApplicant
    const front = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7])
    owner.images.push({ id: '393800901', idDocType: 'ID_CARD', idDocSubType: 'FRONT_SIDE', country: 'ARE', contentType: 'image/jpeg', bytes: front })
    await recordPayment(h.asUser('user-demo-estates-agent'), { dealId: flow.deal.id, payerPartyId: flow.company.id, method: 'cash', amountAed: 60_000, paidOn: '2026-12-09' })

    const view = await providerViewForOfficer(inEstates(), { partyId: owner.externalUserId })
    expect(view.copyFor.map((item) => item.type)).toEqual(['REAR'])
    const reportId = view.copyFor[0]?.reportId ?? ''
    const deskBefore = (await eventsOf(DESK)).length

    expect(await deskCopyProviderDocuments(inEstates(), { partyId: owner.externalUserId, reportId })).toEqual({ copied: 1, missing: [] })
    const after = await providerViewForOfficer(inEstates(), { partyId: owner.externalUserId })
    expect(after.documents).toEqual([expect.objectContaining({ sha256: sha256Hex(front), idDocType: 'ID_CARD', reportId, intact: true })])
    const client = await eventsOf(ESTATES)
    expect(client.filter((event) => event.kind === 'document.copied_from_provider').map((event) => [event.subjectId, event.actor, event.officerOnly])).toEqual([[owner.externalUserId, FATIMA, true]])

    const opened = await deskProviderDocument(inEstates(), { partyId: owner.externalUserId, sha256: sha256Hex(front) })
    expect([...opened.bytes]).toEqual([...front])
    expect(opened.contentType).toBe('image/jpeg')

    const desk = (await eventsOf(DESK)).slice(deskBefore)
    expect(desk.map((event) => [event.kind, event.subjectId, event.actor, event.officerOnly])).toEqual([
      ['desk.provider_documents_copied', ESTATES, FATIMA, true],
      ['desk.provider_document_read', ESTATES, FATIMA, true],
    ])
    /* Both are report lines: the named officer sees them in the desk activity. */
    expect((await deskConsole(inEstates())).activity.slice(0, 2).map((line) => line.action)).toEqual(['provider_document_read', 'provider_documents_copied'])
    /* The desk's line holds no report id and no document: the subject is the party. */
    expect(desk.every((event) => !JSON.stringify(event).includes(reportId) && !JSON.stringify(event).includes(sha256Hex(front)))).toBe(true)
  })

  it('tries an owner link again that the provider refused every time, links it once, and records it on both records', async () => {
    const flow = await companyWithOwner()
    fake.failNext('POST', BENEFICIARIES, 503, OWNER_LINK_ATTEMPTS)
    await giveLinkConsent(await open(flow.owner.token), consent)
    await runIdentityCheck(await open(flow.owner.token))
    const company = fake.byExternalUserId(flow.company.id) as FakeApplicant
    expect(company.beneficiaries).toHaveLength(0)
    const deskBefore = (await eventsOf(DESK)).length

    expect(await deskRetryOwnerLinks(inEstates(), { partyId: flow.company.id })).toEqual({ linked: 1, failed: 0 })
    expect(company.beneficiaries).toHaveLength(1)
    const client = await eventsOf(ESTATES)
    expect(client.filter((event) => event.kind === 'verification.owner_linked' && event.actor === FATIMA)).toHaveLength(1)
    const desk = (await eventsOf(DESK)).slice(deskBefore)
    expect(desk.map((event) => [event.kind, event.subjectId, event.actor])).toEqual([['desk.owner_links_retried', ESTATES, FATIMA]])

    /* Asked again: the provider already holds the owner, so nothing is sent twice. */
    const posts = () => fake.requests.filter((request) => request.method === 'POST' && BENEFICIARIES.test(request.path)).length
    const sent = posts()
    expect(await deskRetryOwnerLinks(inEstates(), { partyId: flow.company.id })).toEqual({ linked: 1, failed: 0 })
    expect(posts()).toBe(sent)
    expect(company.beneficiaries).toHaveLength(1)
  }, 20_000)
})
