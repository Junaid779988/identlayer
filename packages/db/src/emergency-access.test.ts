/**
 * Emergency access on the Postgres store (brief, section 5), on PGlite with
 * every migration applied, and on a real server when
 * IDENTLAYER_TEST_DATABASE_URL is set.
 *
 * The grant is written by the service role (the app's system port). Reads run
 * on a store bound to the platform admin, so row-level security
 * (app.has_emergency_access) decides what comes back, underneath the core
 * wrapper scopeStoreToEmergencyAccess.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  EMERGENCY_ACCESS_GRANTED_EVENT,
  EmergencyAccessHeldError,
  EmergencyAccessRefusedError,
  emergencyGrantedPayloadHash,
  hashCanonical,
  maskOfficerMaterial,
  OrgAccessError,
  ReportAccessError,
  scopeStoreToCaller,
  scopeStoreToEmergencyAccess,
  type Caller,
  type Store,
} from '@identlayer/core'
import { admin, agent, DEAL, id, officer, ORG, OTHER_ORG, owner, PARTY, platformAdmin, PLATFORM_ORG, seedContractFixture, viewer } from './contract'
import { createPostgresStore } from './postgres-store'
import { sqlState } from './sql'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

const REASON = 'Demo owner asked us to check a stuck filing'
const colleague: Caller = { userId: id('user-platform-colleague'), orgId: PLATFORM_ORG, role: 'admin', orgType: 'platform' }

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    let service: Store
    let reportId: string
    const bound = (caller: Caller, aal: 'aal1' | 'aal2' = 'aal2') => createPostgresStore(db.client, { identity: { kind: 'user', userId: caller.userId, aal }, callerAal: () => aal })

    async function grantFor(who: Caller, ms: number, orgId = ORG) {
      return service.emergencyAccess.append(orgId, { platformUserId: who.userId, reason: REASON, grantedAt: '', expiresAt: new Date(Date.now() + ms).toISOString() })
    }

    beforeEach(async () => {
      db = await open()
      service = createPostgresStore(db.client)
      await seedContractFixture({
        store: service,
        async addUsers(ids) {
          for (const userId of ids) await db.superuser(`insert into auth.users (id) values ($1::uuid) on conflict do nothing`, [userId])
        },
        close: async () => undefined,
      })
      await db.superuser(`insert into auth.users (id) values ($1::uuid) on conflict do nothing`, [colleague.userId])
      await service.memberships.insert(PLATFORM_ORG, { userId: platformAdmin.userId, role: 'owner', mfaRequired: true })
      await service.memberships.insert(PLATFORM_ORG, { userId: colleague.userId, role: 'admin', mfaRequired: true })
      const report = await service.reports.insert(officer, ORG, { type: 'STR', dealId: DEAL, partyId: PARTY, status: 'draft', triggerRuleId: null, dueAt: null, holdUntil: null, goamlReference: null, filedBy: null, filedAt: null, payload: { narrative: 'Demo narrative' } })
      reportId = report.id
      await service.events.append(ORG, { subjectType: 'report', subjectId: reportId, kind: 'report.draft_created', actor: officer.userId, summary: 'Draft created', payloadHash: hashCanonical({ reportId }), officerOnly: true })
    })

    afterEach(async () => {
      await db.close()
    })

    it('a platform admin reads no report, officer-only event or party of a customer by default', async () => {
      const mine = bound(platformAdmin)
      expect(await mine.reports.list(platformAdmin, ORG)).toEqual([])
      expect(await mine.reports.get(platformAdmin, ORG, reportId)).toBeNull()
      expect(await mine.events.list(platformAdmin, ORG)).toEqual([])
      expect(await mine.parties.list(ORG)).toEqual([])
      const view = scopeStoreToEmergencyAccess(mine, platformAdmin, ORG, { now: () => new Date() })
      expect(await view.reports.list(platformAdmin, ORG)).toEqual([])
      expect(await view.parties.list(ORG)).toEqual([])
    })

    it('the database refuses a grant to anyone outside the platform team, without a reason, or longer than a day', async () => {
      for (const person of [officer, owner, agent, admin]) {
        await expect(grantFor(person, 60_000)).rejects.toThrow(EmergencyAccessRefusedError)
      }
      await expect(service.emergencyAccess.append(ORG, { platformUserId: platformAdmin.userId, reason: '   help   ', grantedAt: '', expiresAt: new Date(Date.now() + 60_000).toISOString() })).rejects.toThrow(EmergencyAccessRefusedError)
      await expect(grantFor(platformAdmin, 25 * 60 * 60 * 1000)).rejects.toThrow(EmergencyAccessRefusedError)
      await expect(grantFor(platformAdmin, -1000)).rejects.toThrow(EmergencyAccessRefusedError)
      expect(await service.emergencyAccess.list(ORG)).toEqual([])
    })

    it('a grant stamps its own start and writes the officer-only granted event, with the same payload hash as the local store', async () => {
      const before = Date.now()
      const row = await service.emergencyAccess.append(ORG, { platformUserId: platformAdmin.userId, reason: REASON, grantedAt: '2020-01-01T00:00:00.000Z', expiresAt: new Date(Date.now() + 60_000).toISOString() })
      expect(Date.parse(row.grantedAt)).toBeGreaterThanOrEqual(before - 1000)
      const events = await service.events.list(officer, ORG)
      const granted = events.find((event) => event.kind === EMERGENCY_ACCESS_GRANTED_EVENT)
      expect(granted).toMatchObject({ subjectType: 'emergency_access', subjectId: row.id, actor: platformAdmin.userId, officerOnly: true, payloadHash: emergencyGrantedPayloadHash(row) })
    })

    it('with a live grant the holder reads through the wrapper, read only, every read logged, and the database agrees', async () => {
      const row = await grantFor(platformAdmin, 60_000)
      const mine = bound(platformAdmin)
      const view = scopeStoreToEmergencyAccess(mine, platformAdmin, ORG, { now: () => new Date() })
      expect((await view.reports.list(platformAdmin, ORG)).map((report) => report.id)).toEqual([reportId])
      expect((await view.reports.get(platformAdmin, ORG, reportId))?.id).toBe(reportId)
      expect((await view.events.list(platformAdmin, ORG)).some((event) => event.officerOnly)).toBe(true)
      expect((await view.parties.list(ORG)).length).toBeGreaterThan(0)
      expect(await view.parties.list(OTHER_ORG)).toEqual([])
      await expect(view.reports.insert(platformAdmin, ORG, {} as never)).rejects.toThrow(OrgAccessError)
      /* Underneath the wrapper the database refuses writes too. */
      await expect(mine.reports.insert(platformAdmin, ORG, { type: 'STR', dealId: null, partyId: null, status: 'draft', triggerRuleId: null, dueAt: null, holdUntil: null, goamlReference: null, filedBy: null, filedAt: null, payload: {} })).rejects.toThrow(ReportAccessError)
      await expect(mine.parties.update(ORG, PARTY, { displayName: 'Demo Changed' })).rejects.toThrow()
      const log = await service.accessLog.list(ORG, { emergencyAccessId: row.id })
      expect(log.map((entry) => entry.subjectType)).toEqual(['report_list', 'report', 'event_list', 'party_list'])
      expect(log.find((entry) => entry.subjectType === 'report')?.subjectId).toBe(reportId)
      expect(log.every((entry) => entry.viewerUserId === platformAdmin.userId && entry.viewerOrgId === PLATFORM_ORG && entry.fileId === null)).toBe(true)
    })

    it('a grant without a second factor opens nothing', async () => {
      await grantFor(platformAdmin, 60_000)
      const mine = bound(platformAdmin, 'aal1')
      const [row] = await db.superuser(`select count(*)::text as n from public.reports`)
      expect(Number(row?.['n'])).toBeGreaterThan(0)
      expect(await mine.parties.list(ORG)).toEqual([])
    })

    it('ends on time: the next read after the end gets nothing, and nothing more can be logged under it, not even by the service role', async () => {
      const row = await grantFor(platformAdmin, 1500)
      const mine = bound(platformAdmin)
      const view = scopeStoreToEmergencyAccess(mine, platformAdmin, ORG, { now: () => new Date() })
      expect(await view.reports.list(platformAdmin, ORG)).toHaveLength(1)
      await new Promise((resolve) => setTimeout(resolve, 1700))
      expect(await view.reports.list(platformAdmin, ORG)).toEqual([])
      expect(await mine.reports.list(platformAdmin, ORG)).toEqual([])
      expect(await mine.parties.list(ORG)).toEqual([])
      await expect(
        service.accessLog.append(ORG, { fileId: null, emergencyAccessId: row.id, subjectType: 'report', subjectId: reportId, viewerUserId: platformAdmin.userId, viewerOrgId: PLATFORM_ORG, at: new Date().toISOString() }),
      ).rejects.toThrow(EmergencyAccessRefusedError)
    })

    it('a read cannot be logged under a colleague\'s grant, by any role', async () => {
      const row = await grantFor(platformAdmin, 60_000)
      const entry = { fileId: null, emergencyAccessId: row.id, subjectType: 'report', subjectId: reportId, viewerUserId: colleague.userId, viewerOrgId: PLATFORM_ORG, at: new Date().toISOString() }
      await expect(service.accessLog.append(ORG, entry)).rejects.toThrow(EmergencyAccessRefusedError)
      await expect(bound(colleague).accessLog.append(ORG, entry)).rejects.toThrow()
    })

    it('the organisation\'s officer and owner see the grant and the reads; agents, viewers, admins and other platform admins do not', async () => {
      const row = await grantFor(platformAdmin, 60_000)
      await scopeStoreToEmergencyAccess(bound(platformAdmin), platformAdmin, ORG, { now: () => new Date() }).reports.list(platformAdmin, ORG)
      await grantFor(colleague, 60_000)
      for (const person of [officer, owner]) {
        const view = scopeStoreToCaller(bound(person), person)
        expect((await view.emergencyAccess.list(ORG)).some((item) => item.id === row.id && item.reason === REASON)).toBe(true)
        expect((await view.accessLog.list(ORG)).filter((item) => item.emergencyAccessId === row.id)).toHaveLength(1)
        expect((await view.events.list(person, ORG)).some((event) => event.kind === EMERGENCY_ACCESS_GRANTED_EVENT)).toBe(true)
      }
      for (const person of [agent, viewer, admin]) {
        const raw = bound(person)
        expect((await raw.accessLog.list(ORG)).filter((item) => item.emergencyAccessId !== null)).toEqual([])
        expect(await raw.emergencyAccess.list(ORG)).toEqual([])
        const masked = maskOfficerMaterial(scopeStoreToCaller(raw, person))
        const seen = JSON.stringify([await masked.emergencyAccess.list(ORG), await masked.accessLog.list(ORG), await masked.events.list(person, ORG)])
        expect(seen).not.toContain(row.id)
        expect(seen).not.toContain(REASON)
        expect(seen).not.toContain('emergency')
      }
      /* A colleague with a grant of their own does not read the holder's reads. */
      expect((await bound(colleague).accessLog.list(ORG)).filter((item) => item.emergencyAccessId === row.id)).toEqual([])
    })

    it('one live grant per person per organisation: a second overlapping grant is refused, and writes no event', async () => {
      await grantFor(platformAdmin, 60_000)
      await expect(grantFor(platformAdmin, 120_000)).rejects.toThrow(EmergencyAccessHeldError)
      /* A colleague, and the same person for another organisation, are not held back. */
      await grantFor(colleague, 60_000)
      await grantFor(platformAdmin, 60_000, OTHER_ORG)
      const mine = (await service.emergencyAccess.list(ORG)).filter((row) => row.platformUserId === platformAdmin.userId)
      expect(mine).toHaveLength(1)
      const granted = (await service.events.list(officer, ORG)).filter((event) => event.kind === EMERGENCY_ACCESS_GRANTED_EVENT && event.actor === platformAdmin.userId)
      expect(granted).toHaveLength(1)
    })

    it('eight requests at the same moment: exactly one is granted, the others are held, for every role', async () => {
      const outcomes = await Promise.allSettled(Array.from({ length: 8 }, () => grantFor(platformAdmin, 60_000)))
      expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1)
      for (const outcome of outcomes) if (outcome.status === 'rejected') expect(outcome.reason).toBeInstanceOf(EmergencyAccessHeldError)
      expect((await service.emergencyAccess.list(ORG)).filter((row) => row.platformUserId === platformAdmin.userId)).toHaveLength(1)
      /* Not even the table owner can write a second one past the constraint. */
      const code = await db
        .superuser(`insert into public.emergency_access (org_id, platform_user_id, reason, expires_at) values ($1::uuid, $2::uuid, $3, now() + interval '1 hour')`, [ORG, platformAdmin.userId, REASON])
        .then(() => 'succeeded')
        .catch((error: unknown) => sqlState(error) ?? 'error')
      expect(code).toBe('23P01')
    })

    it('once the first grant has ended, a new one opens', async () => {
      await grantFor(platformAdmin, 1000)
      await new Promise((resolve) => setTimeout(resolve, 1100))
      await grantFor(platformAdmin, 60_000)
      expect((await service.emergencyAccess.list(ORG)).filter((row) => row.platformUserId === platformAdmin.userId)).toHaveLength(2)
    })

    it('nobody signed in can write an emergency access event into a chain', async () => {
      for (const person of [officer, owner]) {
        const code = await db.client
          .transaction(async (tx) => {
            await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'authenticated', true)`, [JSON.stringify({ sub: person.userId, role: 'authenticated', aal: 'aal2' })])
            await tx.query(
              `insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values ($1::uuid, 'emergency_access', $2::uuid, 'emergency_access.granted', $3, 'Emergency access granted to a platform admin', $4, true)`,
              [ORG, id('fake-grant'), person.userId, '0'.repeat(64)],
            )
            return 'succeeded'
          })
          .catch((error: unknown) => sqlState(error) ?? 'error')
        expect(code).toBe('42501')
      }
    })
  })
}

suite('emergency access (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('emergency access (Postgres server)', () => createServerTestDatabase(serverUrl))
