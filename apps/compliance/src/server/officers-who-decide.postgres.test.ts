/**
 * Officers pass, 11 December 2026, on the Postgres store: who counts as the
 * officer follows exactly who may decide now (core decidersOf through
 * ./deciders.ts), on PGlite with every migration and, when
 * IDENTLAYER_TEST_DATABASE_URL names a throwaway Postgres server
 * (docs/SUPABASE.md), on that server too. The local store side, with the
 * deputy's and consent's reads: officers-who-decide.integration.test.ts.
 *
 * The owner writes through a store bound to them under row-level security,
 * as in supabase mode; the platform team, the jobs and the system port use
 * the service role store, as the app does. Only the accounts gateway is
 * replaced, as in desk-officer-approval.postgres.test.ts.
 *
 * The story: a brokerage with its own officer and deputy, approved; the
 * platform names a desk officer for it, who does not count; the owner moves
 * the approval to the desk officer; while it waits nobody counts; once the
 * platform accepts it the desk officer and the deputy count, decide, get the
 * reminders and write the drafts, and the client's own officer does none of
 * these.
 */
import { randomUUID } from 'node:crypto'
import { type Caller, type Role, type Store } from '@identlayer/core'
import { createPostgresStore } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL, TEST_CLOCK } from '../test/harness'
import { watched, type Seen } from '../test/watched-store'
import { storeBoundToPerson } from './auth/bound-store'
import { buildUserCtx, type CtxBase } from './ctx-factory'
import { createMemoryGateways, type LocalGateways } from './gateways'
import type { AccountsGateway } from './gateways/types'
import { createMemoryJobLedger } from './jobs/ledger'
import { createMemoryListSnapshots, officersOf, PURGE_OFF, runJob } from './jobs/run'
import { createSystemPort } from './system'
import {
  addSampleDeal,
  assignDeskOfficer,
  chooseSector,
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
const DEPUTY = '62738495-afb0-4c12-93e4-f5061728394a'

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

const DAY = 24 * 60 * 60 * 1000

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    it('moves who counts with the accepted approval: reminders, drafts and decisions follow it, the deputy keeps deciding', async () => {
      db = await open()
      const opened = db
      const store: Store = createPostgresStore(opened.client)
      const memory: LocalGateways = createMemoryGateways()
      const gateways: LocalGateways = { ...memory, accounts: uuidAccounts(opened, memory.accounts) }
      const system = createSystemPort(store)
      let now = TEST_CLOCK
      const base = (): CtxBase => ({ store, gateways, baseUrl: TEST_BASE_URL, now, system })
      const as = (userId: string, orgId: string, role: Role, orgType: 'brokerage' | 'platform' | 'managed_service', clientOrgId?: string): Ctx =>
        buildUserCtx(base(), { userId, orgId, role, orgType }, clientOrgId)

      for (const userId of [OWNER, PLATFORM_ADMIN, DESK_OFFICER, DEPUTY]) await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [userId])
      await store.organisations.insert(org(PLATFORM_ORG, 'platform', 'Demo Platform'))
      await store.memberships.insert(PLATFORM_ORG, { userId: PLATFORM_ADMIN, role: 'admin', mfaRequired: true })
      await store.organisations.insert(org(DESK_ORG, 'managed_service', 'Demo Compliance Desk'))
      await store.memberships.insert(DESK_ORG, { userId: DESK_OFFICER, role: 'officer', mfaRequired: true })

      const { orgId } = await system.createOrganisation({ name: 'Demo Officers Client', at: TEST_CLOCK })
      expect(await system.addFirstOwner({ orgId, userId: OWNER, at: TEST_CLOCK })).toBe('added')
      const ownerOnService = as(OWNER, orgId, 'owner', 'brokerage')
      await saveOrganisationDetails(ownerOnService, { name: 'Demo Officers Client', tradeLicenceNumber: 'DEMO-TL-0293', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
      await chooseSector(ownerOnService, { sectorPackId: 'ae.real_estate' })
      const admin = as(PLATFORM_ADMIN, PLATFORM_ORG, 'admin', 'platform')
      const first = await submitOfficerApproval(ownerOnService, { officer: { kind: 'new', name: 'Demo Own Officer', email: 'officer@demo-officers-client.test' }, contentType: 'application/pdf', bytes: PDF })
      /* Named and uploaded, not yet accepted: nobody counts. */
      expect(await officersOf({ store }, orgId)).toEqual([])
      await reviewOfficerApproval(admin, { orgId, submissionId: first.submissionId, outcome: 'approved' })
      await store.memberships.insert(orgId, { userId: DEPUTY, role: 'deputy_officer', mfaRequired: true })
      const ownOfficer = (await store.officerApprovals.list(orgId))[0]?.userId ?? ''
      const { dealId } = await addSampleDeal(ownerOnService)

      const ids = async () => (await officersOf({ store }, orgId)).map((caller) => `${caller.userId === ownOfficer ? 'own' : caller.userId === DEPUTY ? 'deputy' : caller.userId === DESK_OFFICER ? 'desk' : caller.userId}:${caller.orgId === orgId ? 'client' : 'desk'}`)
      const decide = (ctx: Ctx) => code(recordDecision(ctx, { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo reason for the officers pass' }))
      const officerCtx = as(ownOfficer, orgId, 'officer', 'brokerage')
      const deputyCtx = as(DEPUTY, orgId, 'deputy_officer', 'brokerage')
      const deskCtx = as(DESK_OFFICER, DESK_ORG, 'officer', 'managed_service', orgId)
      expect(await ids()).toEqual(['own:client', 'deputy:client'])

      /* Named on the desk, not by the approval: does not count, does not decide. */
      await assignDeskOfficer(admin, { managedOrgId: DESK_ORG, clientOrgId: orgId, userId: DESK_OFFICER, assignment: 'named', reason: 'Demo: named for the officers test' })
      expect(await ids()).toEqual(['own:client', 'deputy:client'])
      expect(await decide(deskCtx)).toBe('not_permitted')

      /* The owner moves the approval to the desk officer, under row-level security: while it waits nobody counts or decides (question 283). */
      const owner = buildUserCtx({ ...base(), store: storeBoundToPerson(opened.client, { userId: OWNER, aal: 'aal2' }) }, { userId: OWNER, orgId, role: 'owner', orgType: 'brokerage' })
      const { submissionId } = await recordDeskOfficerApproval(owner, { contentType: 'application/pdf', bytes: PDF, supervisorReference: 'DEMO-MOET-0293' })
      expect(await ids()).toEqual([])
      expect(await decide(deputyCtx)).toBe('blocked')
      expect(await system.officerNamed(orgId)).toBe(false)

      await reviewOfficerApproval(admin, { orgId, submissionId, outcome: 'approved' })
      expect(await ids()).toEqual(['desk:desk', 'deputy:client'])
      expect(await decide(officerCtx)).toBe('not_permitted')
      expect(await decide(deputyCtx)).toBe('ok')
      expect(await decide(deskCtx)).toBe('ok')

      /* Reminders for a report due tomorrow, run a day later: the desk officer and the deputy, not the client's former officer. */
      const desk: Caller = { userId: DESK_OFFICER, orgId: DESK_ORG, role: 'officer', orgType: 'managed_service' }
      now = new Date(TEST_CLOCK.getTime() + DAY)
      await store.reports.insert(desk, orgId, { type: 'STR', dealId, partyId: null, status: 'draft', triggerRuleId: null, dueAt: new Date(now.getTime() + DAY).toISOString(), holdUntil: null, goamlReference: null, filedBy: null, filedAt: null, payload: {} })
      const result = await runJob('reminders', { store, gateways, system, baseUrl: TEST_BASE_URL, now, ledger: createMemoryJobLedger(), purge: PURGE_OFF, listSources: [], listSnapshots: createMemoryListSnapshots(), addressOf: async (userId) => `${userId}@demo.identlayer.invalid` })
      expect(result.status).toBe('finished')
      const reminded = new Set((await gateways.email.list()).filter((email) => email.tag === 'officer_deadline_reminder').map((email) => email.to.split('@')[0]))
      expect(reminded).toEqual(new Set([DESK_OFFICER, DEPUTY]))

      /* The system's drafts are written as the desk officer, the first who may decide. */
      const seen: Seen[] = []
      await createSystemPort(watched(store, seen)).syncReportDrafts(orgId, [{ type: 'REAR', dealId, partyId: null, triggerRuleId: 'demo-officers-rule', dueAt: null, paymentIds: [randomUUID()], payload: { demo: 'Demo officers pass' } }], now)
      const writers = seen.filter((item) => item.method.startsWith('reports.'))
      expect(writers.length).toBeGreaterThan(0)
      expect(writers.every((item) => item.caller.userId === DESK_OFFICER && item.caller.orgId === DESK_ORG)).toBe(true)
      expect((await store.reports.list(desk, orgId, { type: 'REAR' })).length).toBe(1)
    }, 180_000)
  })
}

suite('who counts as the officer follows who may decide (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  suite('who counts as the officer follows who may decide (Postgres server)', () => createServerTestDatabase(serverUrl))
}
