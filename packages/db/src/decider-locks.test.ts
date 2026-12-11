/**
 * The remaining database write rules (dbwrites pass, 11 December 2026;
 * supabase/migrations/20261211190000_remaining_decider_writes.sql):
 *
 *  - The Postgres store's own pre-check before a decision, a filing or a
 *    report marked ready reads core decidersOf, not membership only: a former
 *    officer and anyone while a newer upload waits are refused before any
 *    write is sent (the database still answers after it, and stays the
 *    authority).
 *  - The decider lock refuses any isolation level but READ COMMITTED (IL007),
 *    the store's writes and the retention purge with it.
 *  - On a Postgres server: a legal hold and the retention purge of the same
 *    subject are ordered by the organisation's lock. A purge sent while a hold
 *    is uncommitted waits for it and is refused; a hold sent while a purge is
 *    uncommitted waits for it.
 *
 * On PGlite, and on a real server when IDENTLAYER_TEST_DATABASE_URL is set.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DecisionRefusedError, ReportAccessError, ReportFiledError, type Store } from '@identlayer/core'
import { acceptedApproval, DEAL, deputy, officer, ORG, owner, PARTY, seedContractFixture } from './contract'
import { createPostgresStore } from './postgres-store'
import { sqlState, type SqlClient } from './sql'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

const FORMER = '00000000-0000-4000-8000-00000000d0d0'

/** The client with every statement it is sent written down. */
function watched(client: SqlClient, sent: string[]): SqlClient {
  return {
    ...client,
    transaction: (fn) =>
      client.transaction((tx) =>
        fn({
          ...tx,
          query: (text, params) => {
            sent.push(text)
            return tx.query(text, params)
          },
        }),
      ),
    close: () => client.close(),
  }
}

async function outcome(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return sqlState(error) ?? (error instanceof Error ? error.name : 'error')
  }
}

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    let service: Store

    beforeEach(async () => {
      db = await open()
      service = createPostgresStore(db.client)
      await seedContractFixture({
        store: service,
        async addUsers(ids) {
          for (const userId of [...ids, FORMER]) await db.superuser(`insert into auth.users (id) values ($1::uuid) on conflict do nothing`, [userId])
        },
        close: async () => undefined,
      })
      await service.memberships.insert(ORG, { userId: FORMER, role: 'officer', mfaRequired: true })
    })

    afterEach(async () => {
      await db.close()
    })

    it('refuses a decision, a filing and a report marked ready before anything is written, by the decider rule', async () => {
      const sent: string[] = []
      const store = createPostgresStore(watched(db.client, sent))
      const former = { ...officer, userId: FORMER }
      const proceed = { subjectType: 'deal' as const, subjectId: DEAL, decision: 'proceed' as const, reason: 'Demo reason' }
      const report = await store.reports.insert(officer, ORG, { type: 'STR', dealId: null, partyId: PARTY, status: 'draft', triggerRuleId: null, dueAt: null, holdUntil: null, goamlReference: null, filedBy: null, filedAt: null, payload: {} })
      const writes = () => sent.filter((text) => /^\s*(insert into public\.(decisions|report_filings)|update public\.reports)/i.test(text))

      /* The fixture's approval names the officer: an officer it does not name is a member, and was let through to the database before. */
      sent.length = 0
      await expect(store.decisions.append(former, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
      await expect(store.reports.update(former, ORG, report.id, { status: 'ready' })).rejects.toBeInstanceOf(ReportAccessError)
      expect(writes(), 'nothing is sent for an officer the approval does not name').toEqual([])

      /* The approved officer passes the pre-check and the database. */
      expect((await store.reports.update(officer, ORG, report.id, { status: 'ready' })).status).toBe('ready')
      expect((await db.superuser(`select marked_ready_by::text as who from public.reports where id = $1::uuid`, [report.id]))[0]!['who']).toBe(officer.userId)

      /* A newer upload waits: nobody, the approved officer and the deputy included. */
      await createPostgresStore(db.client, { identity: { kind: 'user', userId: owner.userId, aal: 'aal2' } }).officerApprovals.append(ORG, { ...acceptedApproval(FORMER), approvedAt: null })
      sent.length = 0
      for (const caller of [officer, deputy]) {
        await expect(store.decisions.append(caller, ORG, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
        await expect(
          store.reportFilings.append(caller, ORG, { reportId: report.id, goamlReference: 'DEMO-GOAML-341', filedBy: caller.userId, filedAt: new Date().toISOString() } as never),
        ).rejects.toBeInstanceOf(ReportFiledError)
      }
      expect(writes(), 'nothing is sent while an upload waits').toEqual([])
    })

    it('refuses the decider lock, and every write that takes it, outside READ COMMITTED', async () => {
      const repeatable = (sql: string, params: string[] = []) =>
        outcome(
          db.client.transaction(async (tx) => {
            await tx.query(`set transaction isolation level repeatable read`)
            await tx.query(`select set_config('role', 'service_role', true)`)
            return tx.query(sql, params)
          }),
        )
      expect(await repeatable(`insert into public.legal_holds (org_id, subject_type, subject_id, reason, placed_by) values ($1::uuid, 'deal', $2::uuid, 'Demo hold', $3::uuid)`, [ORG, DEAL, officer.userId])).toBe('IL007')
      expect(await repeatable(`insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values ($1::uuid, 'deal', $2::uuid, 'proceed', 'Demo reason', $3::uuid)`, [ORG, DEAL, officer.userId])).toBe('IL007')
      expect(await repeatable(`select app.retention_purge($1::uuid, 'party', $2::uuid, 'system:jobs.retention')`, [ORG, PARTY])).toBe('IL007')
      /* The same writes under READ COMMITTED, the app's level. */
      const committed = await outcome(
        db.client.transaction(async (tx) => {
          await tx.query(`select set_config('role', 'service_role', true)`)
          return tx.query(`insert into public.legal_holds (org_id, subject_type, subject_id, reason, placed_by) values ($1::uuid, 'deal', $2::uuid, 'Demo hold', $3::uuid)`, [ORG, DEAL, officer.userId])
        }),
      )
      expect(committed).toBe('ok')
    })
  })
}

suite('the remaining decider writes (PGlite)', createTestDatabase)

const SERVER = process.env.IDENTLAYER_TEST_DATABASE_URL
if (SERVER) suite('the remaining decider writes (Postgres server)', () => createServerTestDatabase(SERVER))

/** Two connections at once: a real server only. */
function holdAndPurge(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase

    beforeEach(async () => {
      db = await open()
      const service = createPostgresStore(db.client)
      await seedContractFixture({
        store: service,
        async addUsers(ids) {
          for (const userId of ids) await db.superuser(`insert into auth.users (id) values ($1::uuid) on conflict do nothing`, [userId])
        },
        close: async () => undefined,
      })
      await db.superuser(`update public.organisations set sector_pack_ids = array['ae.real_estate'] where id = $1::uuid`, [ORG])
      /* Due: the relationship ended six years ago (five year rule), from the real date. */
      const ended = new Date()
      ended.setUTCFullYear(ended.getUTCFullYear() - 6)
      await db.superuser(`insert into public.retention_events (org_id, subject_type, subject_id, kind, occurred_on) values ($1::uuid, 'party', $2::uuid, 'relationship_ended', $3::date)`, [ORG, PARTY, ended.toISOString().slice(0, 10)])
      await db.superuser(`update app.retention_settings set purge_enabled = true, approved_by = 'Demo owner', approved_on = current_date`)
    })

    afterEach(async () => {
      await db.close()
    })

    const asService = <T>(fn: (query: (sql: string, params?: string[]) => Promise<Array<Record<string, unknown>>>) => Promise<T>) =>
      db.client.transaction(async (tx) => {
        await tx.query(`select set_config('role', 'service_role', true)`)
        return fn((sql, params = []) => tx.query(sql, params))
      })
    const HOLD = `insert into public.legal_holds (org_id, subject_type, subject_id, reason, placed_by) values ($1::uuid, 'party', $2::uuid, 'Demo court order', $3::uuid)`
    const PURGE = `select app.retention_purge($1::uuid, 'party', $2::uuid, 'system:jobs.retention') as r`
    const displayName = async () => (await db.superuser(`select display_name from public.parties where id = $1::uuid`, [PARTY]))[0]!['display_name']

    it('a purge sent while a hold is uncommitted waits for it, then refuses', async () => {
      let placed!: () => void
      const written = new Promise<void>((resolve) => {
        placed = resolve
      })
      const hold = asService(async (query) => {
        await query(HOLD, [ORG, PARTY, officer.userId])
        placed()
        await query(`select pg_sleep(1)`)
      })
      await written
      const [row] = await asService((query) => query(PURGE, [ORG, PARTY]))
      await hold
      expect(row!['r']).toMatchObject({ outcome: 'refused', refusal: 'legal_hold' })
      expect(await displayName()).toBe('Demo Buyer Fixture')
    })

    it('a hold sent while a purge is uncommitted waits for it, and is placed after it', async () => {
      let started!: () => void
      const running = new Promise<void>((resolve) => {
        started = resolve
      })
      const purge = asService(async (query) => {
        const [row] = await query(PURGE, [ORG, PARTY])
        started()
        await query(`select pg_sleep(1)`)
        return row
      })
      await running
      const sentAt = Date.now()
      await asService((query) => query(HOLD, [ORG, PARTY, officer.userId]))
      /* It waited for the purge to commit (the purge holds the lock for a second after it ran). */
      expect(Date.now() - sentAt).toBeGreaterThan(700)
      expect((await purge)!['r']).toMatchObject({ outcome: 'purged' })
      expect(await displayName()).toBe('Removed under retention')
      expect((await db.superuser(`select count(*)::int as n from public.legal_holds where org_id = $1::uuid and released_at is null`, [ORG]))[0]!['n']).toBe(1)
    })
  })
}

if (SERVER) holdAndPurge('a legal hold and the retention purge of the same subject (Postgres server)', () => createServerTestDatabase(SERVER))
