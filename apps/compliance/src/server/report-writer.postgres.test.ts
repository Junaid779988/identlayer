/**
 * Writer pass, 11 December 2026, on the Postgres store: PGlite with every
 * migration and, when IDENTLAYER_TEST_DATABASE_URL names a throwaway Postgres
 * server, that server too. The system's report drafts
 * (SystemPort.syncReportDrafts) are written as the officer, the deputy or a
 * named desk officer, every named assignment in turn, never the owner; with
 * none of them nothing is written and `report.draft_not_created` is recorded.
 * Before, the owner was the writer when the organisation had no officer or
 * deputy, and under row-level security (`app.can_write_reports`) the
 * database refused the write, so the payment's draft and its event failed
 * together. The local store case: report-writer-officer-only.integration.test.ts.
 *
 * The database stamps events with its own clock, so times are the real date
 * (docs/APP_GUIDE.md, "Times on the Postgres store").
 */
import { approvedRowId, type Caller, type EventRecord, type OrgType, type ReportRow, type Store } from '@identlayer/core'
import { atomically, createPostgresStore, lockOrganisationRow } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL } from '../test/harness'
import { watched, type Seen } from '../test/watched-store'
import { storeBoundToPerson } from './auth/bound-store'
import { buildUserCtx } from './ctx-factory'
import { createMemoryGateways } from './gateways'
import { officersOf } from './jobs/run'
import { createSystemPort, type ReportDraftSpec } from './system'
import { createDeal } from './usecases'

const ORG = '6d7e8f90-a1b2-4c3d-8e4f-5a6b7c8d9e01'
const DESK = '7e8f90a1-b2c3-4d4e-9f5a-6b7c8d9e0f12'
const person = (n: number) => `8f90a1b2-c3d4-4e5f-a06b-${String(n).padStart(12, '0')}`
const OWNER: Caller = { userId: person(1), orgId: ORG, role: 'owner', orgType: 'brokerage' }
const AGENT: Caller = { userId: person(2), orgId: ORG, role: 'agent', orgType: 'brokerage' }
const OFFICER: Caller = { userId: person(3), orgId: ORG, role: 'officer', orgType: 'brokerage' }
const FORMER: Caller = { userId: person(4), orgId: DESK, role: 'agent', orgType: 'managed_service' }
const DESK_OFFICER: Caller = { userId: person(5), orgId: DESK, role: 'officer', orgType: 'managed_service' }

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
  sectorPackIds: type === 'managed_service' ? [] : ['ae.real_estate'],
  plan: null,
})

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    /** A brokerage with an owner and an agent and one deal; the officer, the desk and its assignments are added per test. */
    async function setUp() {
      db = await open()
      const opened = db
      const bare: Store = createPostgresStore(opened.client)
      for (const who of [OWNER, AGENT, OFFICER, FORMER, DESK_OFFICER]) await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [who.userId])
      await bare.organisations.insert(organisation(ORG, 'writer-realty', 'brokerage'))
      await bare.organisations.insert(organisation(DESK, 'writer-desk', 'managed_service'))
      await bare.memberships.insert(ORG, { userId: OWNER.userId, role: 'owner', mfaRequired: true })
      await bare.memberships.insert(ORG, { userId: AGENT.userId, role: 'agent', mfaRequired: false })
      const seen: Seen[] = []
      const system = createSystemPort(watched(bare, seen), { atomically: (fn) => atomically(opened.client, fn), lockOrganisation: (orgId) => lockOrganisationRow(opened.client, orgId) })
      const now = new Date()
      const agent = buildUserCtx({ gateways: createMemoryGateways(), baseUrl: TEST_BASE_URL, system, now, store: storeBoundToPerson(opened.client, { userId: AGENT.userId, aal: 'aal1' }) }, AGENT)
      const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Writer Court', unit: '3', tenure: 'freehold', priceAed: 2_000_000 })
      const spec = (paymentIds: string[]): ReportDraftSpec => ({ type: 'REAR', dealId: deal.id, partyId: null, triggerRuleId: 'demo-writer-rule', dueAt: null, paymentIds, payload: { demo: 'Demo writer pass' } })
      /* What the database holds, read as the superuser: the test's read, not the app's. */
      const reports = async (): Promise<Array<{ id: string; status: string }>> => (await opened.superuser(`select id::text as id, status from public.reports where org_id = $1::uuid`, [ORG])) as Array<{ id: string; status: string }>
      const notCreated = async (): Promise<number> => (await opened.superuser(`select count(*)::int as n from public.events where org_id = $1::uuid and kind = 'report.draft_not_created'`, [ORG]))[0]?.['n'] as number
      /* An officer approval on record, as the officer's own writes need (officer approval pass). */
      const approve = async (orgId: string, userId: string, outsourced: boolean) => {
        const id = crypto.randomUUID()
        const row = { userId, kind: 'officer' as const, outsourced, moetApprovalReference: 'DEMO-MOET-0265', documentPath: `uploads/${orgId}/officer/demo.pdf` }
        await bare.officerApprovals.append(orgId, { id, ...row, approvedAt: null })
        await bare.officerApprovals.append(orgId, { id: approvedRowId(id), ...row, approvedAt: now.toISOString() })
      }
      /* Only what the tests below call is counted: setting up reads organisation events through the account system, which is not a report path. */
      seen.length = 0
      const reportCallers = () => seen.filter((item) => item.method.startsWith('reports.')).map((item) => item.caller)
      return { opened, bare, system, seen, spec, reports, notCreated, approve, reportCallers, now }
    }

    it('with only an owner, writes no draft and records report.draft_not_created; the owner is never the store caller', async () => {
      const { bare, system, seen, spec, reports, notCreated } = await setUp()
      expect(await officersOf({ store: bare }, ORG)).toEqual([])
      await system.syncReportDrafts(ORG, [spec(['demo-writer-payment-1'])], new Date())
      expect(await reports()).toEqual([])
      expect(await notCreated()).toBe(1)
      expect(seen.some((item) => item.caller.role === 'owner')).toBe(false)
      const [event] = (await bare.events.list(OWNER, ORG, { kind: 'report.draft_not_created' })) as EventRecord[]
      expect(event).toMatchObject({ actor: 'system:triggers', officerOnly: true, subjectType: 'report' })
      expect((await bare.events.verify(ORG)).ok).toBe(true)
    }, 120_000)

    it('writes the draft as the officer; with the officer gone a ready report stays ready and nothing is written as the owner', async () => {
      const { bare, system, seen, spec, reports, notCreated, approve, reportCallers } = await setUp()
      const membership = await bare.memberships.insert(ORG, { userId: OFFICER.userId, role: 'officer', mfaRequired: true })
      await approve(ORG, OFFICER.userId, false)
      await system.syncReportDrafts(ORG, [spec(['demo-writer-payment-2'])], new Date())
      const [draft] = await reports()
      expect(draft?.status).toBe('draft')
      expect(reportCallers().length).toBeGreaterThan(0)
      expect(reportCallers().every((caller) => caller.userId === OFFICER.userId)).toBe(true)
      await bare.reports.update(OFFICER, ORG, draft?.id ?? '', { status: 'ready' } as Partial<ReportRow>)

      await bare.memberships.remove(ORG, membership.id)
      seen.length = 0
      await system.syncReportDrafts(ORG, [spec(['demo-writer-payment-2', 'demo-writer-payment-3'])], new Date())
      expect(await reports()).toEqual([{ id: draft?.id, status: 'ready' }])
      expect(await notCreated()).toBe(1)
      expect(seen.some((item) => item.caller.role === 'owner')).toBe(false)
    }, 120_000)

    it('writes as the named desk officer; with the named holder no longer an officer at the desk, writes nothing and never as the owner', async () => {
      const { opened, bare, system, seen, spec, reports, notCreated, approve, reportCallers } = await setUp()
      const deskMembership = await bare.memberships.insert(DESK, { userId: DESK_OFFICER.userId, role: 'officer', mfaRequired: true })
      await bare.managedAssignments.insert(DESK, { clientOrgId: ORG, userId: DESK_OFFICER.userId, namedAsOfficer: true })
      await approve(ORG, DESK_OFFICER.userId, true)
      expect((await officersOf({ store: bare }, ORG)).map((caller) => caller.userId)).toEqual([DESK_OFFICER.userId])
      await system.syncReportDrafts(ORG, [spec(['demo-writer-payment-4'])], new Date())
      expect((await reports()).map((row) => row.status)).toEqual(['draft'])
      expect(await notCreated()).toBe(0)
      expect(new Set(reportCallers().map((caller) => `${caller.userId} ${caller.orgId} ${caller.orgType}`))).toEqual(new Set([`${DESK_OFFICER.userId} ${DESK} managed_service`]))

      /* The named holder is now an agent at the desk: no officer, so nothing is written, and the owner is not read as. */
      await opened.superuser(`update public.memberships set role = 'agent' where id = $1::uuid`, [deskMembership.id])
      seen.length = 0
      await system.syncReportDrafts(ORG, [spec(['demo-writer-payment-4', 'demo-writer-payment-5'])], new Date())
      expect(await notCreated()).toBe(1)
      expect(seen.filter((item) => item.method.startsWith('reports.'))).toEqual([])
      expect(seen.some((item) => item.caller.role === 'owner')).toBe(false)
    }, 120_000)

    it('holds one named desk officer per client, so the second named assignment case cannot arise on the database', async () => {
      const { bare } = await setUp()
      await bare.memberships.insert(DESK, { userId: FORMER.userId, role: 'agent', mfaRequired: false })
      await bare.memberships.insert(DESK, { userId: DESK_OFFICER.userId, role: 'officer', mfaRequired: true })
      await bare.managedAssignments.insert(DESK, { clientOrgId: ORG, userId: FORMER.userId, namedAsOfficer: true })
      /* managed_assignments_one_named_per_client (20261210230000_one_named_desk_officer.sql). The local store allows it: report-writer-officer-only.integration.test.ts. */
      await expect(bare.managedAssignments.insert(DESK, { clientOrgId: ORG, userId: DESK_OFFICER.userId, namedAsOfficer: true })).rejects.toThrow(/managed_assignments_one_named_per_client/)
      expect(await officersOf({ store: bare }, ORG)).toEqual([])
    }, 120_000)
  })
}

suite('report writer (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('report writer (Postgres server)', () => createServerTestDatabase(serverUrl))
