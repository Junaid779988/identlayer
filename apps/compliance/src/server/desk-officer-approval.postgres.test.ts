/**
 * Desk pass (11 December 2026): the owner names the managed desk's officer as
 * the organisation's compliance officer (recordDeskOfficerApproval), on the
 * Postgres store, on PGlite with every migration and, when
 * IDENTLAYER_TEST_DATABASE_URL names a throwaway Postgres server
 * (docs/SUPABASE.md), on that server too.
 *
 * The owner writes through a store bound to them under row-level security, as
 * in supabase mode (auth/bound-store.ts); the platform team and the system
 * port use the service role store, as the app does. Only the accounts
 * gateway is replaced, as in officer-approval.postgres.test.ts.
 *
 * What it proves: the database takes the owner's upload naming a person who
 * is not a member of the organisation, `outsourced` true; the earlier
 * approval and its acceptance stay; the desk officer is refused until the
 * platform accepts the upload and then records a decision the database
 * stores; and the owner still cannot write the acceptance themselves.
 */
import { randomUUID } from 'node:crypto'
import { approvedRowId, type Role, type Store } from '@identlayer/core'
import { createPostgresStore, sqlState } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL, TEST_CLOCK } from '../test/harness'
import { storeBoundToPerson } from './auth/bound-store'
import { buildUserCtx, type CtxBase } from './ctx-factory'
import { createMemoryGateways, type LocalGateways } from './gateways'
import type { AccountsGateway } from './gateways/types'
import { createSystemPort } from './system'
import {
  addSampleDeal,
  assignDeskOfficer,
  chooseSector,
  deskOfficerForOwner,
  recordDecision,
  recordDeskOfficerApproval,
  reviewOfficerApproval,
  saveOrganisationDetails,
  submitOfficerApproval,
  UseCaseError,
  type Ctx,
} from './usecases'

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46])
const OWNER = '1d2e3f40-5a6b-4c7d-8e9f-a0b1c2d3e4f5'
const PLATFORM_ORG = '2e3f4051-6b7c-4d8e-9fa0-b1c2d3e4f506'
const PLATFORM_ADMIN = '3f405162-7c8d-4e9f-a0b1-c2d3e4f50617'
const DESK_ORG = '40516273-8d9e-4fa0-b1c2-d3e4f5061728'
const DESK_OFFICER = '51627384-9eaf-4b01-82d3-e4f506172839'

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
}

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

const org = (id: string, type: 'platform' | 'managed_service', name: string) => ({
  id,
  type,
  name,
  slug: name.toLowerCase().replace(/\s+/g, '-'),
  tradeLicenceNumber: null,
  licensingAuthority: null,
  jurisdictionKind: null,
  goamlOrgReference: null,
  branding: {},
  sectorPackIds: [],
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
      const store: Store = createPostgresStore(opened.client)
      const memory: LocalGateways = createMemoryGateways()
      const gateways: LocalGateways = { ...memory, accounts: uuidAccounts(opened, memory.accounts) }
      const system = createSystemPort(store)
      const base = (): CtxBase => ({ store, gateways, baseUrl: TEST_BASE_URL, now: TEST_CLOCK, system })
      const as = (userId: string, orgId: string, role: Role, orgType: 'brokerage' | 'platform' | 'managed_service', clientOrgId?: string): Ctx =>
        buildUserCtx(base(), { userId, orgId, role, orgType }, clientOrgId)

      for (const userId of [OWNER, PLATFORM_ADMIN, DESK_OFFICER]) await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [userId])
      await store.organisations.insert(org(PLATFORM_ORG, 'platform', 'Demo Platform'))
      await store.memberships.insert(PLATFORM_ORG, { userId: PLATFORM_ADMIN, role: 'admin', mfaRequired: true })
      await store.organisations.insert(org(DESK_ORG, 'managed_service', 'Demo Compliance Desk'))
      await store.memberships.insert(DESK_ORG, { userId: DESK_OFFICER, role: 'officer', mfaRequired: true })

      /* A brokerage with its own officer approved, as onboarding leaves it. */
      const { orgId } = await system.createOrganisation({ name: 'Demo Desk Client', at: TEST_CLOCK })
      expect(await system.addFirstOwner({ orgId, userId: OWNER, at: TEST_CLOCK })).toBe('added')
      const ownerOnService = as(OWNER, orgId, 'owner', 'brokerage')
      await saveOrganisationDetails(ownerOnService, { name: 'Demo Desk Client', tradeLicenceNumber: 'DEMO-TL-0282', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
      await chooseSector(ownerOnService, { sectorPackId: 'ae.real_estate' })
      const admin = as(PLATFORM_ADMIN, PLATFORM_ORG, 'admin', 'platform')
      const first = await submitOfficerApproval(ownerOnService, { officer: { kind: 'new', name: 'Demo Own Officer', email: 'officer@demo-desk-client.test' }, contentType: 'application/pdf', bytes: PDF })
      await reviewOfficerApproval(admin, { orgId, submissionId: first.submissionId, outcome: 'approved' })
      const { dealId } = await addSampleDeal(ownerOnService)

      /* The owner as in supabase mode: every statement as them, under row-level security. */
      const owner = buildUserCtx({ ...base(), store: storeBoundToPerson(opened.client, { userId: OWNER, aal: 'aal2' }) }, { userId: OWNER, orgId, role: 'owner', orgType: 'brokerage' })
      const deskOfficer = as(DESK_OFFICER, DESK_ORG, 'officer', 'managed_service', orgId)
      return { store, orgId, dealId, owner, admin, deskOfficer, first: first.submissionId, opened }
    }

    it('takes the owner\'s upload naming the desk officer, keeps the earlier approval, and lets the desk officer decide once it is accepted', async () => {
      const { store, orgId, dealId, owner, admin, deskOfficer, first } = await setUp()
      await assignDeskOfficer(admin, { managedOrgId: DESK_ORG, clientOrgId: orgId, userId: DESK_OFFICER, assignment: 'named', reason: 'Demo: named for the desk test' })
      const decide = () => recordDecision(deskOfficer, { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo reason' })
      expect(await code(decide())).toBe('not_permitted')
      expect(await deskOfficerForOwner(owner)).toMatchObject({ named: { userId: DESK_OFFICER, deskName: 'Demo Compliance Desk' }, approval: 'not_recorded', mayRecord: true })

      const { submissionId } = await recordDeskOfficerApproval(owner, { contentType: 'application/pdf', bytes: PDF, supervisorReference: 'DEMO-MOET-0282' })
      const rows = await store.officerApprovals.list(orgId)
      expect(rows.map((row) => row.id)).toEqual([first, approvedRowId(first), submissionId])
      expect(rows[2]).toMatchObject({ userId: DESK_OFFICER, outsourced: true, approvedAt: null, moetApprovalReference: 'DEMO-MOET-0282' })
      expect(await code(decide())).toBe('blocked')

      await reviewOfficerApproval(admin, { orgId, submissionId, outcome: 'approved' })
      await decide()
      expect((await store.decisions.list(orgId)).map((row) => [row.decision, row.officerUserId])).toEqual([['hold', DESK_OFFICER]])
      expect(await deskOfficerForOwner(owner)).toMatchObject({ approval: 'approved', mayRecord: false })
    }, 120_000)

    it('lets the owner upload again under row-level security once the platform returns the upload (review pass)', async () => {
      const { orgId, owner, admin } = await setUp()
      await assignDeskOfficer(admin, { managedOrgId: DESK_ORG, clientOrgId: orgId, userId: DESK_OFFICER, assignment: 'named', reason: 'Demo: named for the desk test' })
      const { submissionId } = await recordDeskOfficerApproval(owner, { contentType: 'application/pdf', bytes: PDF })
      await reviewOfficerApproval(admin, { orgId, submissionId, outcome: 'returned', reason: 'wrong_person' })
      expect(await deskOfficerForOwner(owner)).toMatchObject({ returned: true, mayRecord: true })
      const again = await recordDeskOfficerApproval(owner, { contentType: 'application/pdf', bytes: PDF, supervisorReference: 'DEMO-MOET-0283' })
      expect(again.submissionId).not.toBe(submissionId)
    }, 120_000)

    it('keeps the acceptance from the owner: a row they write with approved_at is refused by the database', async () => {
      const { store, orgId, admin, opened } = await setUp()
      await assignDeskOfficer(admin, { managedOrgId: DESK_ORG, clientOrgId: orgId, userId: DESK_OFFICER, assignment: 'named', reason: 'Demo: named for the desk test' })
      const before = await store.officerApprovals.list(orgId)
      let state = 'succeeded'
      try {
        await storeBoundToPerson(opened.client, { userId: OWNER, aal: 'aal2' }).officerApprovals.append(orgId, { userId: DESK_OFFICER, kind: 'officer', outsourced: true, moetApprovalReference: null, documentPath: null, approvedAt: TEST_CLOCK.toISOString() })
      } catch (error) {
        state = sqlState(error) ?? (error instanceof Error ? error.name : 'error')
      }
      expect(state).not.toBe('succeeded')
      expect(await store.officerApprovals.list(orgId)).toEqual(before)
    }, 120_000)
  })
}

suite('the owner names the desk officer as compliance officer (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  suite('the owner names the desk officer as compliance officer (Postgres server)', () => createServerTestDatabase(serverUrl))
}
