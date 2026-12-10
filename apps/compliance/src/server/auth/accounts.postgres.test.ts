/**
 * The accounts gateway in supabase mode, through the real use-cases on a
 * store bound to the signed-in person, on PGlite with every migration and,
 * when IDENTLAYER_TEST_DATABASE_URL names a throwaway Postgres server
 * (docs/SUPABASE.md), on that server too:
 *
 *  - the owner names a new compliance officer during onboarding: the person
 *    comes from the accounts gateway (an invitation; here the fake sign-in
 *    provider's people), their membership and the approval go through the
 *    owner's own store under row-level security, and the named-officer rules
 *    hold;
 *  - a lost second factor is reset only after the person asked from their
 *    own session and another owner, past their own second factor, approved.
 *
 * Supabase Auth itself is not reached: the fake stands in for it, and adds
 * each new person to auth.users, as Supabase Auth would.
 */
import { approvedRowId, type Caller, type Store } from '@identlayer/core'
import { createPostgresStore } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL, TEST_CLOCK } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { createMemoryGateways } from '../gateways'
import { createSystemPort } from '../system'
import {
  approveSecondFactorReset,
  chooseSector,
  officerApprovalForOrg,
  onboardingForOwner,
  recordDecision,
  saveOrganisationDetails,
  secondFactorResetsForOwner,
  submitOfficerApproval,
  UseCaseError,
  type Ctx,
} from '../usecases'
import { createFakeAccounts } from './accounts'
import { storeBoundToPerson } from './bound-store'
import { createFakeAuthProvider, createMemoryFakeAuthBackend, type FakeAuthBackend } from './fake-provider'
import { totpCode } from './totp'

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46])
const PASSWORD = 'a long demo password for a test'
const OWNER = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f'
const SECOND_OWNER = '4d5e6f7a-8b9c-4dae-9f10-2b3c4d5e6f7a'
const AGENT = '5e6f7a8b-9cad-4ebf-a021-3c4d5e6f7a8b'

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return error instanceof Error ? `${error.name}: ${error.message}` : 'error'
  }
}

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
      const backend: FakeAuthBackend = createMemoryFakeAuthBackend({
        users: [
          { id: OWNER, email: 'owner@demo-accounts.test', password: PASSWORD, displayName: 'Demo Accounts Owner', totp: null },
          { id: SECOND_OWNER, email: 'owner2@demo-accounts.test', password: PASSWORD, displayName: 'Demo Accounts Second Owner', totp: null },
          { id: AGENT, email: 'agent@demo-accounts.test', password: PASSWORD, displayName: 'Demo Accounts Agent', totp: null },
        ],
        sessions: {},
      })
      for (const userId of [OWNER, SECOND_OWNER, AGENT]) await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [userId])
      const createAuthUser = async (userId: string) => {
        await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [userId])
      }
      const memory = createMemoryGateways()
      const gateways = { ...memory, accounts: createFakeAccounts({ backend, createAuthUser, now: () => TEST_CLOCK }) }
      const system = createSystemPort(bare)

      /* Sign-up as the app runs it, then the onboarding steps before the officer. */
      const { orgId } = await system.createOrganisation({ name: 'Demo Accounts Brokerage', at: TEST_CLOCK })
      expect(await system.addFirstOwner({ orgId, userId: OWNER, at: TEST_CLOCK })).toBe('added')
      await bare.memberships.insert(orgId, { userId: SECOND_OWNER, role: 'owner', mfaRequired: true })
      await bare.memberships.insert(orgId, { userId: AGENT, role: 'agent', mfaRequired: false })
      const as = (who: Caller, aal: 'aal1' | 'aal2'): Ctx =>
        buildUserCtx({ store: storeBoundToPerson(opened.client, { userId: who.userId, aal }), gateways, baseUrl: TEST_BASE_URL, now: TEST_CLOCK, system }, who)
      const owner: Caller = { userId: OWNER, orgId, role: 'owner', orgType: 'brokerage' }
      await saveOrganisationDetails(as(owner, 'aal2'), { name: 'Demo Accounts Brokerage', tradeLicenceNumber: 'DEMO-TL-9401', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
      await chooseSector(as(owner, 'aal2'), { sectorPackId: 'ae.real_estate' })
      return { bare, backend, gateways, system, orgId, owner, as, opened }
    }

    it('names a new officer in supabase mode, through the owner\'s own store, under the named-officer rules', async () => {
      const { bare, backend, system, orgId, owner, as } = await setUp()
      const { submissionId } = await submitOfficerApproval(as(owner, 'aal2'), {
        officer: { kind: 'new', name: 'Demo Accounts Officer', email: 'Officer@Demo-Accounts.test' },
        supervisorReference: 'DEMO-MOET-9401',
        contentType: 'application/pdf',
        bytes: PDF,
      })
      const invited = backend.read().users.find((user) => user.email === 'officer@demo-accounts.test')
      if (invited === undefined) throw new Error('no invited person')
      expect(invited.password).toBe('')
      const membership = (await bare.memberships.list(orgId)).find((row) => row.userId === invited.id)
      expect(membership).toMatchObject({ role: 'officer', mfaRequired: true })
      const [upload] = await bare.officerApprovals.list(orgId)
      expect(upload).toMatchObject({ id: submissionId, userId: invited.id, approvedAt: null })
      expect(substrVersion(submissionId)).not.toBe('5')
      expect((await onboardingForOwner(as(owner, 'aal2'))).officer).toMatchObject({ officerName: 'Demo Accounts Officer', status: 'submitted' })

      /* The same address again is refused, and nothing is written. */
      const before = { members: (await bare.memberships.list(orgId)).length, people: backend.read().users.length }
      expect(await code(submitOfficerApproval(as(owner, 'aal2'), { officer: { kind: 'new', name: 'Demo Again', email: 'officer@demo-accounts.test' }, contentType: 'application/pdf', bytes: PDF }))).not.toBe('ok')
      expect((await bare.memberships.list(orgId)).length).toBe(before.members)
      expect(backend.read().users.length).toBe(before.people)

      /* Only the owner names the officer: an agent cannot, and an owner whose session has not passed the second factor writes nothing. */
      const agent: Caller = { userId: AGENT, orgId, role: 'agent', orgType: 'brokerage' }
      expect(await code(submitOfficerApproval(as(agent, 'aal1'), { officer: { kind: 'new', name: 'Demo Sneaky', email: 'sneaky@demo-accounts.test' }, contentType: 'application/pdf', bytes: PDF }))).toBe('not_permitted')

      /* Decisions stay closed until the platform accepts the upload; then the named officer, and only them, decides. */
      const officer: Caller = { userId: invited.id, orgId, role: 'officer', orgType: 'brokerage' }
      expect((await officerApprovalForOrg(as(officer, 'aal2'))).status).toBe('submitted')
      expect(await system.recordOfficerApprovalCheck({ orgId, submissionId, outcome: 'approved', reason: null, actorUserId: OWNER, at: TEST_CLOCK })).toBe('recorded')
      expect((await bare.officerApprovals.list(orgId)).map((row) => row.id)).toEqual([submissionId, approvedRowId(submissionId)])
      expect((await officerApprovalForOrg(as(officer, 'aal2'))).status).toBe('approved')
      const party = await bare.parties.insert(orgId, { kind: 'individual', displayName: 'Demo Accounts Buyer', residenceCountry: 'AE', nationalityCountry: 'AE', sumsubApplicantId: null, riskRating: null, status: 'invited' })
      expect(await code(recordDecision(as(officer, 'aal2'), { subjectType: 'party', subjectId: party.id, decision: 'hold', reason: 'Demo reason' }))).toBe('ok')
      expect(await code(recordDecision(as(owner, 'aal2'), { subjectType: 'party', subjectId: party.id, decision: 'hold', reason: 'Demo reason' }))).toBe('not_permitted')
    }, 180_000)

    it('refuses to name a new officer when no accounts gateway is set up, and writes nothing', async () => {
      const { bare, gateways, system, orgId, owner, opened } = await setUp()
      const closed = { ...gateways, accounts: (await import('../gateways/accounts')).createSupabaseAccounts() }
      const ctx = buildUserCtx({ store: storeBoundToPerson(opened.client, { userId: OWNER, aal: 'aal2' }), gateways: closed, baseUrl: TEST_BASE_URL, now: TEST_CLOCK, system }, owner)
      expect(await code(submitOfficerApproval(ctx, { officer: { kind: 'new', name: 'Demo Officer', email: 'officer2@demo-accounts.test' }, contentType: 'application/pdf', bytes: PDF }))).toBe('not_configured')
      expect((await bare.memberships.list(orgId)).map((row) => row.role).sort()).toEqual(['agent', 'owner', 'owner'])
      expect(await bare.officerApprovals.list(orgId)).toEqual([])
    }, 180_000)

    it('resets a lost second factor only after the person asked and another owner approved, and logs each step', async () => {
      const { bare, backend, gateways, system, orgId, owner, as } = await setUp()
      /* The second owner has an authenticator app, and loses it. */
      let cookie: string | null = null
      const now = new Date('2026-12-09T09:00:00.000Z')
      const auth = createFakeAuthProvider({ backend, token: { get: () => cookie, set: (value) => (cookie = value) }, now: () => now })
      expect(await auth.signInWithPassword('owner2@demo-accounts.test', PASSWORD)).toEqual({ ok: true, userId: SECOND_OWNER })
      const started = await auth.startTotpEnrolment()
      if (!started.ok) throw new Error('enrolment refused')
      expect(await auth.verifyTotp(totpCode(started.secret, now), started.factorId)).toEqual({ ok: true })
      await auth.signOut()
      expect(await auth.signInWithPassword('owner2@demo-accounts.test', PASSWORD)).toEqual({ ok: true, userId: SECOND_OWNER })
      expect(await auth.secondFactorStep()).toBe('verify')

      const secondOwner: Caller = { userId: SECOND_OWNER, orgId, role: 'owner', orgType: 'brokerage' }
      /* Nobody can reset without a request: there is nothing to approve. */
      const membership = (await bare.memberships.list(orgId)).find((row) => row.userId === SECOND_OWNER)
      if (membership === undefined) throw new Error('no membership')
      expect(await code(approveSecondFactorReset(as(owner, 'aal2'), { membershipId: membership.id }, { aal: 'aal2' }))).toBe('not_found')

      /* The person asks, from their own session at aal1. Asking twice does not add a second request. */
      expect(await system.requestSecondFactorReset({ orgId, userId: SECOND_OWNER, at: TEST_CLOCK })).toBe('recorded')
      expect(await system.requestSecondFactorReset({ orgId, userId: SECOND_OWNER, at: TEST_CLOCK })).toBe('waiting')
      expect(await system.requestSecondFactorReset({ orgId: crypto.randomUUID(), userId: SECOND_OWNER, at: TEST_CLOCK })).toBe('not_member')

      /* They cannot approve their own request, not even past a second factor; an agent cannot; the owner at aal1 cannot. */
      expect(await code(approveSecondFactorReset(as(secondOwner, 'aal2'), { membershipId: membership.id }, { aal: 'aal2' }))).toBe('not_permitted')
      expect(await code(approveSecondFactorReset(as({ userId: AGENT, orgId, role: 'agent', orgType: 'brokerage' }, 'aal1'), { membershipId: membership.id }, { aal: 'aal1' }))).toBe('not_permitted')
      expect(await code(approveSecondFactorReset(as(owner, 'aal1'), { membershipId: membership.id }, { aal: 'aal1' }))).not.toBe('ok')
      expect(backend.read().users.find((user) => user.id === SECOND_OWNER)?.totp?.verified).toBe(true)

      /* The owner sees the request, and approves it. */
      const listed = await secondFactorResetsForOwner(as(owner, 'aal2'))
      expect(listed.requests).toEqual([{ membershipId: membership.id, role: 'owner', name: 'Demo Accounts Second Owner', requestedAt: expect.any(String), status: 'waiting', mayApprove: true, approvableHere: true }])
      expect((await secondFactorResetsForOwner(as(secondOwner, 'aal2'))).requests[0]?.mayApprove).toBe(false)
      expect(await approveSecondFactorReset(as(owner, 'aal2'), { membershipId: membership.id }, { aal: 'aal2' })).toEqual({ reset: 'removed' })
      expect(backend.read().users.find((user) => user.id === SECOND_OWNER)?.totp).toBeNull()
      /* Their open session ended; at the next sign-in they set up a new app. */
      expect(await auth.currentUser()).toBeNull()
      expect(await auth.signInWithPassword('owner2@demo-accounts.test', PASSWORD)).toEqual({ ok: true, userId: SECOND_OWNER })
      expect(await auth.secondFactorStep()).toBe('enrol')

      /* Done once: a second approval finds nothing waiting. */
      expect(await code(approveSecondFactorReset(as(owner, 'aal2'), { membershipId: membership.id }, { aal: 'aal2' }))).toBe('not_found')
      expect((await secondFactorResetsForOwner(as(owner, 'aal2'))).requests).toEqual([])

      /* The chain holds the request by the person, then the approval and the reset by the owner. */
      const chain = (await bare.events.list({ userId: OWNER, orgId, role: 'owner', orgType: 'brokerage' }, orgId, { subjectType: 'membership', subjectId: membership.id }))
        .filter((event) => event.kind.startsWith('second_factor.'))
        .sort((a, b) => ('seq' in a ? a.seq : 0) - ('seq' in b ? b.seq : 0))
        .map((event) => [event.kind, event.actor])
      expect(chain).toEqual([
        ['second_factor.reset_requested', SECOND_OWNER],
        ['second_factor.reset_approved', OWNER],
        ['second_factor.reset_done', OWNER],
      ])
      expect(await bare.events.verify(orgId)).toMatchObject({ ok: true })
      expect(gateways.accounts.mode).toBe('supabase')
    }, 180_000)

    it('never lets an owner reset the second factor of someone who also belongs to another organisation', async () => {
      const { bare, backend, system, orgId, owner, as } = await setUp()
      /* The agent here is also the compliance officer of another brokerage. Their authenticator app guards that one too. */
      const other = await system.createOrganisation({ name: 'Demo Other Brokerage', at: TEST_CLOCK })
      await bare.memberships.insert(other.orgId, { userId: AGENT, role: 'officer', mfaRequired: true })
      let cookie: string | null = null
      const now = new Date('2026-12-09T09:00:00.000Z')
      const auth = createFakeAuthProvider({ backend, token: { get: () => cookie, set: (value) => (cookie = value) }, now: () => now })
      expect(await auth.signInWithPassword('agent@demo-accounts.test', PASSWORD)).toEqual({ ok: true, userId: AGENT })
      const started = await auth.startTotpEnrolment()
      if (!started.ok) throw new Error('enrolment refused')
      expect(await auth.verifyTotp(totpCode(started.secret, now), started.factorId)).toEqual({ ok: true })

      /* With the agent's password alone, someone asks here; the owner of this brokerage approves. */
      expect(await system.requestSecondFactorReset({ orgId, userId: AGENT, at: TEST_CLOCK })).toBe('recorded')
      const membership = (await bare.memberships.list(orgId)).find((row) => row.userId === AGENT)
      if (membership === undefined) throw new Error('no membership')
      expect((await secondFactorResetsForOwner(as(owner, 'aal2'))).requests[0]).toMatchObject({ mayApprove: false, approvableHere: false })
      expect(await code(approveSecondFactorReset(as(owner, 'aal2'), { membershipId: membership.id }, { aal: 'aal2' }))).toBe('not_permitted')
      /* The app is untouched, so the other brokerage's officer still needs it, and no approval is on record. */
      expect(backend.read().users.find((user) => user.id === AGENT)?.totp?.verified).toBe(true)
      const kinds = (await bare.events.list({ userId: OWNER, orgId, role: 'owner', orgType: 'brokerage' }, orgId, { subjectType: 'membership', subjectId: membership.id })).map((event) => event.kind)
      expect(kinds).not.toContain('second_factor.reset_approved')
    }, 180_000)

    it('refuses a reset when the lookup of the person\'s organisations answers nothing, rather than reading that as "only here"', async () => {
      const { bare, backend, gateways, system, orgId, owner, opened } = await setUp()
      expect(await system.requestSecondFactorReset({ orgId, userId: AGENT, at: TEST_CLOCK })).toBe('recorded')
      const membership = (await bare.memberships.list(orgId)).find((row) => row.userId === AGENT)
      if (membership === undefined) throw new Error('no membership')
      /* A lookup that cannot see the person (an id it does not read, a broken query) must not open the reset. */
      const blind = createSystemPort(bare, { organisationsOfPerson: async () => [] })
      const ctx = buildUserCtx({ store: storeBoundToPerson(opened.client, { userId: OWNER, aal: 'aal2' }), gateways, baseUrl: TEST_BASE_URL, now: TEST_CLOCK, system: blind }, owner)
      expect((await secondFactorResetsForOwner(ctx)).requests[0]).toMatchObject({ mayApprove: false, approvableHere: false })
      expect(await code(approveSecondFactorReset(ctx, { membershipId: membership.id }, { aal: 'aal2' }))).toBe('not_permitted')
      expect(backend.read().users.find((user) => user.id === AGENT)?.totp).toBeNull()
      const kinds = (await bare.events.list({ userId: OWNER, orgId, role: 'owner', orgType: 'brokerage' }, orgId, { subjectType: 'membership', subjectId: membership.id })).map((event) => event.kind)
      expect(kinds).not.toContain('second_factor.reset_approved')
    }, 180_000)

    it('sends no invitation when an owner who has not passed the second factor names a new officer', async () => {
      const { bare, backend, orgId, owner, as } = await setUp()
      const people = backend.read().users.length
      expect(await code(submitOfficerApproval(as(owner, 'aal1'), { officer: { kind: 'new', name: 'Demo Early Officer', email: 'early@demo-accounts.test' }, contentType: 'application/pdf', bytes: PDF }))).not.toBe('ok')
      expect(backend.read().users.length).toBe(people)
      expect(await bare.officerApprovals.list(orgId)).toEqual([])
    }, 180_000)
  })
}

function substrVersion(id: string): string {
  return id.charAt(14)
}

suite('accounts in supabase mode (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  suite('accounts in supabase mode (Postgres server)', () => createServerTestDatabase(serverUrl))
}
