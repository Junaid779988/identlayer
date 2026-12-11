/**
 * Owner link reconciliation on the Postgres store (hardening pass, 10
 * December 2026), on PGlite with every migration and, when
 * IDENTLAYER_TEST_DATABASE_URL names a throwaway Postgres server, on that
 * server too. The robustness pass tested both in local mode only
 * (owner-link-reconcile.integration.test.ts):
 *
 *  - recordOwnerLinkOnce (usecases/_providerOwners.ts): runs that find the
 *    same unrecorded link at the same moment write one
 *    `verification.owner_linked` event, under the organisation's lock
 *    (lockOrganisation, a row lock on the organisation in the database). On
 *    the server the runs are on separate connections at once.
 *  - The daily re-screening job reads the record's events as the
 *    organisation's officer, through the store the app gives the job
 *    (jobs/deps.ts). It must see the links already recorded, or each run
 *    reads the provider again and writes the same link again.
 *
 * The provider is a stand-in with the two calls reconcileOwnerLinks makes
 * (linkOwner, linkedOwners; their Sumsub calls are cited in
 * gateways/identity-sumsub.ts). The database stamps events with its own
 * clock, so the job runs at the real date (docs/APP_GUIDE.md, "Times on the
 * Postgres store").
 */
import { type Caller, type EventRecord, type OrgType, type Store } from '@identlayer/core'
import { atomically, createPostgresStore, lockOrganisationRow } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL, TEST_CLOCK } from '../test/harness'
import { storeBoundToPerson } from './auth/bound-store'
import { buildSystemCtx, buildUserCtx } from './ctx-factory'
import { createMemoryGateways } from './gateways'
import type { IdentityGateway } from './gateways/types'
import { createMemoryJobLedger } from './jobs/ledger'
import { createMemoryListSnapshots, PURGE_OFF, runJob, type JobDeps } from './jobs/run'
import { createSystemPort } from './system'
import { addOwner, addParty, createDeal, type Ctx } from './usecases'
import { reconcileOwnerLinks } from './usecases/_providerOwners'

const ORG = '8b9cadbe-cfd0-4e12-a354-6e7f8091a2b3'
const person = (n: number) => `9cadbecf-d0e1-4f23-a465-${String(n).padStart(12, '0')}`
const OFFICER: Caller = { userId: person(1), orgId: ORG, role: 'officer', orgType: 'brokerage' }
const AGENT: Caller = { userId: person(2), orgId: ORG, role: 'agent', orgType: 'brokerage' }
const COMPANY_REF = 'demoownerlinkcompany0001'
const OWNER_REF = 'demoownerlinkowner000001'
const DAY = 24 * 60 * 60 * 1000

const organisation = (id: string, slug: string, type: OrgType) => ({
  id,
  type,
  name: `Demo ${slug}`,
  slug,
  tradeLicenceNumber: null,
  licensingAuthority: null,
  jurisdictionKind: null,
  goamlOrgReference: null,
  branding: {},
  sectorPackIds: ['ae.real_estate'],
  plan: null,
})

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    /** A company buyer and its owner, each with a check at the provider, linked there, with no `verification.owner_linked` on the record. */
    async function setUp() {
      db = await open()
      const opened = db
      const bare: Store = createPostgresStore(opened.client)
      for (const who of [OFFICER, AGENT]) await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [who.userId])
      await bare.organisations.insert(organisation(ORG, 'owner-link-realty', 'brokerage'))
      await bare.memberships.insert(ORG, { userId: OFFICER.userId, role: 'officer', mfaRequired: true })
      /* Accepted by the platform: since the officers pass only the officer an accepted approval names is read as (core decidersOf). */
      await bare.officerApprovals.append(ORG, { userId: OFFICER.userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-MOET-OWNER-LINK', documentPath: null, approvedAt: TEST_CLOCK.toISOString() })
      await bare.memberships.insert(ORG, { userId: AGENT.userId, role: 'agent', mfaRequired: false })
      let reads = 0
      const memory = createMemoryGateways()
      const identity: IdentityGateway = {
        ...memory.identity,
        provider: 'sumsub',
        linkOwner: async () => ({ beneficiaryId: null }),
        linkedOwners: async (reference) => {
          reads += 1
          return reference === COMPANY_REF ? [OWNER_REF] : []
        },
      }
      const gateways = { ...memory, identity }
      /* As getSupabaseSystemOptions (auth/database.ts) gives them: the transaction and the organisation's row lock on the same client. */
      const system = createSystemPort(bare, { atomically: (fn) => atomically(opened.client, fn), lockOrganisation: (orgId) => lockOrganisationRow(opened.client, orgId) })
      const base = { gateways, baseUrl: TEST_BASE_URL, system }
      const asAt = (who: Caller, aal: 'aal1' | 'aal2', now: Date): Ctx => buildUserCtx({ ...base, now, store: storeBoundToPerson(opened.client, { userId: who.userId, aal }) }, who)
      const asSystem = (now: Date): Ctx => buildSystemCtx({ ...base, now, store: bare }, ORG, 'jobs.rescreen')

      const now = new Date()
      const agent = asAt(AGENT, 'aal1', now)
      const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Owner Link Court', unit: '9', tenure: 'freehold', priceAed: 2_000_000 })
      const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Owner Link Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
      const { owner } = await addOwner(agent, { parentPartyId: company.id, dealId: deal.id, kind: 'individual', displayName: 'Demo Owner Link Person', ownershipPercent: 100 })
      await system.recordVerificationStart(ORG, { partyId: company.id, provider: 'sumsub', providerReference: COMPANY_REF, level: 'demo-kyb-level' })
      await system.recordVerificationStart(ORG, { partyId: owner.id, provider: 'sumsub', providerReference: OWNER_REF, level: 'demo-kyc-level' })

      const linked = async (): Promise<EventRecord[]> =>
        (await bare.events.list(OFFICER, ORG, { subjectId: company.id })).filter((event) => event.kind === 'verification.owner_linked') as EventRecord[]
      const ledger = createMemoryJobLedger()
      /* As getJobDeps builds them in supabase mode: the service role store, and the officer's own store at aal1 for storeFor. */
      const jobDeps = (at: Date): JobDeps => ({
        store: bare,
        gateways,
        system,
        baseUrl: TEST_BASE_URL,
        now: at,
        ledger,
        storeFor: (caller) => storeBoundToPerson(opened.client, { userId: caller.userId, aal: 'aal1' }),
        purge: PURGE_OFF,
        listSources: [],
        listSnapshots: createMemoryListSnapshots(),
        addressOf: async (userId) => `${userId}@demo.identlayer.invalid`,
      })
      return { opened, bare, asAt, asSystem, linked, jobDeps, company, reads: () => reads }
    }

    it('records a link once when runs as the job, the officer and the job again reconcile at the same moment', async () => {
      const { bare, asAt, asSystem, linked } = await setUp()
      expect(await linked()).toEqual([])
      const now = new Date()
      const results = await Promise.all([
        reconcileOwnerLinks(asSystem(now)),
        reconcileOwnerLinks(asAt(OFFICER, 'aal2', now)),
        reconcileOwnerLinks(asSystem(now)),
        reconcileOwnerLinks(asAt(OFFICER, 'aal2', now)),
      ])
      expect(results.reduce((sum, result) => sum + result.recorded, 0)).toBe(1)
      expect(await linked()).toHaveLength(1)
      expect((await bare.events.verify(ORG)).ok).toBe(true)
      /* Nothing left to record. */
      expect(await reconcileOwnerLinks(asAt(OFFICER, 'aal2', now))).toEqual({ recorded: 0, unreadable: 0 })
    }, 120_000)

    it('the daily job reads the record as the officer: it records the link once, then does not ask the provider again', async () => {
      const { linked, jobDeps, reads } = await setUp()
      const today = new Date()
      const first = await runJob('rescreen', jobDeps(today))
      expect(first.status).toBe('finished')
      expect(first.counts).toMatchObject({ ownerLinksRecorded: 1, ownerLinksUnreadable: 0 })
      expect(await linked()).toHaveLength(1)
      expect(await linked().then((events) => events[0]?.actor)).toBe('system:jobs.rescreen')
      const asked = reads()

      const next = await runJob('rescreen', jobDeps(new Date(today.getTime() + DAY)))
      expect(next.status).toBe('finished')
      expect(next.counts).toMatchObject({ ownerLinksRecorded: 0, ownerLinksUnreadable: 0 })
      expect(await linked()).toHaveLength(1)
      expect(reads()).toBe(asked)
    }, 120_000)
  })
}

suite('owner link reconciliation (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('owner link reconciliation (Postgres server)', () => createServerTestDatabase(serverUrl))
