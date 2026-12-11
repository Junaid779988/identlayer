/**
 * Owner links pass, 10 December 2026, on the local store against the fake
 * Sumsub at the HTTP boundary (gateways/testing/sumsub-fake.ts).
 *
 * (1) The record's owner link hashes are read as an officer only
 * (SystemPort.ownerLinkHashes): with no officer, not the owner, nobody, and
 * every write defers, as the companyStructureChanged webhook does
 * (`deferred_no_officer`, question 246).
 * (2) Every owner link is written officer-only through one write
 * (SystemPort.recordOwnerLink): a link holder's check, an officer's retry and
 * "Screen again" as well as the webhook, the daily job and the first
 * officer's run. src/test/owner-link-writes.test.ts lists the callers.
 * The same on PGlite: company-structure-webhook.postgres.test.ts.
 */
import { createSlidingWindowRateLimiter, type Caller, type EventRecord } from '@identlayer/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, TEST_BASE_URL, type Harness } from '../test/harness'
import { createSumsubIdentityGateway } from './gateways/identity-sumsub'
import { FAKE_SUMSUB_APP_TOKEN, FAKE_SUMSUB_SECRET_KEY, startFakeSumsub, type FakeSumsub } from './gateways/testing/sumsub-fake'
import type { IdentityGateway } from './gateways/types'
import { officersOf, ownerLinksOnFirstOfficer } from './jobs/run'
import { DEMO_ORGS } from './personas'
import { addParty, assignDeskOfficer, createDeal, declareOwner, giveLinkConsent, issuePartyLink, LINK_CONSENT_VERSION, openPartyLink, retryOwnerLinks, runIdentityCheck, type Ctx } from './usecases'
import { linkProviderOwners, reconcileOwnerLinks } from './usecases/_providerOwners'

const REALTY = DEMO_ORGS.realty.id
const DESK = DEMO_ORGS.desk.id
const FATIMA = 'user-demo-managed-officer'
const REASON = 'Demo reason: the client has no officer of its own'
const consent = { textVersion: LINK_CONSENT_VERSION, agreed: true } as const
const ENV = {
  SUMSUB_APP_TOKEN: FAKE_SUMSUB_APP_TOKEN,
  SUMSUB_SECRET_KEY: FAKE_SUMSUB_SECRET_KEY,
  SUMSUB_LEVEL_INDIVIDUAL_STANDARD: 'demo-kyc-level',
  SUMSUB_LEVEL_COMPANY_STANDARD: 'demo-kyb-level',
} as unknown as NodeJS.ProcessEnv
const APPLICANT_DATA = /^\/resources\/applicants\/[0-9a-z]+\/one$/
const BENEFICIARIES = /\/fixedInfo\/companyInfo\/beneficiaries$/
const noWait = { wait: async () => undefined }
const AGENT: Caller = { userId: 'user-demo-agent', orgId: REALTY, role: 'agent', orgType: 'brokerage' }
const OFFICER: Caller = { userId: 'user-demo-officer', orgId: REALTY, role: 'officer', orgType: 'brokerage' }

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

/** Every `verification.owner_linked` event on the company, as the test reads it: through the bare local store as the brokerage owner, who stays a member throughout (the test's read, not the app's). */
const OWNER: Caller = { userId: 'user-demo-owner', orgId: REALTY, role: 'owner', orgType: 'brokerage' }
const allLinked = async (partyId: string): Promise<EventRecord[]> =>
  ((await h.host.store.events.list(OWNER, REALTY, { subjectId: partyId })) as EventRecord[]).filter((event) => event.kind === 'verification.owner_linked')
const linkedAs = async (caller: Caller, partyId: string): Promise<EventRecord[]> =>
  ((await h.host.store.events.list(caller, REALTY, { subjectId: partyId })) as EventRecord[]).filter((event) => event.kind === 'verification.owner_linked')
const reads = () => fake.requests.filter((request) => request.method === 'GET' && APPLICANT_DATA.test(request.path)).length
const posts = () => fake.requests.filter((request) => request.method === 'POST' && BENEFICIARIES.test(request.path)).length

/** A company buyer and its owner; the owner's check, started through their own link, makes the link at Sumsub and records it. */
async function companyAndOwnerLinked(options: { refuseRecord?: boolean } = {}) {
  const agent = h.as('agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Officer Only Court', unit: '4', tenure: 'freehold', priceAed: 2_000_000 })
  const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Officer Only Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
  await giveLinkConsent(await open(token), consent)
  await runIdentityCheck(await open(token))
  const added = await declareOwner(await open(token), { parentPartyId: company.id, type: 'person', displayName: 'Demo Officer Only Owner', ownershipPercent: 100 })
  const ownerToken = added.ownerLink?.url.split('/l/')[1] ?? ''
  await giveLinkConsent(await open(ownerToken), consent)
  const holder = await open(ownerToken)
  const refusing: Ctx = { ...holder, system: { ...holder.system, recordOwnerLink: async () => Promise.reject(new Error('Demo fault after Sumsub linked')) } }
  await runIdentityCheck(options.refuseRecord === true ? refusing : holder)
  return { company, ownerPartyId: added.ownerPartyId, ownerToken }
}

describe('owner links: officer-only, read as an officer only', () => {
  it("a link holder's check records the link officer-only, as the link holder; the agent's read does not hold it", async () => {
    const flow = await companyAndOwnerLinked()
    const linked = await allLinked(flow.company.id)
    expect(linked).toHaveLength(1)
    expect(linked[0]?.officerOnly).toBe(true)
    expect(linked[0]?.actor.startsWith('link:')).toBe(true)
    expect(await linkedAs(AGENT, flow.company.id)).toHaveLength(0)
    expect(await h.system.ownerLinkHashes(REALTY, flow.company.id)).toEqual([linked[0]?.payloadHash])
  }, 20_000)

  it("an officer's retry records a link the record lost officer-only, as the officer", async () => {
    const flow = await companyAndOwnerLinked({ refuseRecord: true })
    expect(await allLinked(flow.company.id)).toHaveLength(0)
    expect(await retryOwnerLinks(h.as('officer'), { partyId: flow.company.id }, noWait)).toEqual({ linked: 1, failed: 0 })
    const linked = await allLinked(flow.company.id)
    expect(linked).toHaveLength(1)
    expect(linked[0]).toMatchObject({ actor: OFFICER.userId, officerOnly: true })
    expect(await linkedAs(AGENT, flow.company.id)).toHaveLength(0)
  }, 20_000)

  it('with only the owner left, nobody is read as: every write defers, Sumsub is not read by a run, and the first officer finds the link already recorded', async () => {
    const flow = await companyAndOwnerLinked()
    const [recorded] = await allLinked(flow.company.id)
    if (recorded === undefined) throw new Error('no link recorded')
    for (const row of await h.host.store.memberships.list(REALTY)) {
      if (row.role === 'officer' || row.role === 'deputy_officer') await h.host.store.memberships.remove(REALTY, row.id)
    }
    /* The accepted approval now names the desk's officer (question 282), whom the desk does not name yet: nobody may decide (officers pass). */
    await h.host.store.officerApprovals.append(REALTY, { userId: FATIMA, kind: 'officer', outsourced: true, moetApprovalReference: 'DEMO-MOET-LINKS', documentPath: null, approvedAt: h.now.toISOString() })
    expect(await officersOf({ store: h.host.store }, REALTY)).toEqual([])
    expect((await h.host.store.memberships.list(REALTY)).some((row) => row.role === 'owner')).toBe(true)

    /* Before this pass the owner was read as here. */
    expect(await h.system.ownerLinkHashes(REALTY, flow.company.id)).toBeNull()
    expect(await h.system.recordOwnerLink(REALTY, flow.company.id, { actor: 'link:demo', summary: 'Demo', payloadHash: recorded.payloadHash, at: h.now.toISOString() })).toBe('deferred_no_officer')
    /* The link holder's path again: Sumsub already holds the owner, the write defers. */
    expect(await linkProviderOwners(await open(flow.ownerToken), { id: flow.ownerPartyId, kind: 'individual' }, fake.byExternalUserId(flow.ownerPartyId)?.id ?? '', noWait)).toEqual({ linked: 1, failed: 0 })
    /* A system run (the daily job's reconcile) skips the organisation without asking Sumsub. */
    const read = reads()
    expect(await reconcileOwnerLinks(h.asSystem(REALTY, 'jobs.rescreen'))).toEqual({ recorded: 0, unreadable: 0 })
    expect(reads()).toBe(read)
    expect(await allLinked(flow.company.id)).toHaveLength(1)

    /* A desk officer is named: the first officer's run finds the link recorded and writes nothing. */
    const hook = ownerLinksOnFirstOfficer({ store: h.host.store, gateways: h.gateways, system: h.system, baseUrl: TEST_BASE_URL, now: h.now })
    expect(await assignDeskOfficer({ ...h.as('platform-admin'), ownerLinksOnFirstOfficer: hook }, { managedOrgId: DESK, clientOrgId: REALTY, userId: FATIMA, assignment: 'named', reason: REASON })).toMatchObject({ outcome: 'recorded' })
    expect(await allLinked(flow.company.id)).toHaveLength(1)
    expect(await h.system.ownerLinkHashes(REALTY, flow.company.id)).toEqual([recorded.payloadHash])
    expect(posts()).toBe(1)
    expect((await h.host.store.events.verify(REALTY)).ok).toBe(true)
  }, 20_000)
  it('reads as a named desk officer even when an earlier named desk assignment no longer holds an officer role, as officersOf does (review of the owner links pass)', async () => {
    const flow = await companyAndOwnerLinked()
    const [recorded] = await allLinked(flow.company.id)
    if (recorded === undefined) throw new Error('no link recorded')
    for (const row of await h.host.store.memberships.list(REALTY)) {
      if (row.role === 'officer' || row.role === 'deputy_officer') await h.host.store.memberships.remove(REALTY, row.id)
    }
    for (const row of await h.host.store.managedAssignments.list(DESK, { clientOrgId: REALTY })) await h.host.store.managedAssignments.remove(DESK, row.id)
    /* A desk member once named for the client, now an agent at the desk, listed first; then a desk officer named for it. */
    await h.host.store.memberships.insert(DESK, { userId: 'user-demo-desk-former', role: 'agent', mfaRequired: false })
    await h.host.store.managedAssignments.insert(DESK, { clientOrgId: REALTY, userId: 'user-demo-desk-former', namedAsOfficer: true })
    await h.host.store.managedAssignments.insert(DESK, { clientOrgId: REALTY, userId: FATIMA, namedAsOfficer: true })
    /* The accepted approval names her (officers pass: a named desk officer counts only then). */
    await h.host.store.officerApprovals.append(REALTY, { userId: FATIMA, kind: 'officer', outsourced: true, moetApprovalReference: 'DEMO-MOET-LINKS', documentPath: null, approvedAt: h.now.toISOString() })
    expect((await officersOf({ store: h.host.store }, REALTY)).map((caller) => caller.userId)).toEqual([FATIMA])
    /* The webhook's gate (officersOf) and the one write's reader agree: an officer exists, so nothing defers. */
    expect(await h.system.ownerLinkHashes(REALTY, flow.company.id)).toEqual([recorded.payloadHash])
    expect(await h.system.recordOwnerLink(REALTY, flow.company.id, { actor: 'link:demo', summary: 'Demo', payloadHash: recorded.payloadHash, at: h.now.toISOString() })).toBe('already_recorded')
  }, 20_000)
})
