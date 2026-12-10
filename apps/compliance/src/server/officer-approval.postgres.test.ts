/**
 * Accepting an officer approval on the Postgres store, through the real
 * use-cases and the real system port, on PGlite with every migration and,
 * when IDENTLAYER_TEST_DATABASE_URL names a throwaway Postgres server (see
 * docs/SUPABASE.md), on that server with the migrations applied as the
 * non-superuser `postgres` role, as on Supabase.
 *
 * Only the accounts gateway is replaced: in supabase mode Supabase Auth makes
 * the person, so the stand-in here makes a uuid and the auth.users row the
 * database needs, as Supabase Auth would. Nothing else is faked.
 *
 * What it proves: the approved row's id (approvedRowId, derived from the
 * submission) is one the database takes; the accepted approval opens
 * decisions; a decision recorded after it is stored by the database; a
 * second acceptance is refused and writes nothing; and the approval rows stay
 * append-only.
 */
import { randomUUID } from 'node:crypto'
import { approvedRowId, OfficerApprovalWaitingError, type Role, type Store } from '@identlayer/core'
import { createPostgresStore, sqlState } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL, TEST_CLOCK } from '../test/harness'
import { buildUserCtx, type CtxBase } from './ctx-factory'
import { createMemoryGateways, type LocalGateways } from './gateways'
import type { AccountsGateway } from './gateways/types'
import { storeBoundToPerson } from './auth/bound-store'
import { createSystemPort } from './system'
import {
  addSampleDeal,
  approvalsForPlatform,
  chooseSector,
  officerApprovalForOrg,
  recordDecision,
  reviewOfficerApproval,
  saveOrganisationDetails,
  submitOfficerApproval,
  UseCaseError,
  type Ctx,
} from './usecases'

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46])
const OWNER = '6a1f0d2e-3b4c-4d5e-8f60-718293a4b5c6'
const PLATFORM_ORG = '7b2e1f3a-4c5d-4e6f-9071-8293a4b5c6d7'
const PLATFORM_ADMIN = '8c3f2a4b-5d6e-4f70-a182-93a4b5c6d7e8'

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
}

/** The local accounts gateway, except that a new person gets a uuid and a row in auth.users, as Supabase Auth would give them. */
function uuidAccounts(db: TestDatabase, local: AccountsGateway): AccountsGateway {
  const byUuid = new Map<string, Awaited<ReturnType<AccountsGateway['create']>>>()
  return {
    ...local,
    async create(input) {
      const made = await local.create(input)
      const userId = randomUUID()
      await db.superuser(`insert into auth.users (id) values ($1::uuid)`, [userId])
      byUuid.set(userId, { ...made, userId })
      return { ...made, userId }
    },
    async get(userId) {
      return byUuid.get(userId) ?? null
    },
    async findByEmail(email) {
      return [...byUuid.values()].find((row) => row.email === email.trim().toLowerCase()) ?? null
    },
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
      const store: Store = createPostgresStore(opened.client)
      const memory: LocalGateways = createMemoryGateways()
      const gateways: LocalGateways = { ...memory, accounts: uuidAccounts(opened, memory.accounts) }
      const system = createSystemPort(store)
      const base = (): CtxBase => ({ store, gateways, baseUrl: TEST_BASE_URL, now: TEST_CLOCK, system })
      const as = (userId: string, orgId: string, role: Role, orgType: 'brokerage' | 'platform' = 'brokerage'): Ctx => buildUserCtx(base(), { userId, orgId, role, orgType })

      for (const userId of [OWNER, PLATFORM_ADMIN]) await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [userId])
      await store.organisations.insert({
        id: PLATFORM_ORG,
        type: 'platform',
        name: 'Demo Platform',
        slug: 'demo-platform',
        tradeLicenceNumber: null,
        licensingAuthority: null,
        jurisdictionKind: null,
        goamlOrgReference: null,
        branding: {},
        sectorPackIds: [],
        plan: null,
      })
      await store.memberships.insert(PLATFORM_ORG, { userId: PLATFORM_ADMIN, role: 'admin', mfaRequired: true })

      /* Sign-up and onboarding as the app runs them. */
      const { orgId } = await system.createOrganisation({ name: 'Demo Approval Brokerage', at: TEST_CLOCK })
      expect(await system.addFirstOwner({ orgId, userId: OWNER, at: TEST_CLOCK })).toBe('added')
      const owner = as(OWNER, orgId, 'owner')
      await saveOrganisationDetails(owner, { name: 'Demo Approval Brokerage', tradeLicenceNumber: 'DEMO-TL-9101', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
      await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
      const { submissionId } = await submitOfficerApproval(owner, {
        officer: { kind: 'new', name: 'Demo Approval Officer', email: 'officer@demo-approval.test' },
        supervisorReference: 'DEMO-MOET-9101',
        contentType: 'application/pdf',
        bytes: PDF,
      })
      const account = await gateways.accounts.findByEmail('officer@demo-approval.test')
      if (account === null) throw new Error('no officer account')
      return { store, orgId, owner, submissionId, officer: as(account.userId, orgId, 'officer'), admin: as(PLATFORM_ADMIN, PLATFORM_ORG, 'admin', 'platform'), db: opened }
    }

    it('accepts the upload, opens decisions, and stores the decision made after it', async () => {
      const { store, orgId, owner, submissionId, officer, admin } = await setUp()
      const { dealId } = await addSampleDeal(owner)
      expect((await officerApprovalForOrg(officer)).status).toBe('submitted')
      expect(await code(recordDecision(officer, { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo reason' }))).toBe('blocked')
      expect(await store.decisions.list(orgId)).toEqual([])

      expect((await approvalsForPlatform(admin)).find((item) => item.orgId === orgId)).toMatchObject({ waiting: true })
      expect(await reviewOfficerApproval(admin, { orgId, submissionId, outcome: 'approved' })).toEqual({ outcome: 'approved' })

      const rows = await store.officerApprovals.list(orgId)
      expect(rows.map((row) => row.id)).toEqual([submissionId, approvedRowId(submissionId)])
      expect(rows[1]).toMatchObject({ userId: rows[0]?.userId, moetApprovalReference: 'DEMO-MOET-9101', approvedAt: TEST_CLOCK.toISOString() })
      const view = await officerApprovalForOrg(officer)
      expect(view).toMatchObject({ status: 'approved', mayDecide: true })

      await recordDecision(officer, { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo reason' })
      expect((await store.decisions.list(orgId)).map((row) => row.decision)).toEqual(['hold'])
      /* The organisation's record says who checked it; the platform's record says so too. */
      expect((await store.events.list({ userId: PLATFORM_ADMIN, orgId: PLATFORM_ORG, role: 'admin', orgType: 'platform' }, PLATFORM_ORG)).map((event) => event.kind)).toContain('platform.officer_approval_accepted')
    }, 120_000)

    it('refuses a second acceptance and writes nothing', async () => {
      const { store, orgId, submissionId, admin } = await setUp()
      await reviewOfficerApproval(admin, { orgId, submissionId, outcome: 'approved' })
      const before = await store.officerApprovals.list(orgId)
      expect(await code(reviewOfficerApproval(admin, { orgId, submissionId, outcome: 'approved' }))).toBe('conflict')
      expect(await code(reviewOfficerApproval(admin, { orgId, submissionId: randomUUID(), outcome: 'approved' }))).toBe('conflict')
      expect(await store.officerApprovals.list(orgId)).toEqual(before)
    }, 120_000)

    it('keeps acceptance to platform staff, and the approval rows append-only in the database', async () => {
      const { store, orgId, owner, submissionId, officer, admin, db: opened } = await setUp()
      expect(await code(reviewOfficerApproval(owner, { orgId, submissionId, outcome: 'approved' }))).toBe('not_permitted')
      expect(await code(reviewOfficerApproval(officer, { orgId, submissionId, outcome: 'approved' }))).toBe('not_permitted')
      expect((await store.officerApprovals.list(orgId)).length).toBe(1)
      await reviewOfficerApproval(admin, { orgId, submissionId, outcome: 'approved' })
      const approvedId = approvedRowId(submissionId)
      /* Not even the table owner can change or remove the accepted row. */
      for (const statement of [`update public.officer_approvals set approved_at = null where id = $1::uuid`, `delete from public.officer_approvals where id = $1::uuid`]) {
        let state = 'succeeded'
        try {
          await opened.superuser(statement, [approvedId])
        } catch (error) {
          state = sqlState(error) ?? 'error'
        }
        expect(state).toBe('IL001')
      }
      expect((await store.officerApprovals.list(orgId)).find((row) => row.id === approvedId)?.approvedAt).toBe(TEST_CLOCK.toISOString())
    }, 120_000)

    it('refuses an owner who writes the acceptance into the database as themselves', async () => {
      /* Review: the app counts any latest row with approvedAt as the platform's acceptance, and authenticated held insert on approved_at. An owner with their own token (the Data API, or a store bound to them reached around the app's guard) could accept their own officer. */
      const { store, orgId, submissionId, officer, db: opened } = await setUp()
      const submission = (await store.officerApprovals.list(orgId))[0]
      if (submission === undefined) throw new Error('no submission')
      const asOwner = storeBoundToPerson(opened.client, { userId: OWNER, aal: 'aal2' })
      const accepted = { userId: submission.userId, kind: 'officer' as const, outsourced: false, moetApprovalReference: 'DEMO-MOET-9101', documentPath: submission.documentPath, approvedAt: TEST_CLOCK.toISOString() }
      for (const id of [approvedRowId(submissionId), randomUUID()]) {
        let state = 'succeeded'
        try {
          await asOwner.officerApprovals.append(orgId, { id, ...accepted })
        } catch (error) {
          state = sqlState(error) ?? (error instanceof Error ? error.name : 'error')
        }
        expect(state).not.toBe('succeeded')
      }
      expect((await store.officerApprovals.list(orgId)).map((row) => row.approvedAt)).toEqual([null])
      expect((await officerApprovalForOrg(officer)).status).toBe('submitted')
      /* A second upload of their own is refused while the first waits for its check (officer_approval_one_waiting). */
      await expect(
        asOwner.officerApprovals.append(orgId, { userId: submission.userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-MOET-9102', documentPath: submission.documentPath, approvedAt: null }),
      ).rejects.toThrow(OfficerApprovalWaitingError)
      expect((await store.officerApprovals.list(orgId)).length).toBe(1)
    }, 120_000)

    it('keeps the platform\'s own events to the platform: no member writes an acceptance, a return or a suspension', async () => {
      /*
       * Review: the app reads these kinds from the event chain (officer approval returns, the emergency state), and
       * events_insert let any member who may write an event write them. The store writes events as the service role,
       * so this goes straight to the database as the person, as the Data API would with their own token.
       */
      const { orgId, submissionId, db: opened } = await setUp()
      const system = createSystemPort(createPostgresStore(opened.client))
      expect(await system.setEmergencyState({ orgId, state: 'suspended', actorUserId: PLATFORM_ADMIN, at: TEST_CLOCK, reasonHash: 'a'.repeat(64) })).toBe('recorded')
      const asPerson = async (userId: string, kind: string, subjectId: string): Promise<string> => {
        try {
          await opened.client.transaction(async (tx) => {
            await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'authenticated', true)`, [JSON.stringify({ sub: userId, role: 'authenticated', aal: 'aal2' })])
            await tx.query(
              `insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values ($1::text::uuid, 'organisation', $2::text::uuid, $3::text, $4::text, 'Demo event', $5::text, false)`,
              [orgId, subjectId, kind, userId, 'b'.repeat(64)],
            )
          })
        } catch (error) {
          return sqlState(error) ?? 'error'
        }
        return 'succeeded'
      }
      for (const kind of ['organisation.reinstated', 'organisation.read_only', 'organisation.suspended', 'officer_approval.approved', 'officer_approval.returned.document_unreadable']) {
        expect(await asPerson(OWNER, kind, kind.startsWith('officer') ? submissionId : orgId), kind).toBe('42501')
      }
      expect(await system.emergencyState(orgId)).toBe('suspended')
      /* Ordinary events of the organisation are still the owner's to write. */
      expect(await asPerson(OWNER, 'organisation.details_viewed', orgId)).toBe('succeeded')
    }, 120_000)
  })
}

suite('accepting an officer approval on the Postgres store (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  suite('accepting an officer approval on the Postgres store (Postgres server)', () => createServerTestDatabase(serverUrl))
}
