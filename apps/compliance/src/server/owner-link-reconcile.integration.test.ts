/**
 * Robustness pass, 10 December 2026: Sumsub makes an owner link and writing
 * the company's `verification.owner_linked` event then fails. The record must
 * show the link once the event can be written: on the officer's retry, on
 * the next daily re-screening job and on the monitoring screen's "Screen
 * again", by reading the company's beneficiaries from Sumsub (linkedOwners,
 * GET /resources/applicants/{applicantId}/one,
 * https://docs.sumsub.com/reference/get-applicant-data), never linking twice
 * and never recording one link twice.
 *
 * Against the fake Sumsub at the HTTP boundary
 * (src/server/gateways/testing/sumsub-fake.ts), as sumsub-screens.integration.test.ts.
 */
import { createSlidingWindowRateLimiter, type EventRecord, type Store } from '@identlayer/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, TEST_BASE_URL, type Harness } from '../test/harness'
import { createSumsubIdentityGateway } from './gateways/identity-sumsub'
import { FAKE_SUMSUB_APP_TOKEN, FAKE_SUMSUB_SECRET_KEY, startFakeSumsub, type FakeApplicant, type FakeSumsub } from './gateways/testing/sumsub-fake'
import type { IdentityGateway } from './gateways/types'
import { createMemoryJobLedger, type JobLedger } from './jobs/ledger'
import { createMemoryListSnapshots, PURGE_OFF, runJob, type JobDeps } from './jobs/run'
import { DEMO_ORGS } from './personas'
import {
  addParty,
  createDeal,
  declareOwner,
  giveLinkConsent,
  issuePartyLink,
  LINK_CONSENT_VERSION,
  openPartyLink,
  providerViewForOfficer,
  retryOwnerLinks,
  runIdentityCheck,
  screenAgainFromMonitoring,
  type Ctx,
} from './usecases'
import { OWNER_LINK_ATTEMPTS, reconcileOwnerLinks } from './usecases/_providerOwners'

const REALTY = DEMO_ORGS.realty.id
const DAY = 24 * 60 * 60 * 1000
/** A system run reads the record's events as the organisation's officer, as the job does. */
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
let ledger: JobLedger

beforeEach(async () => {
  h = await seededHarness()
  fake = await startFakeSumsub()
  ledger = createMemoryJobLedger()
  ;(h.gateways as unknown as { identity: IdentityGateway }).identity = createSumsubIdentityGateway({ env: ENV, fetch: fake.fetch })
})

afterEach(async () => {
  await fake.close()
})

function deps(now: Date): JobDeps {
  h.now = now
  h.host.setNow(now)
  return {
    store: h.host.store,
    gateways: h.gateways,
    system: h.system,
    baseUrl: TEST_BASE_URL,
    now,
    ledger,
    purge: PURGE_OFF,
    listSources: [],
    listSnapshots: createMemoryListSnapshots(),
    addressOf: async (userId) => `${userId}@demo.identlayer.invalid`,
  }
}

/** As the job calls it: a system context, and the officer reading through the bare store (JobDeps.store). */
const asJob = (): Ctx => h.asSystem(REALTY, 'jobs.rescreen')
const reader = () => ({ caller: officer, store: h.host.store })

async function open(token: string): Promise<Ctx> {
  const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'test' })
  if (!opened.ok) throw new Error(opened.reason)
  return h.viaLink(opened.actor)
}

/** The context with every `verification.owner_linked` event refused, as a store that fails right after Sumsub answered. */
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

async function eventsOn(partyId: string): Promise<EventRecord[]> {
  const ctx = h.as('officer')
  return (await ctx.store.events.list(ctx.caller as never, REALTY, { subjectId: partyId })) as EventRecord[]
}
const linkedEvents = async (partyId: string) => (await eventsOn(partyId)).filter((event) => event.kind === 'verification.owner_linked')
const posts = () => fake.requests.filter((request) => request.method === 'POST' && BENEFICIARIES.test(request.path)).length
const reads = () => fake.requests.filter((request) => request.method === 'GET' && APPLICANT_DATA.test(request.path)).length
const noWait = { wait: async () => undefined }

/**
 * A company buyer whose check has started, and its owner, whose start makes
 * the link at Sumsub while every write of "owner linked" fails.
 */
async function linkedButNotRecorded() {
  const agent = h.as('agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Robust Court', unit: '3', tenure: 'freehold', priceAed: 2_000_000 })
  const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Robust Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
  await giveLinkConsent(await open(token), consent)
  await runIdentityCheck(await open(token))
  const added = await declareOwner(await open(token), { parentPartyId: company.id, type: 'person', displayName: 'Demo Robust Owner', ownershipPercent: 100 })
  const ownerToken = added.ownerLink?.url.split('/l/')[1] ?? ''
  await giveLinkConsent(await open(ownerToken), consent)
  await runIdentityCheck(refusingLinked(await open(ownerToken)))
  const atSumsub = fake.byExternalUserId(company.id) as FakeApplicant
  return { company, ownerPartyId: added.ownerPartyId, atSumsub }
}

describe('an owner link Sumsub made but the record could not write', () => {
  it('shows the link as failed until the next job run, which records it once without linking again', async () => {
    const flow = await linkedButNotRecorded()
    /* Sumsub holds the link; the record says it failed after its tries. */
    expect(flow.atSumsub.beneficiaries).toHaveLength(1)
    expect(posts()).toBe(1)
    expect(await linkedEvents(flow.company.id)).toHaveLength(0)
    const before = await providerViewForOfficer(h.as('officer'), { partyId: flow.company.id })
    expect(before.timeline[0]?.kind).toBe('verification.owner_link_failed')
    expect(before.timeline.filter((line) => line.kind === 'verification.owner_link_retried')).toHaveLength(OWNER_LINK_ATTEMPTS - 1)

    /* The next day's re-screening job reads Sumsub and records the link. */
    const run = await runJob('rescreen', deps(new Date(h.now.getTime() + DAY)))
    expect(run.status).toBe('finished')
    expect(run.counts).toMatchObject({ ownerLinksRecorded: 1, ownerLinksUnreadable: 0 })
    expect(posts()).toBe(1)
    const linked = await linkedEvents(flow.company.id)
    expect(linked).toHaveLength(1)
    /* Officer-only since the gaps pass, as the companyStructureChanged webhook writes it. */
    expect(linked[0]).toMatchObject({ actor: 'system:jobs.rescreen', summary: 'Owner link found at the identity provider and recorded', officerOnly: true })
    const after = await providerViewForOfficer(h.as('officer'), { partyId: flow.company.id })
    expect(after.timeline[0]?.kind).toBe('verification.owner_linked')

    /* The day after: nothing new to record, and Sumsub is not even asked. */
    const read = reads()
    const again = await runJob('rescreen', deps(new Date(h.now.getTime() + DAY)))
    expect(again.counts).toMatchObject({ ownerLinksRecorded: 0, ownerLinksUnreadable: 0 })
    expect(reads()).toBe(read)
    expect(await linkedEvents(flow.company.id)).toHaveLength(1)
    expect((await h.host.store.events.verify(REALTY)).ok).toBe(true)
  }, 20_000)

  it('is recorded once by the officer retry, and a second retry or a later run adds nothing', async () => {
    const flow = await linkedButNotRecorded()
    expect(await retryOwnerLinks(h.as('officer'), { partyId: flow.company.id }, noWait)).toEqual({ linked: 1, failed: 0 })
    expect(posts()).toBe(1)
    expect(await linkedEvents(flow.company.id)).toHaveLength(1)

    expect(await retryOwnerLinks(h.as('officer'), { partyId: flow.ownerPartyId }, noWait)).toEqual({ linked: 1, failed: 0 })
    expect(await reconcileOwnerLinks(asJob(), { reader: reader() })).toEqual({ recorded: 0, unreadable: 0 })
    expect(posts()).toBe(1)
    expect(await linkedEvents(flow.company.id)).toHaveLength(1)
  }, 20_000)

  it('is recorded by "Screen again" on the monitoring screen, as the officer', async () => {
    const flow = await linkedButNotRecorded()
    await screenAgainFromMonitoring(h.as('officer'))
    const linked = await linkedEvents(flow.company.id)
    expect(linked).toHaveLength(1)
    expect(linked[0]?.actor).toBe('user-demo-officer')
    await screenAgainFromMonitoring(h.as('officer'))
    expect(await linkedEvents(flow.company.id)).toHaveLength(1)
    expect(posts()).toBe(1)
  }, 20_000)

  it('waits for the next run when Sumsub cannot be read, and records nothing Sumsub does not hold', async () => {
    const flow = await linkedButNotRecorded()
    const system = asJob()
    fake.failNext('GET', APPLICANT_DATA, 503, 1)
    expect(await reconcileOwnerLinks(system, { reader: reader() })).toEqual({ recorded: 0, unreadable: 1 })
    expect(await linkedEvents(flow.company.id)).toHaveLength(0)

    /* The link is gone at Sumsub (removed there): the record is not told it exists, and nothing is linked. */
    const held = flow.atSumsub.beneficiaries.splice(0)
    expect(await reconcileOwnerLinks(system, { reader: reader() })).toEqual({ recorded: 0, unreadable: 0 })
    expect(await linkedEvents(flow.company.id)).toHaveLength(0)
    expect(posts()).toBe(1)

    flow.atSumsub.beneficiaries.push(...held)
    expect(await reconcileOwnerLinks(system, { reader: reader() })).toEqual({ recorded: 1, unreadable: 0 })
    expect(await reconcileOwnerLinks(system, { reader: reader() })).toEqual({ recorded: 0, unreadable: 0 })
    expect(await linkedEvents(flow.company.id)).toHaveLength(1)
  }, 20_000)

  it('records a link once when two runs reconcile at the same moment', async () => {
    /* Review of the robustness pass: the daily job and an officer's "Screen again" can run together. Each reads Sumsub outside any write, then records under the organisation's lock, reading the record again first. */
    const flow = await linkedButNotRecorded()
    const results = await Promise.all([reconcileOwnerLinks(asJob(), { reader: reader() }), reconcileOwnerLinks(h.as('officer')), reconcileOwnerLinks(asJob(), { reader: reader() })])
    expect(results.reduce((sum, result) => sum + result.recorded, 0)).toBe(1)
    expect(await linkedEvents(flow.company.id)).toHaveLength(1)
    expect(posts()).toBe(1)
    expect((await h.host.store.events.verify(REALTY)).ok).toBe(true)
  }, 20_000)

  it('records a link once when the officer retry and a run meet', async () => {
    const flow = await linkedButNotRecorded()
    await Promise.all([retryOwnerLinks(h.as('officer'), { partyId: flow.company.id }, noWait), reconcileOwnerLinks(asJob(), { reader: reader() })])
    expect(await linkedEvents(flow.company.id)).toHaveLength(1)
    expect(posts()).toBe(1)
  }, 20_000)

  it('leaves a link written the first time alone: recorded once, never read again', async () => {
    const agent = h.as('agent')
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Robust Court', unit: '4', tenure: 'freehold', priceAed: 2_000_000 })
    const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Robust Partners', residenceCountry: 'AE', nationalityCountry: 'AE' })
    const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
    await giveLinkConsent(await open(token), consent)
    await runIdentityCheck(await open(token))
    const added = await declareOwner(await open(token), { parentPartyId: company.id, type: 'person', displayName: 'Demo Robust Partner', ownershipPercent: 100 })
    const ownerToken = added.ownerLink?.url.split('/l/')[1] ?? ''
    await giveLinkConsent(await open(ownerToken), consent)
    await runIdentityCheck(await open(ownerToken))
    expect(await linkedEvents(company.id)).toHaveLength(1)
    const read = reads()
    expect(await reconcileOwnerLinks(asJob(), { reader: reader() })).toEqual({ recorded: 0, unreadable: 0 })
    expect(reads()).toBe(read)
    expect(await linkedEvents(company.id)).toHaveLength(1)
  }, 20_000)
})
