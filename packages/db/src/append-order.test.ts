/**
 * Supplier files and programme records on the Postgres store
 * (supabase/migrations/20261209110000_append_order.sql), and the order of
 * entries written at the same time.
 *
 * The app reads the last entry of a supplier file step as its current state
 * (readSupplierRows and supplierFileState in packages/core). On Postgres an
 * entry's time is the database's now(), the start of the writing
 * transaction, so two entries can carry the same time. The store breaks the
 * tie by append_seq, the order the database appended them in, never by the
 * random id.
 *
 * Runs on PGlite, and also on a real Postgres server when
 * IDENTLAYER_TEST_DATABASE_URL is set (see docs/SUPABASE.md).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  engagementRecordRow,
  ENGAGEMENT_SUBJECT,
  engagementSubjectId,
  programmeRow,
  readProgrammeRows,
  readSupplierRows,
  supplierFileState,
  supplierRequirements,
  supplierRow,
  supplierSubjectId,
  SUPPLIER_SUBJECT,
  type Store,
  type SupplierRecord,
} from '@identlayer/core'
import { agent, DEAL, id, officer, ORG, OTHER_ORG, PARTY, seedContractFixture } from './contract'
import { createPostgresStore } from './postgres-store'
import { sqlState, type SqlParam } from './sql'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

const AT = '2026-12-09T09:00:00.000Z'
/* Ids chosen so that the later entry has the smaller id: a tie broken by id would put it first. */
const EARLIER_ID = 'ffffffff-ffff-4fff-bfff-ffffffffffff'
const LATER_ID = '00000000-0000-4000-8000-000000000001'

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    let store: Store
    const requirement = supplierRequirements()[0]
    if (requirement === undefined) throw new Error('the pack has no supplier requirement')

    const check = (outcome: 'done' | 'could_not_complete', note: string): SupplierRecord => ({ type: 'supplier.check', requirementId: requirement.id, outcome, note, by: officer.userId, at: AT })

    /** Two rows in one transaction as the service role: both get the same now(). */
    async function appendTogether(rows: Array<{ id: string; record: SupplierRecord }>): Promise<void> {
      await db.client.transaction(async (tx) => {
        await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'service_role', true)`, [JSON.stringify({ role: 'service_role' })])
        for (const row of rows) {
          const values = supplierRow(PARTY, row.record, 'demo-pack')
          const params: SqlParam[] = [row.id, ORG, values.subjectType, values.subjectId, JSON.stringify(values.factors), values.engineVersion, values.packVersion]
          await tx.query(
            `insert into public.risk_assessments (id, org_id, subject_type, subject_ref, score, rating, factors, engine_version, pack_version)
             values ($1::text::uuid, $2::text::uuid, $3::text, $4::text, 0, 'none', $5::text::jsonb, $6::text, $7::text)`,
            params,
          )
        }
      })
    }

    async function refused(text: string, params: SqlParam[] = []): Promise<string> {
      try {
        await db.superuser(text, params)
      } catch (error) {
        return sqlState(error) ?? 'error'
      }
      return 'succeeded'
    }

    beforeEach(async () => {
      db = await open()
      store = createPostgresStore(db.client)
      await seedContractFixture({
        store,
        async addUsers(ids) {
          for (const userId of ids) await db.superuser(`insert into auth.users (id) values ($1::uuid) on conflict do nothing`, [userId])
        },
        close: async () => undefined,
      })
    })

    afterEach(async () => {
      await db.close()
    })

    it('stores supplier file entries through the store and reads them back by supplier', async () => {
      await store.riskAssessments.append(ORG, supplierRow(PARTY, { type: 'supplier.opened', partyId: PARTY, by: officer.userId, at: AT }, 'demo-pack'))
      await store.riskAssessments.append(ORG, supplierRow(PARTY, check('done', 'Licence seen'), 'demo-pack'))
      const rows = await store.riskAssessments.list(ORG, { subjectType: SUPPLIER_SUBJECT, subjectId: supplierSubjectId(PARTY) })
      expect(rows.map((row) => [row.subjectType, row.subjectId, row.rating])).toEqual([
        [SUPPLIER_SUBJECT, `supplier:${PARTY}`, 'none'],
        [SUPPLIER_SUBJECT, `supplier:${PARTY}`, 'none'],
      ])
      expect(readSupplierRows(rows).map((entry) => entry.record.type)).toEqual(['supplier.opened', 'supplier.check'])
      /* A party's own risk assessments are not mixed in, and still read by the party's id. */
      await store.riskAssessments.append(ORG, { subjectType: 'party', subjectId: PARTY, score: 12, rating: 'high', factors: [], engineVersion: 'demo', packVersion: 'demo' })
      expect((await store.riskAssessments.list(ORG, { subjectId: PARTY })).map((row) => row.subjectType)).toEqual(['party'])
      expect((await store.riskAssessments.list(ORG, { subjectType: SUPPLIER_SUBJECT })).length).toBe(2)
    })

    it('keeps the order entries were appended in when they carry the same time', async () => {
      await appendTogether([
        { id: EARLIER_ID, record: check('could_not_complete', 'Licence not provided') },
        { id: LATER_ID, record: check('done', 'Licence seen') },
      ])
      const [first, second] = await db.superuser(`select id::text as id, created_at = (select max(created_at) from public.risk_assessments) as tie from public.risk_assessments order by append_seq`)
      expect([first?.['id'], second?.['id']]).toEqual([EARLIER_ID, LATER_ID])
      expect([first?.['tie'], second?.['tie']]).toEqual([true, true])
      /* The old order would have put the later entry first. */
      expect((await db.superuser(`select id::text as id from public.risk_assessments order by created_at, id`)).map((row) => row['id'])).toEqual([LATER_ID, EARLIER_ID])

      for (let round = 0; round < 5; round += 1) {
        const rows = await store.riskAssessments.list(ORG, { subjectType: SUPPLIER_SUBJECT, subjectId: supplierSubjectId(PARTY) })
        expect(rows.map((row) => row.id)).toEqual([EARLIER_ID, LATER_ID])
        const state = supplierFileState(readSupplierRows(rows))
        const step = state.checks.find((item) => item.requirement.id === requirement.id)
        expect(step?.latest).toMatchObject({ outcome: 'done', note: 'Licence seen' })
        expect(step?.entries).toBe(2)
        expect(state.couldNotComplete).toEqual([])
      }
    })

    it('numbers every append, even from separate writers, and nobody can set or change the number', async () => {
      for (let i = 0; i < 6; i += 1) await store.riskAssessments.append(ORG, supplierRow(PARTY, check('done', `Entry ${i}`), 'demo-pack'))
      const rows = await store.riskAssessments.list(ORG, { subjectType: SUPPLIER_SUBJECT })
      expect(rows.map((row) => (row.factors[0]?.['record'] as { note: string }).note)).toEqual([0, 1, 2, 3, 4, 5].map((i) => `Entry ${i}`))
      expect(
        await refused(
          `insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version, append_seq) values ($1::uuid, 'supplier_file', $2, 0, 'none', 'x', 'x', 1)`,
          [ORG, `supplier:${PARTY}`],
        ),
      ).toBe('428C9')
      expect(await refused(`update public.risk_assessments set factors = '[]'::jsonb`)).not.toBe('succeeded')
      expect(await refused(`delete from public.risk_assessments`)).not.toBe('succeeded')
    })

    it('refuses a supplier file for a party of another organisation, or of the wrong shape', async () => {
      await expect(store.riskAssessments.append(OTHER_ORG, supplierRow(PARTY, check('done', 'x'), 'demo-pack'))).rejects.toThrow()
      expect(await refused(`insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values ($1::uuid, 'supplier_file', $2, 0, 'none', 'x', 'x')`, [OTHER_ORG, `supplier:${PARTY}`])).toBe('IL004')
      expect(await refused(`insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values ($1::uuid, 'supplier_file', 'supplier:nobody', 0, 'none', 'x', 'x')`, [ORG])).toBe('23514')
      /* A party's risk assessment still names a real party and a real rating. */
      expect(await refused(`insert into public.risk_assessments (org_id, subject_type, subject_id, score, rating, engine_version, pack_version) values ($1::uuid, 'party', $2::uuid, 0, 'none', 'x', 'x')`, [ORG, PARTY])).toBe('23514')
      expect(await refused(`insert into public.risk_assessments (org_id, subject_type, subject_id, score, rating, engine_version, pack_version) values ($1::uuid, 'party', $2::uuid, 0, 'low', 'x', 'x')`, [ORG, id('party-nobody')])).toBe('IL004')
      expect(await refused(`insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values ($1::uuid, 'something_else', 'x', 0, 'none', 'x', 'x')`, [ORG])).toBe('23514')
    })

    it('keeps a party with a supplier file from being deleted', async () => {
      await store.riskAssessments.append(ORG, supplierRow(PARTY, check('done', 'Licence seen'), 'demo-pack'))
      await db.superuser(`delete from public.deal_parties where party_id = $1::uuid`, [PARTY])
      expect(await refused(`delete from public.parties where id = $1::uuid`, [PARTY])).toBe('IL005')
    })

    it('stores programme records and reads them back by subject', async () => {
      const record = { type: 'training.course' as const, courseId: 'demo-course', title: 'Demo course', content: [], roles: ['agent' as const], dueBy: null, repeatMonths: null, savedBy: officer.userId, at: AT }
      await store.riskAssessments.append(ORG, programmeRow(record, 'demo-pack'))
      const rows = await store.riskAssessments.list(ORG, { subjectType: 'programme', subjectId: 'course:demo-course' })
      expect(readProgrammeRows(rows).map((row) => row.record)).toEqual([record])
    })

    it('judges a party rating against the last appended assessment, not the larger id, when two carry the same time', async () => {
      /* Review: parties_rating_guard picked "the latest" assessment by created_at and then id, so a tie was broken by the random id. */
      await db.client.transaction(async (tx) => {
        await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'service_role', true)`, [JSON.stringify({ role: 'service_role' })])
        for (const [rowId, rating] of [[EARLIER_ID, 'high'], [LATER_ID, 'low']] as const) {
          await tx.query(
            `insert into public.risk_assessments (id, org_id, subject_type, subject_id, score, rating, factors, engine_version, pack_version)
             values ($1::text::uuid, $2::text::uuid, 'party', $3::text::uuid, 0, $4::text, '[]'::jsonb, 'demo', 'demo')`,
            [rowId, ORG, PARTY, rating],
          )
        }
      })
      /* The last assessment says low. A party rating of high would say more than it (and show agents the earlier, officer's rating). */
      expect(await refused(`update public.parties set risk_rating = 'high' where id = $1::uuid`, [PARTY])).toBe('IL003')
      expect(await refused(`update public.parties set risk_rating = 'low' where id = $1::uuid`, [PARTY])).toBe('succeeded')
      /* The store agrees on which one is the latest. */
      const rows = await store.riskAssessments.list(ORG, { subjectType: 'party', subjectId: PARTY })
      expect(rows.map((row) => row.rating)).toEqual(['high', 'low'])
    })

    it('stores an engagement entry against a deal of its own organisation only', async () => {
      /* Review: engagement entries (packages/core/src/platform/engagement.ts) were refused by the Postgres store like supplier files were. */
      const record = { type: 'engagement.red_flag' as const, engagementId: DEAL, flagId: 'demo-flag', note: 'Demo note', recordedBy: officer.userId, at: AT }
      await store.riskAssessments.append(ORG, engagementRecordRow(record, 'demo-pack'))
      const rows = await store.riskAssessments.list(ORG, { subjectType: ENGAGEMENT_SUBJECT, subjectId: engagementSubjectId(DEAL) })
      expect(rows.map((row) => [row.subjectType, row.subjectId, row.rating])).toEqual([[ENGAGEMENT_SUBJECT, `engagement:${DEAL}`, 'none']])
      await expect(store.riskAssessments.append(OTHER_ORG, engagementRecordRow(record, 'demo-pack'))).rejects.toThrow()
      expect(await refused(`insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values ($1::uuid, 'engagement', $2, 0, 'none', 'x', 'x')`, [OTHER_ORG, `engagement:${DEAL}`])).toBe('IL004')
      expect(await refused(`insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values ($1::uuid, 'engagement', 'engagement:nobody', 0, 'none', 'x', 'x')`, [ORG])).toBe('23514')
      /* The deal cannot be deleted while the entry stands. */
      expect(await refused(`delete from public.deals where id = $1::uuid`, [DEAL])).not.toBe('succeeded')
    })

    it('accepts only the documented programme subjects, so a programme row never poses as a supplier file or engagement', async () => {
      for (const ref of ['business', 'policy:demo-topic', 'course:demo-course']) {
        expect(await refused(`insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values ($1::uuid, 'programme', $2, 0, 'none', 'x', 'x')`, [ORG, ref])).toBe('succeeded')
      }
      for (const ref of [`supplier:${PARTY}`, `engagement:${DEAL}`, 'anything', 'policy:']) {
        expect(await refused(`insert into public.risk_assessments (org_id, subject_type, subject_ref, score, rating, engine_version, pack_version) values ($1::uuid, 'programme', $2, 0, 'none', 'x', 'x')`, [ORG, ref])).toBe('23514')
      }
    })

    it('shows an agent no supplier file or programme record, by any query', async () => {
      await store.riskAssessments.append(ORG, supplierRow(PARTY, check('done', 'Licence seen'), 'demo-pack'))
      const seen = await db.client.transaction(async (tx) => {
        await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'authenticated', true)`, [JSON.stringify({ sub: agent.userId, role: 'authenticated', aal: 'aal2' })])
        return tx.query(`select count(*)::text as n from public.risk_assessments`)
      })
      expect(seen[0]?.['n']).toBe('0')
      const officerSees = await db.client.transaction(async (tx) => {
        await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'authenticated', true)`, [JSON.stringify({ sub: officer.userId, role: 'authenticated', aal: 'aal2' })])
        return tx.query(`select count(*)::text as n from public.risk_assessments where subject_type = 'supplier_file'`)
      })
      expect(officerSees[0]?.['n']).toBe('1')
    })
  })
}

suite('supplier files and append order (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  suite('supplier files and append order (Postgres server)', () => createServerTestDatabase(serverUrl))
}
