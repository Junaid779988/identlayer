/**
 * Multi-step writes on the Postgres store (integrity pass, 10 December 2026),
 * on PGlite with every migration and, when IDENTLAYER_TEST_DATABASE_URL names
 * a throwaway Postgres server, on that server too. The local-mode cases are in
 * ./usecases/integrity.test.ts.
 *
 *  - Emergency access: eight requests of one platform admin at the same
 *    moment, through the use-case, give one grant (the exclusion constraint
 *    emergency_access_one_live_grant) and seven conflicts. On the server they
 *    run on separate connections at once.
 *  - Naming a new officer: the membership, the approval and their events are
 *    one transaction (ctx.system.atomically). When the database refuses the
 *    approval, the membership goes with it, without a removal, and the
 *    invitation is taken back.
 *
 * The database stamps grants with its own clock, so the grant is asked for at
 * the real time (docs/APP_GUIDE.md, "Times on the Postgres store").
 */
import { approvedRowId, dubaiDate, EMERGENCY_ACCESS_GRANTED_EVENT, type Caller, type OrgType, type Store } from '@identlayer/core'
import { atomically, createPostgresStore } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL, TEST_CLOCK } from '../test/harness'
import { createFakeAccounts } from './auth/accounts'
import { storeBoundToPerson } from './auth/bound-store'
import { createMemoryFakeAuthBackend } from './auth/fake-provider'
import { buildUserCtx } from './ctx-factory'
import { createMemoryGateways } from './gateways'
import { createSystemPort } from './system'
import { chooseSector, deskSaveCourse, exportInspectionPack, requestEmergencyAccess, saveOrganisationDetails, submitOfficerApproval, UseCaseError, type Ctx } from './usecases'
import { UNCLAIMED_DOCUMENT_EVENT } from './usecases/_storedDocument'

const ORG = '0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e'
const PLATFORM = '1c2d3e4f-5a6b-4c7d-9e8f-0a1b2c3d4e5f'
const person = (n: number) => `2d3e4f5a-6b7c-4d8e-9f0a-${String(n).padStart(12, '0')}`
const OWNER: Caller = { userId: person(1), orgId: ORG, role: 'owner', orgType: 'brokerage' }
const ADMIN: Caller = { userId: person(3), orgId: PLATFORM, role: 'admin', orgType: 'platform' }
const PACK_ORG = '3e4f5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b'
const PACK_OFFICER: Caller = { userId: person(4), orgId: PACK_ORG, role: 'officer', orgType: 'brokerage' }
const REASON = 'Demo owner asked us to check a stuck filing'
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46])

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
  sectorPackIds: [],
  plan: null,
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return error instanceof Error ? error.message : 'error'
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
      for (const who of [OWNER, ADMIN]) await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [who.userId])
      await bare.organisations.insert(organisation(ORG, 'integrity-realty', 'brokerage'))
      await bare.organisations.insert(organisation(PLATFORM, 'integrity-platform', 'platform'))
      for (const who of [OWNER, ADMIN]) await bare.memberships.insert(who.orgId, { userId: who.userId, role: who.role, mfaRequired: true })
      const backend = createMemoryFakeAuthBackend()
      const accounts = createFakeAccounts({
        backend,
        createAuthUser: async (userId, email) => void (await opened.superuser(`insert into auth.users (id, email) values ($1::uuid, $2)`, [userId, email])),
        removeAuthUser: async (userId) => void (await opened.superuser(`delete from auth.users where id = $1::uuid`, [userId])),
        now: () => TEST_CLOCK,
      })
      const system = createSystemPort(bare, { atomically: (fn) => atomically(opened.client, fn) })
      const base = { gateways: { ...createMemoryGateways(), accounts }, baseUrl: TEST_BASE_URL, now: TEST_CLOCK, system }
      const asAt = (who: Caller, now: Date = TEST_CLOCK): Ctx => buildUserCtx({ ...base, now, store: storeBoundToPerson(opened.client, { userId: who.userId, aal: 'aal2' }) }, who)
      const asIn = (who: Caller, orgId: string): Ctx => buildUserCtx({ ...base, store: storeBoundToPerson(opened.client, { userId: who.userId, aal: 'aal2' }) }, who, orgId)
      return { opened, bare, asAt, asIn, backend }
    }

    it('eight requests for emergency access at the same moment give one grant and seven conflicts', async () => {
      const { bare, asAt } = await setUp()
      const outcomes = await Promise.all(Array.from({ length: 8 }, () => code(requestEmergencyAccess(asAt(ADMIN, new Date()), { orgId: ORG, reason: REASON, hours: 1 }))))
      expect(outcomes.filter((outcome) => outcome === 'ok')).toHaveLength(1)
      expect(outcomes.filter((outcome) => outcome === 'conflict')).toHaveLength(7)
      expect(await bare.emergencyAccess.list(ORG)).toHaveLength(1)
      expect((await bare.events.list(OWNER, ORG)).filter((event) => event.kind === EMERGENCY_ACCESS_GRANTED_EVENT)).toHaveLength(1)
    }, 120_000)

    it('when the platform record of a grant cannot be written, no grant is left and the request can be made again', async () => {
      const { opened, bare, asAt } = await setUp()
      /* A fault in the database itself, on the platform's own event, after the grant in the same request. */
      await opened.superuser(`create function public.demo_refuse_platform_record() returns trigger language plpgsql as $$ begin if new.kind = 'platform.emergency_access.granted' then raise exception 'Demo fault in the platform record'; end if; return new; end $$`)
      await opened.superuser(`create trigger demo_refuse_platform_record before insert on public.events for each row execute function public.demo_refuse_platform_record()`)
      expect(await code(requestEmergencyAccess(asAt(ADMIN, new Date()), { orgId: ORG, reason: REASON, hours: 1 }))).toMatch(/Demo fault in the platform record/)
      /* A live grant with no record of it on the platform's chain would hold the organisation open, unseen by the platform team. */
      expect(await bare.emergencyAccess.list(ORG)).toEqual([])
      expect((await bare.events.list(OWNER, ORG)).filter((event) => event.kind === EMERGENCY_ACCESS_GRANTED_EVENT)).toEqual([])
      expect((await bare.events.verify(ORG)).ok).toBe(true)

      await opened.superuser(`drop trigger demo_refuse_platform_record on public.events`)
      expect(await code(requestEmergencyAccess(asAt(ADMIN, new Date()), { orgId: ORG, reason: REASON, hours: 1 }))).toBe('ok')
      expect(await bare.emergencyAccess.list(ORG)).toHaveLength(1)
    }, 120_000)

    it('when the export event of an inspection pack cannot be written, no pack, ZIP or access log row is left', async () => {
      const { opened, bare, asAt } = await setUp()
      await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [PACK_OFFICER.userId])
      await bare.organisations.insert({ ...organisation(PACK_ORG, 'integrity-pack-realty', 'brokerage'), sectorPackIds: ['ae.real_estate'] })
      await bare.memberships.insert(PACK_ORG, { userId: PACK_OFFICER.userId, role: 'officer', mfaRequired: true })
      const submission = crypto.randomUUID()
      const approval = { userId: PACK_OFFICER.userId, kind: 'officer' as const, outsourced: false, moetApprovalReference: 'DEMO-MOET-9502', documentPath: `uploads/${PACK_ORG}/officer/demo.pdf` }
      await bare.officerApprovals.append(PACK_ORG, { id: submission, ...approval, approvedAt: null })
      await bare.officerApprovals.append(PACK_ORG, { id: approvedRowId(submission), ...approval, approvedAt: TEST_CLOCK.toISOString() })
      const eventsBefore = (await bare.events.list(PACK_OFFICER, PACK_ORG)).length

      await opened.superuser(`create function public.demo_refuse_export() returns trigger language plpgsql as $$ begin if new.kind = 'inspection.exported' then raise exception 'Demo fault in the export record'; end if; return new; end $$`)
      await opened.superuser(`create trigger demo_refuse_export before insert on public.events for each row execute function public.demo_refuse_export()`)
      const stamped = new Date()
      /* The inspection period is a Dubai date, as exportInspectionPack reads it (core dubaiDate); the UTC date is a day behind between 20:00 and 24:00 UTC (gaps pass). */
      const today = dubaiDate(stamped)
      /* From the first of the month a year back, a date that always exists: the same day a year back does not on 29 February (integration). */
      const period = { from: `${String(Number(today.slice(0, 4)) - 1)}${today.slice(4, 8)}01`, to: today, scope: 'all' as const }
      expect(await code(exportInspectionPack(asAt(PACK_OFFICER, stamped), period))).toMatch(/Demo fault in the export record/)
      /* An issued pack with no record of its export, or a pack with no ZIP, is evidence no one can account for. */
      expect(await bare.files.list(PACK_ORG)).toEqual([])
      expect(await bare.accessLog.list(PACK_ORG)).toEqual([])
      expect((await bare.events.list(PACK_OFFICER, PACK_ORG)).length).toBe(eventsBefore)

      await opened.superuser(`drop trigger demo_refuse_export on public.events`)
      expect(await code(exportInspectionPack(asAt(PACK_OFFICER, stamped), period))).toBe('ok')
      expect((await bare.files.list(PACK_ORG)).map((file) => file.kind).sort()).toEqual(['inspection_pack', 'inspection_pack_zip'])
    }, 120_000)

    it('when the database refuses the approval, the officer membership goes with it and the invitation is taken back', async () => {
      const { opened, bare, asAt, backend } = await setUp()
      const owner = asAt(OWNER)
      await saveOrganisationDetails(owner, { name: 'Demo integrity-realty', tradeLicenceNumber: 'DEMO-TL-9501', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
      await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
      const eventsBefore = (await bare.events.list(OWNER, ORG)).length

      /* A fault in the database itself, after the membership in the same transaction. */
      await opened.superuser(`create function public.demo_refuse_approval() returns trigger language plpgsql as $$ begin raise exception 'Demo fault in the approval'; end $$`)
      await opened.superuser(`create trigger demo_refuse_approval before insert on public.officer_approvals for each row execute function public.demo_refuse_approval()`)
      const removals: string[] = []
      const watched = { ...owner.store, memberships: { ...owner.store.memberships, remove: async (orgId: string, id: string) => (removals.push(id), owner.store.memberships.remove(orgId, id)) } }
      const ctx = { ...owner, store: watched }

      const outcome = await code(submitOfficerApproval(ctx, { officer: { kind: 'new', name: 'Demo Integrity Officer', email: 'demo.integrity.officer@example.test' }, contentType: 'application/pdf', bytes: PDF, supervisorReference: 'DEMO-MOET-9501' }))
      expect(outcome).toMatch(/Demo fault in the approval/)
      /* Rolled back by the transaction: there was nothing left to remove. */
      expect(removals).toEqual([])
      expect((await bare.memberships.list(ORG)).map((row) => row.userId)).toEqual([OWNER.userId])
      expect(await bare.officerApprovals.list(ORG)).toEqual([])
      /*
       * The document was stored before the invitation and cannot be taken back
       * (question 126): since the shares pass the record says so, with one
       * officer-only officer_approval.document_unclaimed event and nothing else.
       */
      const after = await bare.events.list(OWNER, ORG)
      expect(after.slice(eventsBefore).map((event) => [event.kind, event.officerOnly])).toEqual([[UNCLAIMED_DOCUMENT_EVENT, true]])
      expect((await bare.events.verify(ORG)).ok).toBe(true)
      /* And the person invited for it is out of the sign-in service again. */
      expect(backend.read().users.some((user) => user.email === 'demo.integrity.officer@example.test')).toBe(false)
      expect(await createSystemPort(bare).operatorTasks()).toEqual([])

      /* With the fault gone the owner names the same person. */
      await opened.superuser(`drop trigger demo_refuse_approval on public.officer_approvals`)
      expect(await code(submitOfficerApproval(asAt(OWNER), { officer: { kind: 'new', name: 'Demo Integrity Officer', email: 'demo.integrity.officer@example.test' }, contentType: 'application/pdf', bytes: PDF, supervisorReference: 'DEMO-MOET-9501' }))).toBe('ok')
      expect((await bare.memberships.list(ORG)).map((row) => row.role).sort()).toEqual(['officer', 'owner'])
    }, 120_000)

    it('eight uploads of the officer approval at the same moment give one waiting upload and seven conflicts', async () => {
      const { bare, asAt } = await setUp()
      const owner = asAt(OWNER)
      await saveOrganisationDetails(owner, { name: 'Demo integrity-realty', tradeLicenceNumber: 'DEMO-TL-9503', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
      await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
      const first = await submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo Waiting Officer', email: 'demo.waiting.officer@example.test' }, contentType: 'application/pdf', bytes: PDF })
      const system = createSystemPort(bare)
      expect(await system.recordOfficerApprovalCheck({ orgId: ORG, submissionId: first.submissionId, outcome: 'returned', reason: 'unreadable', actorUserId: ADMIN.userId, at: new Date() })).toBe('recorded')
      const before = (await bare.officerApprovals.list(ORG)).length

      const upload = () => submitOfficerApproval(asAt(OWNER), { officer: { kind: 'current' }, contentType: 'application/pdf', bytes: PDF, supervisorReference: 'DEMO-MOET-9503' })
      const outcomes = await Promise.all(Array.from({ length: 8 }, () => code(upload())))
      expect(outcomes.filter((outcome) => outcome === 'ok')).toHaveLength(1)
      expect(outcomes.filter((outcome) => outcome === 'conflict')).toHaveLength(7)
      expect((await bare.officerApprovals.list(ORG)).length).toBe(before + 1)
      expect((await bare.events.list(OWNER, ORG)).filter((event) => event.kind === 'officer_approval.submitted')).toHaveLength(2)
      expect((await bare.events.verify(ORG)).ok).toBe(true)
    }, 120_000)

    it('the platform accepting and returning the same upload at the same moment records one outcome, never both', async () => {
      const { bare, asAt, opened } = await setUp()
      const owner = asAt(OWNER)
      await saveOrganisationDetails(owner, { name: 'Demo integrity-realty', tradeLicenceNumber: 'DEMO-TL-9506', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
      await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
      const { submissionId } = await submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo Checked Officer', email: 'demo.checked.officer@example.test' }, contentType: 'application/pdf', bytes: PDF })
      /*
       * Both checks read "waiting" before either writes: the last read of the
       * check waits until both have made it. PGlite runs one transaction at a
       * time, so there the second never arrives and the wait ends after a moment.
       */
      let arrived = 0
      let release: () => void = () => undefined
      const bothRead = new Promise<void>((resolve) => {
        release = resolve
        setTimeout(resolve, 1_000)
      })
      const racing: Store = {
        ...bare,
        officerApprovals: {
          ...bare.officerApprovals,
          async get(orgId, id) {
            const row = await bare.officerApprovals.get(orgId, id)
            arrived += 1
            if (arrived === 2) release()
            await bothRead
            return row
          },
        },
      }
      const system = createSystemPort(racing, { atomically: (fn) => atomically(opened.client, fn) })
      const check = (outcome: 'approved' | 'returned') =>
        system.atomically(() => system.recordOfficerApprovalCheck({ orgId: ORG, submissionId, outcome, reason: outcome === 'returned' ? 'unreadable' : null, actorUserId: ADMIN.userId, at: new Date() }))
      const outcome = (promise: Promise<string>) => promise.catch((error: unknown) => (error instanceof Error ? error.message : 'error'))
      const outcomes = await Promise.all([outcome(check('approved')), outcome(check('returned'))])
      expect(outcomes.sort()).toEqual(['conflict', 'recorded'])
      const kinds = (await bare.events.list(OWNER, ORG)).filter((event) => event.subjectId === submissionId).map((event) => event.kind)
      const accepted = (await bare.officerApprovals.list(ORG)).some((row) => row.id === approvedRowId(submissionId))
      const returned = kinds.filter((kind) => kind.startsWith('officer_approval.returned.')).length
      /* Accepted and returned at once is no outcome at all: the record holds exactly one. */
      expect(Number(accepted) + returned).toBe(1)
      expect((await bare.events.verify(ORG)).ok).toBe(true)
    }, 120_000)

    it('two new officers named at the same moment: one is named, the other refused with no membership and no account left', async () => {
      const { bare, asAt, backend } = await setUp()
      const owner = asAt(OWNER)
      await saveOrganisationDetails(owner, { name: 'Demo integrity-realty', tradeLicenceNumber: 'DEMO-TL-9504', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
      await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
      const name = (email: string) => code(submitOfficerApproval(asAt(OWNER), { officer: { kind: 'new', name: 'Demo Racing Officer', email }, contentType: 'application/pdf', bytes: PDF }))
      const outcomes = await Promise.all([name('demo.racing.one@example.test'), name('demo.racing.two@example.test')])
      expect(outcomes.sort()).toEqual(['conflict', 'ok'])
      expect((await bare.officerApprovals.list(ORG)).filter((row) => row.kind === 'officer')).toHaveLength(1)
      expect((await bare.memberships.list(ORG)).filter((row) => row.role === 'officer')).toHaveLength(1)
      expect(backend.read().users.filter((user) => user.email.startsWith('demo.racing.'))).toHaveLength(1)
    }, 120_000)

    it('when the desk line of a desk action cannot be written, the client record keeps none of the work', async () => {
      const { opened, bare, asIn } = await setUp()
      const DESK = '4f5a6b7c-8d9e-4f0a-9b1c-2d3e4f5a6b7c'
      const CLIENT = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d'
      const deskOfficer: Caller = { userId: person(5), orgId: DESK, role: 'officer', orgType: 'managed_service' }
      await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [deskOfficer.userId])
      await bare.organisations.insert(organisation(DESK, 'integrity-desk', 'managed_service'))
      await bare.organisations.insert({ ...organisation(CLIENT, 'integrity-client', 'brokerage'), sectorPackIds: ['ae.real_estate'] })
      await bare.memberships.insert(DESK, { userId: deskOfficer.userId, role: 'officer', mfaRequired: true })
      await bare.managedAssignments.insert(DESK, { clientOrgId: CLIENT, userId: deskOfficer.userId, namedAsOfficer: true })
      const submission = crypto.randomUUID()
      const approval = { userId: deskOfficer.userId, kind: 'officer' as const, outsourced: true, moetApprovalReference: 'DEMO-MOET-9505', documentPath: `uploads/${CLIENT}/officer/demo.pdf` }
      await bare.officerApprovals.append(CLIENT, { id: submission, ...approval, approvedAt: null })
      await bare.officerApprovals.append(CLIENT, { id: approvedRowId(submission), ...approval, approvedAt: TEST_CLOCK.toISOString() })
      const client = asIn(deskOfficer, CLIENT)
      const programmeRows = async () => (await bare.riskAssessments.list(CLIENT)).length
      const before = await programmeRows()
      const clientEvents = (await bare.events.list(deskOfficer, CLIENT)).length

      await opened.superuser(`create function public.demo_refuse_desk_line() returns trigger language plpgsql as $$ begin if new.kind like 'desk.%' then raise exception 'Demo fault in the desk record'; end if; return new; end $$`)
      await opened.superuser(`create trigger demo_refuse_desk_line before insert on public.events for each row execute function public.demo_refuse_desk_line()`)
      const course = { courseId: null, title: 'Demo desk course', content: ['red_flags' as const], roles: ['agent' as const], dueBy: null, repeatMonths: null }
      expect(await code(deskSaveCourse(client, course))).toMatch(/Demo fault in the desk record/)
      /* The client's course and its event went back with the refused desk line. */
      expect(await programmeRows()).toBe(before)
      expect((await bare.events.list(deskOfficer, CLIENT)).length).toBe(clientEvents)
      expect((await bare.events.verify(CLIENT)).ok).toBe(true)

      await opened.superuser(`drop trigger demo_refuse_desk_line on public.events`)
      expect(await code(deskSaveCourse(client, course))).toBe('ok')
      expect(await programmeRows()).toBe(before + 1)
      expect(await opened.superuser(`select kind from public.events where org_id = $1::uuid and kind like 'desk.%'`, [DESK])).toEqual([{ kind: 'desk.course_saved' }])
    }, 120_000)
  })
}

suite('multi-step writes (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('multi-step writes (Postgres server)', () => createServerTestDatabase(serverUrl))
