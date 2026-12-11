/**
 * One officer approval upload waiting for the platform's check per
 * organisation (officer_approval_one_waiting,
 * 20261210170000_one_waiting_officer_approval.sql), on PGlite with every
 * migration applied, and on a real server when IDENTLAYER_TEST_DATABASE_URL
 * is set (there the concurrent uploads run on separate connections at once).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { approvedRowId, createLocalStore, hashCanonical, OfficerApprovalCheckedError, OfficerApprovalWaitingError, returnEventKind, type Store } from '@identlayer/core'
import { officer, ORG, OTHER_ORG, owner, seedContractFixture } from './contract'
import { createPostgresStore } from './postgres-store'
import { sqlState } from './sql'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

const upload = (userId = officer.userId) => ({ userId, kind: 'officer' as const, outsourced: false, moetApprovalReference: 'DEMO-MOET-1202', documentPath: `uploads/${ORG}/officer/demo.pdf`, approvedAt: null })

const returnOf = (submissionId: string) => ({ subjectType: 'officer_approval', subjectId: submissionId, kind: returnEventKind('unreadable'), actor: 'system:test', summary: 'Officer approval document returned', payloadHash: hashCanonical({ reason: 'unreadable' }), officerOnly: false })
const acceptanceOf = (submissionId: string) => ({ ...upload(), id: approvedRowId(submissionId), approvedAt: new Date().toISOString() })

/**
 * The platform's check closes a waiting upload once
 * (20261210180100_officer_approval_checked_once.sql, and the local store):
 * an accepted upload is not then returned, a returned one is not then
 * accepted, and neither is checked twice. `asOwner` uploads; `service` checks.
 */
async function checkedOnce(asOwner: () => Store, service: Store) {
  const accepted = await asOwner().officerApprovals.append(ORG, upload())
  await service.officerApprovals.append(ORG, acceptanceOf(accepted.id))
  await expect(service.events.append(ORG, returnOf(accepted.id))).rejects.toThrow(OfficerApprovalCheckedError)

  const returned = await asOwner().officerApprovals.append(ORG, upload())
  await service.events.append(ORG, returnOf(returned.id))
  await expect(service.events.append(ORG, returnOf(returned.id))).rejects.toThrow(OfficerApprovalCheckedError)
  await expect(service.officerApprovals.append(ORG, acceptanceOf(returned.id))).rejects.toThrow(OfficerApprovalCheckedError)

  /* Nothing of the refused checks is on record, and the chain holds. */
  const events = await service.events.list(owner, ORG)
  expect(events.filter((event) => event.kind.startsWith('officer_approval.returned.'))).toHaveLength(1)
  expect((await service.officerApprovals.list(ORG)).map((row) => row.id)).not.toContain(approvedRowId(returned.id))
  expect((await service.events.verify(ORG)).ok).toBe(true)
}

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    let service: Store
    const asOwner = () => createPostgresStore(db.client, { identity: { kind: 'user', userId: owner.userId, aal: 'aal2' }, callerAal: () => 'aal2' })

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
    })

    afterEach(async () => {
      await db.close()
    })

    it('refuses a second upload while one waits, for the owner and the service role', async () => {
      await asOwner().officerApprovals.append(ORG, upload())
      await expect(asOwner().officerApprovals.append(ORG, upload())).rejects.toThrow(OfficerApprovalWaitingError)
      await expect(service.officerApprovals.append(ORG, upload())).rejects.toThrow(OfficerApprovalWaitingError)
      /* Another organisation, and a deputy's upload, are not held by it. */
      await service.officerApprovals.append(OTHER_ORG, upload(officer.userId))
      await service.officerApprovals.append(ORG, { ...upload(), kind: 'deputy' })
      /* The fixture's accepted approval (seedContractFixture) is the other officer row. */
      expect((await service.officerApprovals.list(ORG)).filter((row) => row.kind === 'officer' && row.approvedAt === null)).toHaveLength(1)
      /* Not even the table owner writes a second one past the key. */
      const code = await db
        .superuser(`insert into public.officer_approvals (org_id, user_id, kind) values ($1::uuid, $2::uuid, 'officer')`, [ORG, officer.userId])
        .then(() => 'succeeded')
        .catch((error: unknown) => sqlState(error) ?? 'error')
      expect(code).toBe('23505')
    })

    it('opens again once the waiting upload is accepted or returned', async () => {
      const first = await asOwner().officerApprovals.append(ORG, upload())
      await service.officerApprovals.append(ORG, { ...upload(), id: approvedRowId(first.id), approvedAt: new Date().toISOString() })
      const second = await asOwner().officerApprovals.append(ORG, upload())
      await expect(asOwner().officerApprovals.append(ORG, upload())).rejects.toThrow(OfficerApprovalWaitingError)
      await service.events.append(ORG, { subjectType: 'officer_approval', subjectId: second.id, kind: returnEventKind('not_signed'), actor: 'system:test', summary: 'Officer approval document returned', payloadHash: hashCanonical({ reason: 'not_signed' }), officerOnly: false })
      await asOwner().officerApprovals.append(ORG, upload())
      /* Four here, and the fixture's accepted approval (seedContractFixture). */
      expect((await service.officerApprovals.list(ORG)).filter((row) => row.kind === 'officer')).toHaveLength(5)
    })

    it('closes a waiting upload once: a checked upload is not checked again', async () => {
      await checkedOnce(asOwner, service)
    })

    it('computes the acceptance id as the app does', async () => {
      for (const submission of [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()]) {
        const [row] = await db.superuser(`select app.officer_acceptance_id($1::uuid)::text as id`, [submission])
        expect(row?.['id']).toBe(approvedRowId(submission))
      }
    })

    it('eight uploads at the same moment: exactly one is written', async () => {
      const outcomes = await Promise.allSettled(Array.from({ length: 8 }, () => asOwner().officerApprovals.append(ORG, upload())))
      expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1)
      for (const outcome of outcomes) if (outcome.status === 'rejected') expect(outcome.reason).toBeInstanceOf(OfficerApprovalWaitingError)
      expect((await service.officerApprovals.list(ORG)).filter((row) => row.kind === 'officer' && row.approvedAt === null)).toHaveLength(1)
    })

    it('nobody signed in, and not the service role, reads or writes the waiting table', async () => {
      for (const role of ['authenticated', 'service_role', 'anon']) {
        const [row] = await db.superuser(`select has_table_privilege($1, 'app.officer_approval_waiting', 'select, insert, update, delete, truncate') as any`, [role])
        expect(row?.['any']).toBe(false)
      }
    })
  })
}

describe('one waiting officer approval (local store)', () => {
  it('closes a waiting upload once: a checked upload is not checked again', async () => {
    const store = await createLocalStore()
    await seedContractFixture({ store, addUsers: async () => undefined, close: async () => undefined })
    await checkedOnce(() => store, store)
  })
})

suite('one waiting officer approval (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('one waiting officer approval (Postgres server)', () => createServerTestDatabase(serverUrl))
