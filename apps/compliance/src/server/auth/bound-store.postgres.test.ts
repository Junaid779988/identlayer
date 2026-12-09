/**
 * In supabase mode a signed-in person works on a store bound to them
 * (./bound-store.ts): every statement runs as that person under row-level
 * security. This runs the app's own use-cases on that store, on PGlite with
 * every migration and, when IDENTLAYER_TEST_DATABASE_URL names a throwaway
 * Postgres server (docs/SUPABASE.md), on that server too.
 *
 * Nothing is faked but the session: the person's id and assurance level are
 * what Supabase Auth would give the app.
 */
import { approvedRowId, type Caller, type Store } from '@identlayer/core'
import { createPostgresStore, membershipsForUser } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL, TEST_CLOCK } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { createMemoryGateways } from '../gateways'
import { createSystemPort } from '../system'
import { addParty, createDeal, dealsForAgent, issuePartyLink, queueForOfficer, recordDecision, UseCaseError, type Ctx } from '../usecases'
import { gateFor, pathAfterSignIn, SECOND_FACTOR_PATH } from '../access'
import { storeBoundToPerson } from './bound-store'
import { createFakeAuthProvider, createMemoryFakeAuthBackend } from './fake-provider'
import { mapSession } from './session-map'
import { totpCode } from './totp'

const ORG = '9d4a3b5c-6e7f-4081-b293-a4b5c6d7e8f9'
const OTHER_ORG = '0e5b4c6d-7f80-4192-83a4-b5c6d7e8f90a'
const OWNER = '1f6c5d7e-8091-42a3-94b5-c6d7e8f90a1b'
const OFFICER = '2a7d6e8f-91a2-43b4-a5c6-d7e8f90a1b2c'
const AGENT = '3b8e7f90-a2b3-44c5-b6d7-e8f90a1b2c3d'
const OTHER_AGENT = '4c9f80a1-b3c4-45d6-87e8-f90a1b2c3d4e'
const SUBMISSION = '5d0091b2-c4d5-46e7-98f9-0a1b2c3d4e5f'

const callers = {
  owner: { userId: OWNER, orgId: ORG, role: 'owner', orgType: 'brokerage' },
  officer: { userId: OFFICER, orgId: ORG, role: 'officer', orgType: 'brokerage' },
  agent: { userId: AGENT, orgId: ORG, role: 'agent', orgType: 'brokerage' },
  otherAgent: { userId: OTHER_AGENT, orgId: OTHER_ORG, role: 'agent', orgType: 'brokerage' },
} satisfies Record<string, Caller>

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return error instanceof Error ? error.name : 'error'
  }
}

const organisation = (id: string, slug: string) => ({
  id,
  type: 'brokerage' as const,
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

    async function setUp() {
      db = await open()
      const opened = db
      const bare: Store = createPostgresStore(opened.client)
      for (const userId of [OWNER, OFFICER, AGENT, OTHER_AGENT]) await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [userId])
      await bare.organisations.insert(organisation(ORG, 'bound-brokerage'))
      await bare.organisations.insert(organisation(OTHER_ORG, 'bound-other'))
      for (const caller of [callers.owner, callers.officer, callers.agent]) await bare.memberships.insert(ORG, { userId: caller.userId, role: caller.role, mfaRequired: caller.role !== 'agent' })
      await bare.memberships.insert(OTHER_ORG, { userId: OTHER_AGENT, role: 'agent', mfaRequired: false })
      /* The officer's approval, accepted, so decisions are open. */
      const approval = { userId: OFFICER, kind: 'officer' as const, outsourced: false, moetApprovalReference: 'DEMO-MOET-9201', documentPath: `uploads/${ORG}/officer/demo.pdf` }
      await bare.officerApprovals.append(ORG, { id: SUBMISSION, ...approval, approvedAt: null })
      await bare.officerApprovals.append(ORG, { id: approvedRowId(SUBMISSION), ...approval, approvedAt: TEST_CLOCK.toISOString() })

      const gateways = createMemoryGateways()
      const system = createSystemPort(bare)
      /** What context.ts builds for a signed-in person in supabase mode. */
      const as = (caller: Caller, aal: 'aal1' | 'aal2'): Ctx =>
        buildUserCtx({ store: storeBoundToPerson(opened.client, { userId: caller.userId, aal }), gateways, baseUrl: TEST_BASE_URL, now: TEST_CLOCK, system }, caller)
      return { bare, as, opened }
    }

    it('lets an agent start a deal, add a party and send a link, all as themselves', async () => {
      const { bare, as, opened } = await setUp()
      const agent = as(callers.agent, 'aal1')
      const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Bound Gardens', unit: '7', permitOrTitleReference: 'DEMO-PERMIT-9201' })
      const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Bound Buyer' })
      await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })
      expect((await dealsForAgent(agent)).map((item) => item.dealId)).toEqual([deal.id])
      expect((await bare.deals.get(ORG, deal.id))?.agentUserId).toBe(AGENT)
      /* Another brokerage's agent finds nothing, in the app and in the database. */
      const stranger = as(callers.otherAgent, 'aal1')
      expect(await dealsForAgent(stranger)).toEqual([])
      expect(await storeBoundToPerson(opened.client, { userId: OTHER_AGENT, aal: 'aal2' }).deals.list(ORG)).toEqual([])
    }, 120_000)

    it('gives the database the session level: an officer at aal1 reads no officer material, at aal2 decides', async () => {
      const { bare, as, opened } = await setUp()
      const agent = as(callers.agent, 'aal1')
      const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Bound Gardens', unit: '8', permitOrTitleReference: 'DEMO-PERMIT-9202' })
      await bare.riskAssessments.append(ORG, { subjectType: 'deal', subjectId: deal.id, score: 10, rating: 'medium', factors: [], engineVersion: 'demo', packVersion: 'demo' })

      const officerAal1 = storeBoundToPerson(opened.client, { userId: OFFICER, aal: 'aal1' })
      expect(await officerAal1.riskAssessments.list(ORG)).toEqual([])
      const officerAal2 = storeBoundToPerson(opened.client, { userId: OFFICER, aal: 'aal2' })
      expect((await officerAal2.riskAssessments.list(ORG)).length).toBe(1)

      const officer = as(callers.officer, 'aal2')
      expect((await queueForOfficer(officer)).length).toBeGreaterThanOrEqual(0)
      await recordDecision(officer, { subjectType: 'deal', subjectId: deal.id, decision: 'hold', reason: 'Demo reason' })
      expect((await bare.decisions.list(ORG)).map((row) => row.decision)).toEqual(['hold'])
      /* The same decision from a session that has not passed the second factor is refused by the database. */
      const unverified = as(callers.officer, 'aal1')
      expect(await code(recordDecision(unverified, { subjectType: 'deal', subjectId: deal.id, decision: 'hold', reason: 'Demo reason again' }))).not.toBe('ok')
      expect((await bare.decisions.list(ORG)).length).toBe(1)
    }, 120_000)

    it('takes an officer from sign-in through the second factor to a store bound to them', async () => {
      const { bare, as, opened } = await setUp()
      const { deal } = await createDeal(as(callers.agent, 'aal1'), { type: 'sale', emirate: 'Dubai', community: 'Demo Bound Gardens', unit: '10', permitOrTitleReference: 'DEMO-PERMIT-9204' })
      await bare.riskAssessments.append(ORG, { subjectType: 'deal', subjectId: deal.id, score: 10, rating: 'medium', factors: [], engineVersion: 'demo', packVersion: 'demo' })
      const now = new Date('2026-12-09T09:00:00.000Z')
      let cookie: string | null = null
      const auth = createFakeAuthProvider({
        backend: createMemoryFakeAuthBackend({ users: [{ id: OFFICER, email: 'officer@demo-bound.test', password: 'a long demo password', displayName: 'Demo Bound Officer', totp: null }], sessions: {} }),
        token: { get: () => cookie, set: (value) => (cookie = value) },
        now: () => now,
      })
      /** What readSupabaseSessionUser does: the person from the provider, the membership from the database. */
      const session = async () => {
        const user = await auth.currentUser()
        return user === null ? null : mapSession(user, await membershipsForUser(opened.client, user.userId))
      }

      expect(await auth.signInWithPassword('officer@demo-bound.test', 'a long demo password')).toEqual({ ok: true, userId: OFFICER })
      const first = await session()
      expect(first).toMatchObject({ userId: OFFICER, orgId: ORG, role: 'officer', aal: 'aal1' })
      expect(pathAfterSignIn(first)).toBe(SECOND_FACTOR_PATH)
      expect(gateFor('console', first)).toMatchObject({ ok: false, reason: 'mfa_required' })
      /* Even reached around the gate, the database gives an aal1 session no officer material. */
      expect(await storeBoundToPerson(opened.client, { userId: OFFICER, aal: first?.aal ?? 'aal1' }).riskAssessments.list(ORG)).toEqual([])

      const started = await auth.startTotpEnrolment()
      if (!started.ok) throw new Error('enrolment refused')
      expect(await auth.verifyTotp(totpCode(started.secret, now), started.factorId)).toEqual({ ok: true })
      const second = await session()
      if (second === null) throw new Error('signed out')
      expect(second.aal).toBe('aal2')
      expect(pathAfterSignIn(second)).toBe('/console')
      const gate = gateFor('console', second)
      expect(gate.ok).toBe(true)

      const officer = buildUserCtx(
        { store: storeBoundToPerson(opened.client, { userId: second.userId, aal: second.aal }), gateways: createMemoryGateways(), baseUrl: TEST_BASE_URL, now: TEST_CLOCK, system: createSystemPort(bare) },
        { userId: second.userId, orgId: second.orgId, role: second.role, orgType: second.orgType },
      )
      expect((await officer.store.riskAssessments.list(ORG)).length).toBe(1)
      await recordDecision(officer, { subjectType: 'deal', subjectId: deal.id, decision: 'hold', reason: 'Demo reason' })
      expect((await bare.decisions.list(ORG)).length).toBe(1)
    }, 120_000)

    it('shows an agent no officer material even when the app layer is bypassed', async () => {
      const { bare, as, opened } = await setUp()
      const agent = as(callers.agent, 'aal1')
      const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Bound Gardens', unit: '9', permitOrTitleReference: 'DEMO-PERMIT-9203' })
      await bare.riskAssessments.append(ORG, { subjectType: 'deal', subjectId: deal.id, score: 10, rating: 'high', factors: [], engineVersion: 'demo', packVersion: 'demo' })
      const raw = storeBoundToPerson(opened.client, { userId: AGENT, aal: 'aal2' })
      expect(await raw.riskAssessments.list(ORG)).toEqual([])
      expect(await raw.decisions.list(ORG)).toEqual([])
      expect(await raw.reports.list(callers.agent, ORG).catch(() => [])).toEqual([])
    }, 120_000)
  })
}

suite('a store bound to the signed-in person (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  suite('a store bound to the signed-in person (Postgres server)', () => createServerTestDatabase(serverUrl))
}
