/**
 * The Sumsub `companyStructureChanged` webhook and `SystemPort.ownerLinkHashes`
 * on the Postgres store (webhook pass, critic findings 5 and 6), on PGlite
 * with every migration and, when IDENTLAYER_TEST_DATABASE_URL names a
 * throwaway Postgres server, on that server too. Before this file the webhook
 * path had run on the local store only (company-structure-webhook.integration.test.ts
 * and its adversarial file).
 *
 * Sumsub sends the webhook when the "List of beneficiaries for a company
 * applicant changes", and a "Direct API call: beneficiary is added to the
 * company applicant using the corresponding API method" is one of its
 * triggers (https://docs.sumsub.com/docs/user-verification-webhooks, read 10
 * December 2026). So the race the sumsub review fixed: our own link call
 * makes the change, the webhook for it is handled before the link holder
 * writes their event, and the link holder, who reads no event, must still see
 * the webhook's officer-only one through ownerLinkHashes, under the
 * organisation's row lock, and write nothing more.
 *
 * Also here: the durable seen-store drops a repeated delivery and a replay
 * with the key forgotten writes nothing and does not read Sumsub again; two
 * different deliveries and the daily job at once write one event; with no
 * officer the webhook defers (200 `deferred_no_officer`, sumsub.ts says why)
 * and the daily job records the link once an officer is named.
 *
 * The provider is a stand-in with the two calls the owner link code makes
 * (linkOwner, linkedOwners; their Sumsub calls are cited in
 * gateways/identity-sumsub.ts), as owner-link.postgres.test.ts. The database
 * stamps events with its own clock, so everything runs at the real date
 * (docs/APP_GUIDE.md, "Times on the Postgres store").
 */
import { createHmac, randomUUID } from 'node:crypto'
import { createMemorySeenStore, type Caller, type EventRecord, type OrgType, type Store, type WebhookSeenStore } from '@identlayer/core'
import { atomically, createPostgresStore, lockOrganisationRow } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL, TEST_CLOCK } from '../test/harness'
import { storeBoundToPerson } from './auth/bound-store'
import { buildLinkCtx, buildSystemCtx, buildUserCtx } from './ctx-factory'
import { createMemoryGateways } from './gateways'
import type { IdentityGateway } from './gateways/types'
import { createMemoryJobLedger } from './jobs/ledger'
import { createMemoryListSnapshots, FIRST_OFFICER_ACTOR, FIRST_OFFICER_LINK_SUMMARY, officersOf, PURGE_OFF, reconcileOwnerLinksForFirstOfficer, runJob, type JobDeps } from './jobs/run'
import { createSystemPort, type SystemPort } from './system'
import { addOwner, addParty, createDeal, type Ctx } from './usecases'
import { linkProviderOwners } from './usecases/_providerOwners'
import { createPostgresSeenStore } from './webhooks/seen-store'
import { COMPANY_STRUCTURE_LINK_SUMMARY, handleSumsubWebhook, SUMSUB_WEBHOOK_ACTOR, type SumsubWebhookAnswer, type SumsubWebhookDeps } from './webhooks/sumsub'

const ORG = '4c5d6e7f-8091-4a2b-b3c4-d5e6f7a8b9c0'
const person = (n: number) => `5d6e7f80-91a2-4b3c-84d5-${String(n).padStart(12, '0')}`
const OFFICER: Caller = { userId: person(1), orgId: ORG, role: 'officer', orgType: 'brokerage' }
const AGENT: Caller = { userId: person(2), orgId: ORG, role: 'agent', orgType: 'brokerage' }
const OWNER: Caller = { userId: person(3), orgId: ORG, role: 'owner', orgType: 'brokerage' }
const COMPANY_REF = 'demowebhookcompany000001'
const OWNER_REF = 'demowebhookowner00000001'
const SECRET = 'demo-webhook-secret'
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

/** A `companyStructureChanged` body shaped as the payload example on the Sumsub page, signed as Sumsub signs (HMAC_SHA256_HEX). */
function delivery(correlationId: string) {
  const rawBody = JSON.stringify({ applicantId: COMPANY_REF, inspectionId: 'demoinspection0000000001', correlationId, externalUserId: 'demo-company', type: 'companyStructureChanged', sandboxMode: false, reviewStatus: 'completed', createdAtMs: '2026-12-10 09:00:00.000', applicantType: 'individual' })
  return { rawBody, headers: { 'x-payload-digest': createHmac('sha256', SECRET).update(rawBody).digest('hex'), 'x-payload-digest-alg': 'HMAC_SHA256_HEX' } }
}

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    /**
     * A company buyer and its owner, each with a check at Sumsub, and no
     * `verification.owner_linked` on the record. `linkedAtSumsub` says
     * whether Sumsub already holds the owner as a beneficiary.
     */
    async function setUp(options: { officer: boolean; linkedAtSumsub: boolean; ownerLinkHashes?: boolean }) {
      db = await open()
      const opened = db
      const bare: Store = createPostgresStore(opened.client)
      for (const who of [OFFICER, AGENT]) await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [who.userId])
      await bare.organisations.insert(organisation(ORG, 'webhook-realty', 'brokerage'))
      /*
       * The platform accepted an approval naming OFFICER: since the officers pass only the officer an accepted
       * approval names counts (core decidersOf), so "an officer" below means that membership with this approval.
       */
      await bare.officerApprovals.append(ORG, { userId: OFFICER.userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-MOET-WEBHOOK', documentPath: null, approvedAt: TEST_CLOCK.toISOString() })
      if (options.officer) await bare.memberships.insert(ORG, { userId: OFFICER.userId, role: 'officer', mfaRequired: true })
      await bare.memberships.insert(ORG, { userId: AGENT.userId, role: 'agent', mfaRequired: false })

      const atSumsub = new Set<string>(options.linkedAtSumsub ? [OWNER_REF] : [])
      let reads = 0
      /* What runs inside our own link call once Sumsub has made the link: the webhook for that change, in the race test. */
      let afterLink: () => Promise<void> = async () => {}
      const memory = createMemoryGateways()
      const identity: IdentityGateway = {
        ...memory.identity,
        provider: 'sumsub',
        linkOwner: async (input) => {
          atSumsub.add(input.ownerReference)
          await afterLink()
          return { beneficiaryId: null }
        },
        linkedOwners: async (reference) => {
          reads += 1
          return reference === COMPANY_REF ? [...atSumsub] : []
        },
      }
      const gateways = { ...memory, identity }
      /* As getSupabaseSystemOptions (auth/database.ts) gives them: the transaction and the organisation's row lock on the same client. */
      const real = createSystemPort(bare, { atomically: (fn) => atomically(opened.client, fn), lockOrganisation: (orgId) => lockOrganisationRow(opened.client, orgId) })
      /*
       * ownerLinkHashes: false is a system port with no guard, as before the sumsub review, to show the race test can fail:
       * no hashes read, and since the owner links pass the one write (recordOwnerLink) appends without checking them.
       */
      const unguarded: SystemPort = {
        ...real,
        ownerLinkHashes: async () => [],
        recordOwnerLink: async (orgId, companyId, event) => {
          await bare.events.append(orgId, { subjectType: 'party', subjectId: companyId, kind: 'verification.owner_linked', ...event, officerOnly: true })
          return 'recorded'
        },
      }
      const system: SystemPort = options.ownerLinkHashes === false ? unguarded : real
      const base = { gateways, baseUrl: TEST_BASE_URL, system }
      const asAt = (who: Caller, aal: 'aal1' | 'aal2', now: Date): Ctx => buildUserCtx({ ...base, now, store: storeBoundToPerson(opened.client, { userId: who.userId, aal }) }, who)
      const asSystem = (now: Date, actor = 'jobs.rescreen'): Ctx => buildSystemCtx({ ...base, now, store: bare }, ORG, actor)

      const now = new Date()
      const agent = asAt(AGENT, 'aal1', now)
      const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Webhook Court', unit: '12', tenure: 'freehold', priceAed: 2_000_000 })
      const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Webhook Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
      const { owner } = await addOwner(agent, { parentPartyId: company.id, dealId: deal.id, kind: 'individual', displayName: 'Demo Webhook Owner', ownershipPercent: 100 })
      await system.recordVerificationStart(ORG, { partyId: company.id, provider: 'sumsub', providerReference: COMPANY_REF, level: 'demo-kyb-level' })
      await system.recordVerificationStart(ORG, { partyId: owner.id, provider: 'sumsub', providerReference: OWNER_REF, level: 'demo-kyc-level' })

      /* Read as the officer under row-level security at aal2, as the console reads them. */
      const linked = async (): Promise<EventRecord[]> =>
        (await storeBoundToPerson(opened.client, { userId: OFFICER.userId, aal: 'aal2' }).events.list(OFFICER, ORG, { subjectId: company.id })).filter((event) => event.kind === 'verification.owner_linked') as EventRecord[]
      const seenByAgent = async (): Promise<number> =>
        (await storeBoundToPerson(opened.client, { userId: AGENT.userId, aal: 'aal1' }).events.list(AGENT, ORG, { subjectId: company.id })).filter((event) => event.kind === 'verification.owner_linked').length
      /* As getSumsubWebhookDeps (context.ts) builds them in supabase mode: the durable seen-store and the officer as reader, if there is one. */
      const webhookDeps = (seen: WebhookSeenStore = createPostgresSeenStore(() => opened.client, 'sumsub')): SumsubWebhookDeps => ({
        secretKey: SECRET,
        seenStore: seen,
        system,
        contextFor: async () => asSystem(new Date(), SUMSUB_WEBHOOK_ACTOR),
        refuseTestEvents: true,
        officerExists: async (orgId) => (await officersOf({ store: bare }, orgId)).length > 0,
      })
      const ledger = createMemoryJobLedger()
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
      const holderOf = (partyId: string): Ctx => buildLinkCtx({ ...base, now: new Date(), store: bare }, { kind: 'link', orgId: ORG, linkId: randomUUID(), partyId, dealId: deal.id })
      return { bare, system, linked, seenByAgent, webhookDeps, jobDeps, asSystem, holderOf, company, owner, reads: () => reads, setAfterLink: (fn: () => Promise<void>) => (afterLink = fn) }
    }

    it('records a link Sumsub holds once, officer-only; a repeated delivery is dropped and a replay writes nothing and does not read Sumsub again', async () => {
      const { system, linked, seenByAgent, webhookDeps, company, reads, bare } = await setUp({ officer: true, linkedAtSumsub: true })
      const first = delivery('req-demo-pg-1')
      expect(await handleSumsubWebhook(first, webhookDeps())).toEqual({ status: 200, body: { received: true, outcome: 'owners_reconciled' } })
      const events = await linked()
      expect(events).toHaveLength(1)
      expect(events[0]?.officerOnly).toBe(true)
      expect(events[0]?.summary).toBe(COMPANY_STRUCTURE_LINK_SUMMARY)
      expect(events[0]?.actor).toBe(`system:${SUMSUB_WEBHOOK_ACTOR}`)
      /* Hidden from the agent by row-level security, and the hashes come back for the system only. */
      expect(await seenByAgent()).toBe(0)
      expect(await system.ownerLinkHashes(ORG, company.id)).toEqual([events[0]?.payloadHash])

      /* The same bytes again, on a second instance of the seen-store: dropped. */
      expect(await handleSumsubWebhook(first, webhookDeps())).toEqual({ status: 200, body: { received: true, outcome: 'duplicate' } })
      /* A replay of the same bytes past the seen-store (its key lost), and a new delivery for the same change: both handled, both find the link recorded, and Sumsub is not read. */
      const asked = reads()
      expect(await handleSumsubWebhook(first, webhookDeps(createMemorySeenStore()))).toEqual({ status: 200, body: { received: true, outcome: 'owners_reconciled' } })
      expect(await handleSumsubWebhook(delivery('req-demo-pg-replay'), webhookDeps())).toEqual({ status: 200, body: { received: true, outcome: 'owners_reconciled' } })
      expect(reads()).toBe(asked)
      expect(await linked()).toHaveLength(1)
      expect((await bare.events.verify(ORG)).ok).toBe(true)
    }, 120_000)

    it('records one event when two different deliveries for one change and the daily job run at once', async () => {
      const { linked, webhookDeps, jobDeps, bare } = await setUp({ officer: true, linkedAtSumsub: true })
      const answers = await Promise.all([handleSumsubWebhook(delivery('req-demo-pg-a'), webhookDeps()), handleSumsubWebhook(delivery('req-demo-pg-b'), webhookDeps()), runJob('rescreen', jobDeps(new Date()))])
      expect((answers.slice(0, 2) as SumsubWebhookAnswer[]).map((answer) => answer.body.outcome)).toEqual(['owners_reconciled', 'owners_reconciled'])
      expect(await linked()).toHaveLength(1)
      expect((await bare.events.verify(ORG)).ok).toBe(true)
    }, 120_000)

    it('records one event when the webhook for our own link lands before the link holder writes theirs', async () => {
      const { linked, webhookDeps, holderOf, owner, setAfterLink, bare } = await setUp({ officer: true, linkedAtSumsub: false })
      const answers: SumsubWebhookAnswer[] = []
      setAfterLink(async () => {
        answers.push(await handleSumsubWebhook(delivery('req-demo-pg-race'), webhookDeps()))
      })
      const made = await linkProviderOwners(holderOf(owner.id), owner, OWNER_REF, { wait: async () => {} })
      expect(made).toEqual({ linked: 1, failed: 0 })
      expect(answers.map((answer) => answer.body.outcome)).toEqual(['owners_reconciled'])
      const events = await linked()
      expect(events).toHaveLength(1)
      /* The webhook's event stands; the link holder found it through ownerLinkHashes and wrote nothing. */
      expect(events[0]?.officerOnly).toBe(true)
      expect((await bare.events.verify(ORG)).ok).toBe(true)
    }, 120_000)

    it('without ownerLinkHashes the same race writes two events: the guard is what holds it', async () => {
      const { linked, webhookDeps, holderOf, owner, setAfterLink } = await setUp({ officer: true, linkedAtSumsub: false, ownerLinkHashes: false })
      setAfterLink(async () => {
        await handleSumsubWebhook(delivery('req-demo-pg-unguarded'), webhookDeps())
      })
      await linkProviderOwners(holderOf(owner.id), owner, OWNER_REF, { wait: async () => {} })
      expect(await linked()).toHaveLength(2)
    }, 120_000)

    it('with no officer it defers, ownerLinkHashes reads nobody (null), and the daily job records the link once an officer is named', async () => {
      const { system, linked, webhookDeps, jobDeps, company, bare } = await setUp({ officer: false, linkedAtSumsub: true })
      const first = delivery('req-demo-pg-deferred')
      expect(await handleSumsubWebhook(first, webhookDeps())).toEqual({ status: 200, body: { received: true, outcome: 'deferred_no_officer' } })
      /* Nobody but an officer is read as (owner links pass): null, and every caller defers. */
      expect(await system.ownerLinkHashes(ORG, company.id)).toBeNull()
      /* Sumsub is answered 200, so it does not resend; the delivery stays claimed. */
      expect(await handleSumsubWebhook(first, webhookDeps())).toEqual({ status: 200, body: { received: true, outcome: 'duplicate' } })

      /* A day's run with nobody to read as records nothing either. */
      const today = new Date()
      expect((await runJob('rescreen', jobDeps(today))).counts).toMatchObject({ ownerLinksRecorded: 0, ownerLinksUnreadable: 0 })

      await bare.memberships.insert(ORG, { userId: OFFICER.userId, role: 'officer', mfaRequired: true })
      expect(await linked()).toHaveLength(0)
      expect((await runJob('rescreen', jobDeps(new Date(today.getTime() + DAY)))).counts).toMatchObject({ ownerLinksRecorded: 1, ownerLinksUnreadable: 0 })
      expect(await linked()).toHaveLength(1)
      /* Officer-only since the gaps pass, as the webhook would have written it. */
      expect((await linked())[0]?.officerOnly).toBe(true)
      expect(await system.ownerLinkHashes(ORG, company.id)).toHaveLength(1)
      /* A replay of the deferred change now finds it recorded. */
      expect(await handleSumsubWebhook(delivery('req-demo-pg-deferred-replay'), webhookDeps())).toEqual({ status: 200, body: { received: true, outcome: 'owners_reconciled' } })
      expect((await runJob('rescreen', jobDeps(new Date(today.getTime() + 2 * DAY)))).counts).toMatchObject({ ownerLinksRecorded: 0 })
      expect(await linked()).toHaveLength(1)
    }, 120_000)

    it('records a deferred link when the first officer is named, officer-only and once, even with the daily job at the same moment (gaps pass)', async () => {
      const { system, linked, seenByAgent, webhookDeps, jobDeps, company, bare, reads } = await setUp({ officer: false, linkedAtSumsub: true })
      expect(await handleSumsubWebhook(delivery('req-demo-pg-first'), webhookDeps())).toEqual({ status: 200, body: { received: true, outcome: 'deferred_no_officer' } })
      const now = new Date()
      expect(await reconcileOwnerLinksForFirstOfficer(jobDeps(now), ORG)).toEqual({ recorded: 0, unreadable: 0, skipped: 'no_officer' })

      await bare.memberships.insert(ORG, { userId: OFFICER.userId, role: 'officer', mfaRequired: true })
      const [first, second, daily] = await Promise.all([reconcileOwnerLinksForFirstOfficer(jobDeps(now), ORG), reconcileOwnerLinksForFirstOfficer(jobDeps(now), ORG), runJob('rescreen', jobDeps(now))])
      expect(first.recorded + second.recorded + Number(daily.counts['ownerLinksRecorded'] ?? 0)).toBe(1)
      const events = await linked()
      expect(events).toHaveLength(1)
      expect(events[0]?.officerOnly).toBe(true)
      /* Hidden from the agent by row-level security. */
      expect(await seenByAgent()).toBe(0)
      expect(await system.ownerLinkHashes(ORG, company.id)).toEqual([events[0]?.payloadHash])

      /* Again: nothing written, and Sumsub not read. */
      const asked = reads()
      expect(await reconcileOwnerLinksForFirstOfficer(jobDeps(now), ORG)).toEqual({ recorded: 0, unreadable: 0, skipped: null })
      expect(reads()).toBe(asked)
      expect(await linked()).toHaveLength(1)
      expect((await bare.events.verify(ORG)).ok).toBe(true)
    }, 120_000)

    it('the first officer run writes as its own actor and summary (gaps pass)', async () => {
      const { linked, jobDeps, bare } = await setUp({ officer: false, linkedAtSumsub: true })
      await bare.memberships.insert(ORG, { userId: OFFICER.userId, role: 'officer', mfaRequired: true })
      expect(await reconcileOwnerLinksForFirstOfficer(jobDeps(new Date()), ORG)).toEqual({ recorded: 1, unreadable: 0, skipped: null })
      expect((await linked())[0]).toMatchObject({ actor: `system:${FIRST_OFFICER_ACTOR}`, summary: FIRST_OFFICER_LINK_SUMMARY, officerOnly: true })
    }, 120_000)

    it('owner links pass: a link holder writes its link officer-only; with only the owner left nobody is read as, nothing is written, and the first officer finds it recorded', async () => {
      const { system, linked, seenByAgent, holderOf, owner, company, bare, jobDeps } = await setUp({ officer: true, linkedAtSumsub: false })
      if (db === null) throw new Error('no database')
      await db.superuser(`insert into auth.users (id) values ($1::uuid)`, [OWNER.userId])
      await bare.memberships.insert(ORG, { userId: OWNER.userId, role: 'owner', mfaRequired: true })
      const countAll = async () => Number((await db!.superuser(`select count(*)::int as n from public.events where org_id = $1 and kind = 'verification.owner_linked'`, [ORG]))[0]?.['n'])

      /* A link holder (the service store, as context.ts builds it) records its link officer-only, as itself. */
      expect(await linkProviderOwners(holderOf(owner.id), owner, OWNER_REF, { wait: async () => {} })).toEqual({ linked: 1, failed: 0 })
      const events = await linked()
      expect(events).toHaveLength(1)
      expect(events[0]?.officerOnly).toBe(true)
      expect(events[0]?.actor.startsWith('link:')).toBe(true)
      expect(await seenByAgent()).toBe(0)

      /* The officer leaves; the owner stays. Before this pass the owner was read as; now nobody is. */
      const officerRow = (await bare.memberships.list(ORG)).find((row) => row.userId === OFFICER.userId)
      if (officerRow === undefined) throw new Error('no officer row')
      await bare.memberships.remove(ORG, officerRow.id)
      expect(await system.ownerLinkHashes(ORG, company.id)).toBeNull()
      /* The one write defers, and a second check by the link holder writes nothing. */
      expect(await system.recordOwnerLink(ORG, company.id, { actor: 'link:demo', summary: 'Demo', payloadHash: events[0]?.payloadHash ?? '', at: new Date().toISOString() })).toBe('deferred_no_officer')
      expect(await linkProviderOwners(holderOf(owner.id), owner, OWNER_REF, { wait: async () => {} })).toEqual({ linked: 1, failed: 0 })
      expect(await countAll()).toBe(1)

      /* A new officer is named: the record already holds the link. */
      await bare.memberships.insert(ORG, { userId: OFFICER.userId, role: 'officer', mfaRequired: true })
      expect(await reconcileOwnerLinksForFirstOfficer(jobDeps(new Date()), ORG)).toEqual({ recorded: 0, unreadable: 0, skipped: null })
      expect(await countAll()).toBe(1)
      expect(await system.ownerLinkHashes(ORG, company.id)).toEqual([events[0]?.payloadHash])
      expect((await bare.events.verify(ORG)).ok).toBe(true)
    }, 120_000)
  })
}

suite('companyStructureChanged webhook and owner link hashes (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('companyStructureChanged webhook and owner link hashes (Postgres server)', () => createServerTestDatabase(serverUrl))
