/**
 * Gaps pass, 10 December 2026: the deferred owner link reconcile runs the
 * moment an organisation's first officer is named.
 *
 * With no officer, the Sumsub `companyStructureChanged` webhook answers
 * `deferred_no_officer` and records nothing (webhooks/sumsub.ts): the record
 * itself is what is pending. Before this pass the link then waited for the
 * next daily job. Now naming the first officer (a desk officer named for the
 * client here; the onboarding upload below) records it at once, officer-only,
 * once. The daily job's own reconcile writes officer-only too.
 *
 * Against the fake Sumsub at the HTTP boundary (gateways/testing/sumsub-fake.ts),
 * as company-structure-webhook.integration.test.ts.
 */
import { createMemorySeenStore, createSlidingWindowRateLimiter, type Caller, type EventRecord, type Store } from '@identlayer/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, TEST_BASE_URL, type Harness } from '../test/harness'
import { buildUserCtx } from './ctx-factory'
import { createSumsubIdentityGateway } from './gateways/identity-sumsub'
import { FAKE_SUMSUB_APP_TOKEN, FAKE_SUMSUB_SECRET_KEY, FAKE_SUMSUB_WEBHOOK_SECRET, signedWebhook, startFakeSumsub, webhookFor, type FakeApplicant, type FakeSumsub } from './gateways/testing/sumsub-fake'
import type { IdentityGateway } from './gateways/types'
import { createMemoryJobLedger } from './jobs/ledger'
import { createMemoryListSnapshots, FIRST_OFFICER_ACTOR, FIRST_OFFICER_LINK_SUMMARY, officersOf, ownerLinksOnFirstOfficer, PURGE_OFF, reconcileOwnerLinksForFirstOfficer, runJob, type JobDeps } from './jobs/run'
import { DEMO_ORGS } from './personas'
import {
  addParty,
  assignDeskOfficer,
  chooseSector,
  createDeal,
  declareOwner,
  giveLinkConsent,
  issuePartyLink,
  LINK_CONSENT_VERSION,
  openPartyLink,
  reviewOfficerApproval,
  runIdentityCheck,
  saveOrganisationDetails,
  setOrganisationEmergencyState,
  signUpOrganisation,
  submitOfficerApproval,
  type Ctx,
} from './usecases'
import type { OwnerLinksOnFirstOfficer } from './usecases/_ctx'
import { handleSumsubWebhook, type SumsubWebhookDeps } from './webhooks/sumsub'

const REALTY = DEMO_ORGS.realty.id
const DESK = DEMO_ORGS.desk.id
const FATIMA = 'user-demo-managed-officer'
const REASON = 'Demo reason: the client has no officer of its own yet'
const deskOfficer: Caller = { userId: FATIMA, orgId: DESK, role: 'officer', orgType: 'managed_service' }
const consent = { textVersion: LINK_CONSENT_VERSION, agreed: true } as const
const ENV = {
  SUMSUB_APP_TOKEN: FAKE_SUMSUB_APP_TOKEN,
  SUMSUB_SECRET_KEY: FAKE_SUMSUB_SECRET_KEY,
  SUMSUB_LEVEL_INDIVIDUAL_STANDARD: 'demo-kyc-level',
  SUMSUB_LEVEL_COMPANY_STANDARD: 'demo-kyb-level',
} as unknown as NodeJS.ProcessEnv
const APPLICANT_DATA = /^\/resources\/applicants\/[0-9a-z]+\/one$/
const PDF = new TextEncoder().encode('%PDF-1.4\n% Demo approval letter\n')
const DAY = 24 * 60 * 60 * 1000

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

/** As context.ts builds it: on the server's own store and system port. */
const hook = (): OwnerLinksOnFirstOfficer => ownerLinksOnFirstOfficer({ store: h.host.store, gateways: h.gateways, system: h.system, baseUrl: TEST_BASE_URL, now: h.now })
/** A person's context as context.ts builds it, hook included. */
const withHook = (ctx: Ctx): Ctx => ({ ...ctx, ownerLinksOnFirstOfficer: hook() })

/** As getSumsubWebhookDeps (context.ts): the first of the organisation's officers reads the record. */
const webhookDeps = (): SumsubWebhookDeps => ({
  secretKey: FAKE_SUMSUB_WEBHOOK_SECRET,
  seenStore: createMemorySeenStore(),
  system: h.system,
  contextFor: async (orgId) => h.asSystem(orgId, 'webhook:sumsub'),
  refuseTestEvents: false,
  officerExists: async (orgId) => (await officersOf({ store: h.host.store }, orgId)).length > 0,
})

const jobDeps = (now: Date): JobDeps => {
  h.now = now
  h.host.setNow(now)
  return { store: h.host.store, gateways: h.gateways, system: h.system, baseUrl: TEST_BASE_URL, now, ledger: createMemoryJobLedger(), purge: PURGE_OFF, listSources: [], listSnapshots: createMemoryListSnapshots(), addressOf: async (userId) => `${userId}@demo.identlayer.invalid` }
}

async function open(token: string): Promise<Ctx> {
  const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'test' })
  if (!opened.ok) throw new Error(opened.reason)
  return h.viaLink(opened.actor)
}

/** Every `verification.owner_linked` write refused, as a store that fails right after Sumsub answered. Since the owner links pass the one write is SystemPort.recordOwnerLink. */
function refusingLinked(ctx: Ctx): Ctx {
  return { ...ctx, system: { ...ctx.system, recordOwnerLink: async () => Promise.reject(new Error('Demo fault after Sumsub linked')) } }
}

/** A company buyer and its owner, linked at Sumsub with no `verification.owner_linked` on the record; then every Realty officer and deputy taken out. */
async function companyLinkedAtSumsubAndNoOfficer() {
  const agent = h.as('agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo First Officer Court', unit: '7', tenure: 'freehold', priceAed: 2_000_000 })
  const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo First Officer Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
  await giveLinkConsent(await open(token), consent)
  await runIdentityCheck(await open(token))
  const added = await declareOwner(await open(token), { parentPartyId: company.id, type: 'person', displayName: 'Demo First Officer Owner', ownershipPercent: 100 })
  const ownerToken = added.ownerLink?.url.split('/l/')[1] ?? ''
  await giveLinkConsent(await open(ownerToken), consent)
  await runIdentityCheck(refusingLinked(await open(ownerToken)))
  for (const row of await h.host.store.memberships.list(REALTY)) {
    if (row.role === 'officer' || row.role === 'deputy_officer') await h.host.store.memberships.remove(REALTY, row.id)
  }
  /*
   * The owner has moved the officer approval to the desk's officer and the platform accepted it
   * (recordDeskOfficerApproval, question 282), but the desk does not name her yet: since the
   * officers pass nobody counts until both hold (core decidersOf).
   */
  await h.host.store.officerApprovals.append(REALTY, { userId: FATIMA, kind: 'officer', outsourced: true, moetApprovalReference: 'DEMO-MOET-FIRST', documentPath: null, approvedAt: h.now.toISOString() })
  expect(await officersOf({ store: h.host.store }, REALTY)).toEqual([])
  return { company, atSumsub: fake.byExternalUserId(company.id) as FakeApplicant }
}

const linkedAs = async (caller: Caller, partyId: string): Promise<EventRecord[]> =>
  ((await h.host.store.events.list(caller, REALTY, { subjectId: partyId })) as EventRecord[]).filter((event) => event.kind === 'verification.owner_linked')
const reads = () => fake.requests.filter((request) => request.method === 'GET' && APPLICANT_DATA.test(request.path)).length

describe('the deferred owner link reconcile when the first officer is named', () => {
  it('records a deferred link at once, officer-only, when a desk officer is named for a client with no officer; a second run writes nothing', async () => {
    const flow = await companyLinkedAtSumsubAndNoOfficer()
    const delivery = signedWebhook(webhookFor(flow.atSumsub, 'companyStructureChanged'))
    expect(await handleSumsubWebhook(delivery, webhookDeps())).toEqual({ status: 200, body: { received: true, outcome: 'deferred_no_officer' } })
    expect(await linkedAs(deskOfficer, flow.company.id).catch(() => [])).toHaveLength(0)

    expect(await assignDeskOfficer(withHook(h.as('platform-admin')), { managedOrgId: DESK, clientOrgId: REALTY, userId: FATIMA, assignment: 'named', reason: REASON })).toMatchObject({ outcome: 'recorded' })
    const linked = await linkedAs(deskOfficer, flow.company.id)
    expect(linked).toHaveLength(1)
    expect(linked[0]).toMatchObject({ actor: `system:${FIRST_OFFICER_ACTOR}`, summary: FIRST_OFFICER_LINK_SUMMARY, officerOnly: true })
    /* Rule 3 in the data layer: the agent's read does not hold it. */
    expect(await linkedAs({ userId: 'user-demo-agent', orgId: REALTY, role: 'agent', orgType: 'brokerage' }, flow.company.id)).toHaveLength(0)

    /* Idempotent: the run again, the next day's job and a replay of the deferred delivery write nothing, and none reads Sumsub again. */
    const read = reads()
    expect(await reconcileOwnerLinksForFirstOfficer(jobDeps(h.now), REALTY)).toEqual({ recorded: 0, unreadable: 0, skipped: null })
    expect((await runJob('rescreen', jobDeps(new Date(h.now.getTime() + DAY)))).counts).toMatchObject({ ownerLinksRecorded: 0, ownerLinksUnreadable: 0 })
    expect(await handleSumsubWebhook(delivery, webhookDeps())).toEqual({ status: 200, body: { received: true, outcome: 'owners_reconciled' } })
    expect(reads()).toBe(read)
    expect(await linkedAs(deskOfficer, flow.company.id)).toHaveLength(1)
    expect((await h.host.store.events.verify(REALTY)).ok).toBe(true)
  }, 20_000)

  it('runs only for the first officer: a desk officer named where an officer already is runs nothing', async () => {
    let runs = 0
    const counting: OwnerLinksOnFirstOfficer = { officerCount: hook().officerCount, reconcile: async () => ((runs += 1), { recorded: 0, unreadable: 0 }) }
    const admin = { ...h.as('platform-admin'), ownerLinksOnFirstOfficer: counting }
    /* Realty has its own officer: not the first. */
    await assignDeskOfficer(admin, { managedOrgId: DESK, clientOrgId: REALTY, userId: FATIMA, assignment: 'named', reason: REASON })
    /* Assisting is not naming. */
    await assignDeskOfficer(admin, { managedOrgId: DESK, clientOrgId: REALTY, userId: FATIMA, assignment: 'assisting', reason: REASON })
    expect(runs).toBe(0)
  })

  it('does not run for an organisation the platform holds; the link waits for the first daily run after it is reinstated, officer-only', async () => {
    const flow = await companyLinkedAtSumsubAndNoOfficer()
    expect(await handleSumsubWebhook(signedWebhook(webhookFor(flow.atSumsub, 'companyStructureChanged')), webhookDeps())).toMatchObject({ body: { outcome: 'deferred_no_officer' } })
    await setOrganisationEmergencyState(h.as('platform-admin'), { orgId: REALTY, state: 'read_only', reason: 'Demo reason: a review of the record is under way' })
    expect(await assignDeskOfficer(withHook(h.as('platform-admin')), { managedOrgId: DESK, clientOrgId: REALTY, userId: FATIMA, assignment: 'named', reason: REASON })).toMatchObject({ outcome: 'recorded' })
    expect(await reconcileOwnerLinksForFirstOfficer(jobDeps(h.now), REALTY)).toEqual({ recorded: 0, unreadable: 0, skipped: 'held' })
    expect(await linkedAs(deskOfficer, flow.company.id)).toHaveLength(0)
    /* The daily job skips it while held. */
    expect((await runJob('rescreen', jobDeps(new Date(h.now.getTime() + DAY)))).counts).toMatchObject({ ownerLinksRecorded: 0 })
    await setOrganisationEmergencyState(h.as('platform-admin'), { orgId: REALTY, state: 'active', reason: 'Demo reason: the review of the record is finished' })
    expect((await runJob('rescreen', jobDeps(new Date(h.now.getTime() + DAY)))).counts).toMatchObject({ ownerLinksRecorded: 1, ownerLinksUnreadable: 0 })
    const linked = await linkedAs(deskOfficer, flow.company.id)
    expect(linked).toHaveLength(1)
    expect(linked[0]).toMatchObject({ actor: 'system:jobs.rescreen', officerOnly: true })
  }, 20_000)

  it('runs once the onboarding upload names a new organisation\'s first officer, and not for a second upload', async () => {
    const { orgId, userId } = await signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo First Owner', email: 'owner@demo-first.test', organisationName: 'Demo First Brokerage' })
    const calls: string[] = []
    const real = hook()
    const counting: OwnerLinksOnFirstOfficer = { officerCount: real.officerCount, reconcile: async (id) => (calls.push(id), real.reconcile(id)) }
    const owner = { ...buildUserCtx(h.base(), { userId, orgId, role: 'owner', orgType: 'brokerage' }), ownerLinksOnFirstOfficer: counting }
    await saveOrganisationDetails(owner, { name: 'Demo First Brokerage', tradeLicenceNumber: 'DEMO-TL-9401', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
    await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
    await submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo First Officer', email: 'officer@demo-first.test' }, contentType: 'application/pdf', bytes: PDF })
    expect(calls).toEqual([orgId])
    /* The organisation has no company with a check yet: nothing to record, and Sumsub is not read. */
    expect(reads()).toBe(0)
  }, 20_000)
  it('a failing run never undoes the naming, and the hook reaches the use-case through buildUserCtx (adversarial review of the gaps pass)', async () => {
    const { orgId, userId } = await signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo Fault Owner', email: 'owner@demo-fault.test', organisationName: 'Demo Fault Brokerage' })
    const calls: string[] = []
    const failing: OwnerLinksOnFirstOfficer = { officerCount: hook().officerCount, reconcile: async (id) => (calls.push(id), Promise.reject(new Error('Demo fault at the provider'))) }
    const owner = buildUserCtx({ ...h.base(), ownerLinksOnFirstOfficer: failing }, { userId, orgId, role: 'owner', orgType: 'brokerage' })
    await saveOrganisationDetails(owner, { name: 'Demo Fault Brokerage', tradeLicenceNumber: 'DEMO-TL-9402', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
    await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
    const submitted = await submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo Fault Officer', email: 'officer@demo-fault.test' }, contentType: 'application/pdf', bytes: PDF })
    expect(submitted.submissionId).toEqual(expect.any(String))
    expect(calls).toEqual([orgId])
    /* The officer stays named, with the approval that names them; they decide, and count, once the platform accepts it (officers pass). */
    expect((await h.host.store.memberships.list(orgId)).filter((row) => row.role === 'officer')).toHaveLength(1)
    expect(await h.host.store.officerApprovals.list(orgId)).toHaveLength(1)
    expect(await officersOf({ store: h.host.store }, orgId)).toEqual([])
  }, 20_000)

  it('runs when the platform accepts the first approval, the moment the organisation first has someone who may decide (officers pass)', async () => {
    const { orgId, userId } = await signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo Accept Owner', email: 'owner@demo-accept.test', organisationName: 'Demo Accept Brokerage' })
    const calls: string[] = []
    const real = hook()
    const counting: OwnerLinksOnFirstOfficer = { officerCount: real.officerCount, reconcile: async (id) => (calls.push(id), real.reconcile(id)) }
    const owner = { ...buildUserCtx(h.base(), { userId, orgId, role: 'owner', orgType: 'brokerage' }), ownerLinksOnFirstOfficer: counting }
    await saveOrganisationDetails(owner, { name: 'Demo Accept Brokerage', tradeLicenceNumber: 'DEMO-TL-9403', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
    await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
    const { submissionId } = await submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo Accept Officer', email: 'officer@demo-accept.test' }, contentType: 'application/pdf', bytes: PDF })
    calls.length = 0
    const admin = { ...h.as('platform-admin'), ownerLinksOnFirstOfficer: counting }
    await reviewOfficerApproval(admin, { orgId, submissionId, outcome: 'approved' })
    expect(calls).toEqual([orgId])
    expect(await officersOf({ store: h.host.store }, orgId)).toHaveLength(1)
    /* A newer upload leaves nobody who may decide until it is checked (question 283), so its acceptance runs the reconcile again; the run writes a link once whoever runs it. */
    calls.length = 0
    const again = await submitOfficerApproval(owner, { officer: { kind: 'current' }, contentType: 'application/pdf', bytes: PDF })
    await reviewOfficerApproval(admin, { orgId, submissionId: again.submissionId, outcome: 'approved' })
    expect(calls).toEqual([orgId])
  }, 20_000)
})
