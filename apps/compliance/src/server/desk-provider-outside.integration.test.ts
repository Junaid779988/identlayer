/**
 * Work through the desk that calls the identity provider never calls it with
 * a transaction open (parity pass, 10 December 2026). Before, throughDesk
 * wrapped the whole use-case in ctx.system.atomically, so a copy of the
 * provider's documents, a screening and an owner link retry each held the
 * client's and the desk's writes (in supabase mode a database transaction)
 * open for as long as the provider took.
 *
 * Each test counts the open transactions at the moment the provider is
 * called, then makes the write after the provider's answer fail, and asks
 * again: nothing is left half written, and asking again does not double
 * anything. Against the fake Sumsub at the HTTP boundary
 * (src/server/gateways/testing/sumsub-fake.ts), as desk-provider.integration.test.ts.
 */
import { createSlidingWindowRateLimiter, sha256Hex, type EventRecord, type Store } from '@identlayer/core'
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
  deskCopyProviderDocuments,
  deskRetryOwnerLinks,
  deskRunScreening,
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
/** Transactions open right now, through the system port every context here shares. */
let open = 0
/** The open transactions at each call to the provider, from the moment `watching` is set. */
let seen: number[] = []
let watching = false

beforeEach(async () => {
  h = await seededHarness()
  fake = await startFakeSumsub()
  const atomically = h.system.atomically.bind(h.system)
  h.system.atomically = async <T,>(fn: () => Promise<T>): Promise<T> => {
    open += 1
    try {
      return await atomically(fn)
    } finally {
      open -= 1
    }
  }
  open = 0
  seen = []
  watching = false
  const fetchWatched: FakeSumsub['fetch'] = (...args) => {
    if (watching) seen.push(open)
    return fake.fetch(...args)
  }
  ;(h.gateways as unknown as { identity: IdentityGateway }).identity = createSumsubIdentityGateway({ env: ENV, fetch: fetchWatched })
})

afterEach(async () => {
  await fake.close()
})

async function openLink(token: string): Promise<Ctx> {
  const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'test' })
  if (!opened.ok) throw new Error(opened.reason)
  return h.viaLink(opened.actor)
}

async function eventsOf(orgId: string): Promise<EventRecord[]> {
  return (await h.host.store.events.list({ userId: FATIMA, orgId: DESK, role: 'officer', orgType: 'managed_service' }, orgId)) as EventRecord[]
}

const inEstates = () => h.as('managed-officer', ESTATES)

/** The managed officer in the Demo Estates console, with every event refused that `refuse` picks. */
function refusing(ctx: Ctx, refuse: (orgId: string, kind: string) => boolean): Ctx {
  const store: Store = {
    ...ctx.store,
    events: {
      ...ctx.store.events,
      append: async (orgId, event) => (refuse(orgId, event.kind) ? Promise.reject(new Error('Demo fault after the provider answered')) : ctx.store.events.append(orgId, event)),
    },
  }
  /* Since the owner links pass every owner link is written through SystemPort.recordOwnerLink: refused there too. */
  const system: Ctx['system'] = {
    ...ctx.system,
    recordOwnerLink: async (orgId, companyId, event) =>
      refuse(orgId, 'verification.owner_linked') ? Promise.reject(new Error('Demo fault after the provider answered')) : ctx.system.recordOwnerLink(orgId, companyId, event),
  }
  return { ...ctx, store, system }
}

/** A company buyer at Demo Estates with one owner, each with an applicant at the fake Sumsub. */
async function companyWithOwner() {
  const agent = h.asUser('user-demo-estates-agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Parity Court', unit: '11', tenure: 'freehold', priceAed: 2_000_000 })
  const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Parity Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
  await giveLinkConsent(await openLink(token), consent)
  await runIdentityCheck(await openLink(token))
  const added = await declareOwner(await openLink(token), { parentPartyId: company.id, type: 'person', displayName: 'Demo Parity Owner', ownershipPercent: 100 })
  const ownerToken = added.ownerLink?.url.split('/l/')[1] ?? ''
  return { deal, company, owner: { partyId: added.ownerPartyId, token: ownerToken } }
}

describe('the identity provider is called outside any transaction through the desk', () => {
  it('copies documents: a failure after the provider answered leaves neither record, and asking again copies once', async () => {
    const flow = await companyWithOwner()
    await giveLinkConsent(await openLink(flow.owner.token), consent)
    await runIdentityCheck(await openLink(flow.owner.token))
    const owner = fake.byExternalUserId(flow.owner.partyId) as FakeApplicant
    const front = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
    owner.images.push({ id: '393800902', idDocType: 'ID_CARD', idDocSubType: 'FRONT_SIDE', country: 'ARE', contentType: 'image/jpeg', bytes: front })
    await recordPayment(h.asUser('user-demo-estates-agent'), { dealId: flow.deal.id, payerPartyId: flow.company.id, method: 'cash', amountAed: 60_000, paidOn: '2026-12-09' })
    const reportId = (await providerViewForOfficer(inEstates(), { partyId: owner.externalUserId })).copyFor[0]?.reportId ?? ''
    const copies = async () => (await eventsOf(ESTATES)).filter((event) => event.kind === 'document.copied_from_provider')
    const deskLines = async () => (await eventsOf(DESK)).filter((event) => event.kind === 'desk.provider_documents_copied')

    /* The desk's line fails after the provider has answered. Review of the robustness pass: the copies are held until the desk's line is written, so no stored file is left with no event. */
    const stored = () => (h.gateways.storage as unknown as { paths(): string[] }).paths().sort()
    const pathsBefore = stored()
    watching = true
    await expect(deskCopyProviderDocuments(refusing(inEstates(), (orgId) => orgId === DESK), { partyId: owner.externalUserId, reportId })).rejects.toThrow('Demo fault after the provider answered')
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((depth) => depth === 0)).toBe(true)
    expect(await copies()).toHaveLength(0)
    expect(await deskLines()).toHaveLength(0)
    expect(stored()).toEqual(pathsBefore)
    expect((await providerViewForOfficer(inEstates(), { partyId: owner.externalUserId })).documents).toEqual([])
    expect((await h.host.store.events.verify(ESTATES)).ok).toBe(true)

    /* Asked again: the provider is asked again, the copy lands at the same path, and each record holds it once. */
    const calls = seen.length
    seen = []
    expect(await deskCopyProviderDocuments(inEstates(), { partyId: owner.externalUserId, reportId })).toEqual({ copied: 1, missing: [] })
    expect(seen.length).toBe(calls)
    expect(seen.every((depth) => depth === 0)).toBe(true)
    expect(await copies()).toHaveLength(1)
    expect(await deskLines()).toHaveLength(1)
    const view = await providerViewForOfficer(inEstates(), { partyId: owner.externalUserId })
    expect(view.documents).toEqual([expect.objectContaining({ sha256: sha256Hex(front), intact: true })])
  })

  it('screens a party: a failure after the provider answered leaves no screening and no desk line, and asking again screens once', async () => {
    const flow = await companyWithOwner()
    const partyId = flow.company.id
    const screenings = async () => (await h.host.store.screenings.list(ESTATES, { partyId })).length
    const runs = async () => (await eventsOf(ESTATES)).filter((event) => event.kind === 'screening.run' && event.actor === FATIMA).length
    const deskLines = async () => (await eventsOf(DESK)).filter((event) => event.kind === 'desk.party_screened').length
    const before = { screenings: await screenings(), runs: await runs(), desk: await deskLines() }

    watching = true
    await expect(deskRunScreening(refusing(inEstates(), (orgId) => orgId === DESK), { partyId })).rejects.toThrow('Demo fault after the provider answered')
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((depth) => depth === 0)).toBe(true)
    expect({ screenings: await screenings(), runs: await runs(), desk: await deskLines() }).toEqual(before)

    seen = []
    await deskRunScreening(inEstates(), { partyId })
    expect(seen.every((depth) => depth === 0)).toBe(true)
    expect(await runs()).toBe(before.runs + 1)
    expect(await deskLines()).toBe(before.desk + 1)
    expect(await screenings()).toBeGreaterThan(before.screenings)
  })

  it('tries an owner link again: the desk line is written before the provider is called, and a failure after the link is made never links twice', async () => {
    const flow = await companyWithOwner()
    fake.failNext('POST', BENEFICIARIES, 503, OWNER_LINK_ATTEMPTS)
    await giveLinkConsent(await openLink(flow.owner.token), consent)
    await runIdentityCheck(await openLink(flow.owner.token))
    const company = fake.byExternalUserId(flow.company.id) as FakeApplicant
    expect(company.beneficiaries).toHaveLength(0)
    const posts = () => fake.requests.filter((request) => request.method === 'POST' && BENEFICIARIES.test(request.path)).length
    const deskLines = async () => (await eventsOf(DESK)).filter((event) => event.kind === 'desk.owner_links_retried').length

    /* The desk's record refuses its line: the provider is never called and the client's record is untouched. */
    const sentBefore = posts()
    const clientBefore = (await eventsOf(ESTATES)).length
    watching = true
    await expect(deskRetryOwnerLinks(refusing(inEstates(), (orgId) => orgId === DESK), { partyId: flow.company.id })).rejects.toThrow('Demo fault after the provider answered')
    expect(seen).toEqual([])
    expect(posts()).toBe(sentBefore)
    expect((await eventsOf(ESTATES)).length).toBe(clientBefore)
    expect(await deskLines()).toBe(0)

    /*
     * The provider makes the link, then the client's record of it fails. The
     * retry loop reads the failure as worth trying again, finds the owner
     * already at the provider, fails to record that too, and records the try
     * as failed: the officer's screen offers "try again".
     */
    expect(await deskRetryOwnerLinks(refusing(inEstates(), (orgId, kind) => orgId === ESTATES && kind === 'verification.owner_linked'), { partyId: flow.company.id })).toEqual({ linked: 0, failed: 1 })
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((depth) => depth === 0)).toBe(true)
    expect(company.beneficiaries).toHaveLength(1)
    expect(await deskLines()).toBe(1)

    /* Asked again: the provider already holds the owner, so nothing is sent twice, and the client's record now says it is linked. */
    const sent = posts()
    expect(await deskRetryOwnerLinks(inEstates(), { partyId: flow.company.id })).toEqual({ linked: 1, failed: 0 })
    expect(posts()).toBe(sent)
    expect(company.beneficiaries).toHaveLength(1)
    expect((await eventsOf(ESTATES)).filter((event) => event.kind === 'verification.owner_linked' && event.actor === FATIMA)).toHaveLength(1)
    expect(await deskLines()).toBe(2)
  }, 20_000)
})
