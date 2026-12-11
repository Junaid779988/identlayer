/**
 * Retention in the database (20261210210000_retention_and_jobs.sql): legal
 * holds placed and released once by an officer, the retention date counted
 * as the pack counts it, the purge that stays off until the owner approves
 * and refuses anything held or not past its date, and the job log. On PGlite
 * with every migration applied, and on a real server when
 * IDENTLAYER_TEST_DATABASE_URL is set.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addDays, dubaiDate, type Caller, type Store } from '@identlayer/core'
import { admin, agent, DEAL, officer, ORG, owner, PARTY, seedContractFixture, viewer } from './contract'
import { createPostgresStore } from './postgres-store'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

const PACK = 'ae.real_estate'

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    let service: Store
    const bound = (caller: Caller) => createPostgresStore(db.client, { identity: { kind: 'user', userId: caller.userId, aal: 'aal2' }, callerAal: () => 'aal2' })
    /* As the service role, the way the retention job calls it. */
    const purge = (subjectType: 'deal' | 'party', subjectId: string) =>
      db.client.transaction(async (tx) => {
        await tx.query(`select set_config('role', 'service_role', true)`)
        return tx.query(`select app.retention_purge($1::uuid, $2::public.subject_kind, $3::uuid, 'system:jobs.retention') as r`, [ORG, subjectType, subjectId])
      })
    const callPurge = async (subjectType: 'deal' | 'party', subjectId: string): Promise<Record<string, unknown>> => {
      const rows = await db.superuser(`select app.retention_purge($1::uuid, $2::public.subject_kind, $3::uuid, 'system:jobs.retention') as r`, [ORG, subjectType, subjectId])
      return rows[0]!['r'] as Record<string, unknown>
    }
    const retentionEvent = (subjectType: 'deal' | 'party', subjectId: string, kind: string, occurredOn: string) =>
      db.superuser(`insert into public.retention_events (org_id, subject_type, subject_id, kind, occurred_on) values ($1::uuid, $2::public.subject_kind, $3::uuid, $4::public.retention_event_kind, $5::date)`, [ORG, subjectType, subjectId, kind, occurredOn])
    const enablePurge = () => db.superuser(`update app.retention_settings set purge_enabled = true, approved_by = 'Demo owner', approved_on = current_date`)
    /* Business dates are Dubai dates (core dubai-date.ts), in the database as in the app. */
    const today = () => dubaiDate(new Date())
    const yearsAgo = (years: number, days = 0) => {
      const [y, m, d] = today().split('-').map(Number) as [number, number, number]
      return new Date(Date.UTC(y - years, m - 1, d - days)).toISOString().slice(0, 10)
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
      await db.superuser(`update public.organisations set sector_pack_ids = array[$1::text] where id = $2::uuid`, [PACK, ORG])
    })

    afterEach(async () => {
      await db.close()
    })

    describe('legal holds', () => {
      it('an officer places a hold and releases it once, with a reason, in their own name', async () => {
        const store = bound(officer)
        const hold = await store.legalHolds.insert(ORG, { subjectType: 'party', subjectId: PARTY, reason: 'Demo court order', placedBy: officer.userId, releasedAt: null })
        expect(hold.releasedAt).toBeNull()
        const released = await store.legalHolds.update(ORG, hold.id, { releasedAt: new Date().toISOString(), releasedBy: officer.userId, releaseReason: 'Demo order lifted' })
        expect(released.releasedBy).toBe(officer.userId)
        expect(released.releaseReason).toBe('Demo order lifted')
        await expect(store.legalHolds.update(ORG, hold.id, { releaseReason: 'Changed later' })).rejects.toThrow()
      })

      it('a release with no reason, a change of the reason and a delete are refused', async () => {
        const store = bound(officer)
        const hold = await store.legalHolds.insert(ORG, { subjectType: 'deal', subjectId: DEAL, reason: 'Demo hold', placedBy: officer.userId, releasedAt: null })
        await expect(store.legalHolds.update(ORG, hold.id, { releasedAt: new Date().toISOString(), releasedBy: officer.userId, releaseReason: '   ' })).rejects.toThrow()
        await expect(store.legalHolds.update(ORG, hold.id, { reason: 'Rewritten' })).rejects.toThrow()
        await expect(db.superuser(`delete from public.legal_holds where id = $1::uuid`, [hold.id])).rejects.toThrow(/never deleted/)
        await expect(service.legalHolds.insert(ORG, { subjectType: 'deal', subjectId: DEAL, reason: 'Born released', placedBy: officer.userId, releasedAt: new Date().toISOString() })).rejects.toThrow()
      })

      /* Review of the jobs pass: placeLegalHold checks then inserts, so two officers at once could place two live holds. */
      it('one live hold per record, enforced by the database; a released one makes room', async () => {
        const store = bound(officer)
        const first = await store.legalHolds.insert(ORG, { subjectType: 'deal', subjectId: DEAL, reason: 'Demo first', placedBy: officer.userId, releasedAt: null })
        await expect(store.legalHolds.insert(ORG, { subjectType: 'deal', subjectId: DEAL, reason: 'Demo second', placedBy: officer.userId, releasedAt: null })).rejects.toThrow()
        await store.legalHolds.update(ORG, first.id, { releasedAt: new Date().toISOString(), releasedBy: officer.userId, releaseReason: 'Demo lifted' })
        await store.legalHolds.insert(ORG, { subjectType: 'deal', subjectId: DEAL, reason: 'Demo again', placedBy: officer.userId, releasedAt: null })
      })

      it('an agent neither reads nor places a hold', async () => {
        await bound(officer).legalHolds.insert(ORG, { subjectType: 'party', subjectId: PARTY, reason: 'Demo hold', placedBy: officer.userId, releasedAt: null })
        expect(await bound(agent).legalHolds.list(ORG)).toEqual([])
        await expect(bound(agent).legalHolds.insert(ORG, { subjectType: 'party', subjectId: PARTY, reason: 'Agent hold', placedBy: agent.userId, releasedAt: null })).rejects.toThrow()
      })
    })

    describe('retention events', () => {
      /* Review of the jobs pass: investigation_completed, inspection_completed and final_judgment give an investigation away (CLAUDE.md rule 3). */
      it('only officers and the owner read them; a viewer, an admin and an agent read none', async () => {
        await retentionEvent('deal', DEAL, 'investigation_completed', '2026-12-01')
        for (const caller of [viewer, admin, agent]) expect(await bound(caller).retentionEvents.list(ORG), caller.role).toEqual([])
        for (const caller of [officer, owner]) expect((await bound(caller).retentionEvents.list(ORG)).map((row) => row.kind), caller.role).toEqual(['investigation_completed'])
      })
    })

    describe('the retention date', () => {
      it('is the pack years from the latest event, and null with none', async () => {
        const until = async () => (await db.superuser(`select app.retain_until($1::uuid, 'party', $2::uuid)::text as d`, [ORG, PARTY]))[0]!['d']
        expect(await until()).toBeNull()
        await retentionEvent('party', PARTY, 'relationship_ended', '2020-03-01')
        await retentionEvent('party', PARTY, 'investigation_completed', '2021-06-15')
        expect(await until()).toBe('2026-06-15')
      })

      it('29 February plus five years is 1 March, as the engine counts it', async () => {
        await retentionEvent('party', PARTY, 'relationship_ended', '2024-02-29')
        expect((await db.superuser(`select app.retain_until($1::uuid, 'party', $2::uuid)::text as d`, [ORG, PARTY]))[0]!['d']).toBe('2029-03-01')
      })
    })

    describe('the purge', () => {
      it('is off until the owner approves, and the refusal is logged', async () => {
        await retentionEvent('party', PARTY, 'relationship_ended', yearsAgo(6))
        expect(await callPurge('party', PARTY)).toMatchObject({ outcome: 'refused', refusal: 'purge_off' })
        expect((await service.parties.get(ORG, PARTY))?.displayName).toBe('Demo Buyer Fixture')
        const log = await db.superuser(`select outcome, refusal from app.retention_purges`)
        expect(log).toEqual([{ outcome: 'refused', refusal: 'purge_off' }])
      })

      it('refuses a record with no date, one not past its date, and one under a hold', async () => {
        await enablePurge()
        expect(await callPurge('party', PARTY)).toMatchObject({ refusal: 'no_retention_date' })
        await retentionEvent('party', PARTY, 'relationship_ended', yearsAgo(5))
        expect(await callPurge('party', PARTY)).toMatchObject({ refusal: 'not_due', retainUntil: today() })
        await retentionEvent('party', PARTY, 'relationship_ended', yearsAgo(6))
        /* The latest event counts, and the latest is still five years ago today. */
        expect(await callPurge('party', PARTY)).toMatchObject({ refusal: 'not_due' })
      })

      it('a hold on the party, or on a deal it is on, stops the purge; a released hold does not', async () => {
        await enablePurge()
        await retentionEvent('party', PARTY, 'relationship_ended', yearsAgo(6))
        const store = bound(officer)
        const hold = await store.legalHolds.insert(ORG, { subjectType: 'deal', subjectId: DEAL, reason: 'Demo court order', placedBy: officer.userId, releasedAt: null })
        expect(await callPurge('party', PARTY)).toMatchObject({ refusal: 'legal_hold' })
        await store.legalHolds.update(ORG, hold.id, { releasedAt: new Date().toISOString(), releasedBy: officer.userId, releaseReason: 'Demo order lifted' })
        const done = await callPurge('party', PARTY)
        expect(done).toMatchObject({ outcome: 'purged' })
        expect((done['removed'] as Record<string, number>)['parties']).toBe(1)
      })

      it('a purge removes the personal data, keeps the evidence and writes an officer-only event', async () => {
        await enablePurge()
        await db.superuser(`update public.parties set residence_country = 'AE', sumsub_applicant_id = 'demo-applicant' where id = $1::uuid`, [PARTY])
        await db.superuser(
          `insert into public.links (org_id, party_id, deal_id, purpose, token_hash, expires_at) values ($1::uuid, $2::uuid, $3::uuid, 'party_flow', repeat('a', 64), now())`,
          [ORG, PARTY, DEAL],
        )
        await retentionEvent('party', PARTY, 'relationship_ended', yearsAgo(6))
        expect(await callPurge('party', PARTY)).toMatchObject({ outcome: 'purged' })
        const party = await service.parties.get(ORG, PARTY)
        expect(party).toMatchObject({ displayName: 'Removed under retention', residenceCountry: null, sumsubApplicantId: null })
        expect(await service.links.list(ORG, { partyId: PARTY })).toEqual([])
        expect(await service.retentionEvents.list(ORG)).toHaveLength(1)
        const events = await db.superuser(`select kind, officer_only, summary from public.events where org_id = $1::uuid and kind = 'retention.purged'`, [ORG])
        expect(events).toEqual([{ kind: 'retention.purged', officer_only: true, summary: 'Personal data removed after the retention period' }])
        expect((await db.superuser(`select public.verify_event_chain($1::uuid) as broken`, [ORG]))[0]!['broken']).toBeNull()
      })

      it('clears a trust\'s class of beneficiaries with its other personal fields, and only the purge may (trusts on every surface pass)', async () => {
        await enablePurge()
        const [row] = await db.superuser(
          `insert into public.parties (org_id, kind, display_name, residence_country, created_by) values ($1::uuid, 'legal_arrangement', 'Demo Avon Family Trust', 'GB', $2::uuid) returning id`,
          [ORG, officer.userId],
        )
        const trust = String(row!['id'])
        await db.superuser(`update public.parties set beneficiary_class = 'Demo grandchildren of the settlor' where id = $1::uuid`, [trust])
        /* Outside the purge nobody clears it, the server included. */
        await expect(db.superuser(`update public.parties set beneficiary_class = null where id = $1::uuid`, [trust])).rejects.toThrow(/recorded once/)
        await retentionEvent('party', trust, 'relationship_ended', yearsAgo(6))
        const done = await callPurge('party', trust)
        expect(done).toMatchObject({ outcome: 'purged' })
        expect(await service.parties.get(ORG, trust)).toMatchObject({ displayName: 'Removed under retention', residenceCountry: null, beneficiaryClass: null })
        /* The path closes behind the purge: the setting it used is empty again. */
        const [setting] = await db.superuser(`select coalesce(current_setting('identlayer.purging_party', true), '') as v`)
        expect(setting!['v']).toBe('')
        expect((await db.superuser(`select public.verify_event_chain($1::uuid) as broken`, [ORG]))[0]!['broken']).toBeNull()
      })

      it('a file issued about the record with a later retention date stops the purge', async () => {
        await enablePurge()
        await retentionEvent('party', PARTY, 'relationship_ended', yearsAgo(6))
        await db.superuser(
          `insert into public.files (org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, retain_until, created_by) values ($1::uuid, 'buyer_file', 'party', $2::uuid, '{}'::jsonb, repeat('b', 64), 'files/demo', current_date + 30, $3::uuid)`,
          [ORG, PARTY, officer.userId],
        )
        expect(await callPurge('party', PARTY)).toMatchObject({ refusal: 'not_due' })
      })

      it('nobody signed in may run it, and the purge log is append-only', async () => {
        await expect(purge('party', PARTY)).resolves.toBeDefined()
        await expect(
          db.client.transaction(async (tx) => {
            await tx.query(`select set_config('role', 'authenticated', true)`)
            return tx.query(`select app.retention_purge($1::uuid, 'party', $2::uuid, 'system:x')`, [ORG, PARTY])
          }),
        ).rejects.toThrow()
        await expect(db.superuser(`delete from app.retention_purges`)).rejects.toThrow(/append-only/)
        await expect(db.superuser(`update app.retention_purges set outcome = 'purged'`)).rejects.toThrow(/append-only/)
      })

      it('reads today as the Dubai date whatever the session time zone, so it never purges a day early (dates review)', async () => {
        /*
         * Dates review, 10 December 2026. The purge compared with current_date,
         * the date in the session's time zone. The job decides "due" on the
         * Dubai date (purgeVerdict, core jobs.ts); a session ahead of Dubai
         * purged a record on its last retention day. A time zone is picked
         * whose date differs from Dubai's now: 15 hours ahead of UTC is the
         * next day once it is 13:00 in Dubai, 12 hours behind is the day before
         * until 16:00 in Dubai.
         */
        await enablePurge()
        const dubaiHour = (new Date().getUTCHours() + 4) % 24
        const ahead = dubaiHour >= 13
        const zone = ahead ? `interval '+15:00' hour to minute` : `interval '-12:00' hour to minute`
        /* Retained until Dubai's today (not yet due), or until Dubai's yesterday (due). */
        const until = ahead ? today() : addDays(today(), -1)
        const [y, m, d] = until.split('-').map(Number) as [number, number, number]
        await retentionEvent('party', PARTY, 'relationship_ended', new Date(Date.UTC(y - 5, m - 1, d)).toISOString().slice(0, 10))
        const run = await db.client.transaction(async (tx) => {
          await tx.query(`set local time zone ${zone}`)
          const local = (await tx.query(`select current_date::text as d`))[0]!['d']
          expect(local).not.toBe(today())
          expect((await tx.query(`select app.business_date()::text as d`))[0]!['d']).toBe(today())
          return (await tx.query(`select app.retention_purge($1::uuid, 'party', $2::uuid, 'system:jobs.retention') as r`, [ORG, PARTY]))[0]!['r'] as Record<string, unknown>
        })
        expect(run).toMatchObject(ahead ? { outcome: 'refused', refusal: 'not_due', retainUntil: until } : { outcome: 'purged', retainUntil: until })
      })

      it('refuses a caller that is not a named job', async () => {
        await expect(db.superuser(`select app.retention_purge($1::uuid, 'party', $2::uuid, 'someone')`, [ORG, PARTY])).rejects.toThrow(/named job/)
      })
    })

    describe('the job log', () => {
      it('a run phase is written once, a mark once, and neither changes', async () => {
        const run = '00000000-0000-4000-8000-000000000001'
        await db.superuser(`insert into app.job_runs (run_id, job, run_key, phase) values ($1::uuid, 'reminders', '2026-12-10', 'started')`, [run])
        await expect(db.superuser(`insert into app.job_runs (run_id, job, run_key, phase) values ($1::uuid, 'reminders', '2026-12-10', 'started')`, [run])).rejects.toThrow()
        await db.superuser(`insert into app.job_marks (key, job) values ('reminder:x:due_soon', 'reminders')`)
        await expect(db.superuser(`insert into app.job_marks (key, job) values ('reminder:x:due_soon', 'reminders')`)).rejects.toThrow()
        await expect(db.superuser(`delete from app.job_marks`)).rejects.toThrow(/append-only/)
        await expect(db.superuser(`update app.job_runs set phase = 'failed'`)).rejects.toThrow(/append-only/)
      })
    })
  })
}

suite('retention and jobs on PGlite', createTestDatabase)
const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl) suite('retention and jobs on a Postgres server', () => createServerTestDatabase(serverUrl))
