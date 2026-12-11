/**
 * What the database itself enforces underneath the Postgres store, proved by
 * running SQL as the roles a Supabase project has:
 *
 *  - row-level security: an agent (and a viewer, an admin, a developer)
 *    cannot select officer material rows, whatever the query;
 *  - append-only: nobody, not even the service role or the table owner, can
 *    update, delete or truncate an event, an issued file, a filing or an
 *    access log entry;
 *  - the status rules of supabase/migrations/20261209100000_store_alignment.sql.
 *
 * Runs on PGlite, and also on a real Postgres server when
 * IDENTLAYER_TEST_DATABASE_URL is set (see docs/SUPABASE.md).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildManifest, hashCanonical, ShareRefusedError, type Store } from '@identlayer/core'
import { agent, admin, DEAL, developerOfficer, id, managedOfficer, MANAGED_ORG, officer, ORG, DEV_ORG, PARTY, platformAdmin, seedContractFixture, viewer } from './contract'
import { createPostgresStore, DatabaseRuleError } from './postgres-store'
import { sqlState, type SqlParam } from './sql'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

type Who = { role: 'service_role' } | { role: 'authenticated'; userId: string; aal: 'aal1' | 'aal2' } | { role: 'owner' }

const OFFICER_TABLES = ['reports', 'report_filings', 'screenings', 'match_decisions', 'decisions', 'risk_assessments', 'enhanced_checks', 'events'] as const
const APPEND_ONLY_TABLES = ['events', 'files', 'report_filings', 'access_log', 'decisions', 'match_decisions', 'risk_assessments'] as const

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    let store: Store
    let reportId: string
    let fileId: string
    let consentHash: string

    /** Runs one statement as `who`, the way the store does. `owner` is the superuser that owns the tables. */
    async function as(who: Who, text: string, params: SqlParam[] = []): Promise<Array<Record<string, unknown>>> {
      if (who.role === 'owner') return db.superuser(text, params)
      return db.client.transaction(async (tx) => {
        const claims = who.role === 'service_role' ? { role: 'service_role' } : { sub: who.userId, role: 'authenticated', aal: who.aal }
        await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', $2::text, true)`, [JSON.stringify(claims), who.role])
        return tx.query(text, params)
      })
    }

    async function count(who: Who, table: string): Promise<number> {
      const [row] = await as(who, `select count(*)::text as n from public.${table} where org_id = $1::uuid`, [ORG])
      return Number(row?.['n'])
    }

    async function refused(who: Who, text: string): Promise<string> {
      try {
        await as(who, text)
      } catch (error) {
        return sqlState(error) ?? 'error'
      }
      return 'succeeded'
    }

    const user = (caller: { userId: string }, aal: 'aal1' | 'aal2' = 'aal2'): Who => ({ role: 'authenticated', userId: caller.userId, aal })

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
      /* Officer material of every kind, written as the app would. */
      const screening = await store.screenings.insert(ORG, {
        partyId: PARTY,
        listId: 'demo-list',
        listVersionHash: hashCanonical({ list: 'demo' }),
        result: 'possible_match',
        matches: [{ listEntryRef: 'DEMO-LIST-0005' }] as never,
      })
      await store.matchDecisions.append(ORG, {
        partyId: PARTY,
        listEntryReference: 'DEMO-LIST-0005',
        screeningId: screening.id,
        decision: 'false_positive',
        reason: 'Different date of birth',
        decidedBy: officer.userId,
        decidedAt: '2026-12-09T09:00:00.000Z',
        listEntryHash: null,
      })
      await store.riskAssessments.append(ORG, { subjectType: 'party', subjectId: PARTY, score: 12, rating: 'high', factors: [], engineVersion: 'demo', packVersion: 'demo' })
      await store.enhancedChecks.insert(ORG, { subjectType: 'party', subjectId: PARTY, measure: 'Bank letter', finding: 'Matches the declared salary', recordedBy: officer.userId })
      await store.decisions.append(officer, ORG, { subjectType: 'party', subjectId: PARTY, decision: 'proceed_after_enhanced_checks', reason: 'Enhanced checks complete' })
      const report = await store.reports.insert(officer, ORG, {
        type: 'STR',
        dealId: DEAL,
        partyId: PARTY,
        status: 'draft',
        triggerRuleId: null,
        dueAt: null,
        holdUntil: null,
        goamlReference: null,
        filedBy: null,
        filedAt: null,
        payload: { narrative: 'Demo narrative' },
      })
      reportId = report.id
      await store.reports.update(officer, ORG, reportId, { status: 'ready' })
      await store.reportFilings.append(officer, ORG, { reportId, goamlReference: 'DEMO-REF-1', filedAt: '2026-12-09T10:00:00.000Z' })
      await store.events.append(ORG, {
        subjectType: 'report',
        subjectId: reportId,
        kind: 'report.filed',
        actor: officer.userId,
        summary: 'Marked as filed',
        payloadHash: hashCanonical({ reportId }),
        officerOnly: true,
      })
      const consent = await store.events.append(ORG, {
        subjectType: 'party',
        subjectId: PARTY,
        kind: 'consent.recorded',
        actor: agent.userId,
        summary: 'Consent recorded',
        payloadHash: hashCanonical({ consent: true }),
        officerOnly: false,
      })
      consentHash = consent.hash
      const manifest = buildManifest([{ path: 'summary.json', bytes: new TextEncoder().encode('{}') }])
      /* A buyer file names the decider who issued it (20261211193000_buyer_file_rows_by_decider.sql): written in the officer's own session. */
      const issuer = createPostgresStore(db.client, { identity: { kind: 'user', userId: officer.userId, aal: 'aal2' } })
      const file = await issuer.files.append(officer, ORG, { kind: 'buyer_file', subjectId: DEAL, manifest, rootHash: manifest.rootHash, storagePath: 'files/demo', retainUntil: null })
      fileId = file.id
      await store.accessLog.append(ORG, { fileId, viewerUserId: officer.userId, viewerOrgId: ORG, at: '2026-12-09T11:00:00.000Z' })
    })

    afterEach(async () => {
      await db.close()
    })

    describe('row-level security: officer material', () => {
      it('is there: the service role and the officer read it', async () => {
        for (const table of OFFICER_TABLES) expect(await count({ role: 'service_role' }, table), table).toBeGreaterThan(0)
        for (const table of OFFICER_TABLES) expect(await count(user(officer), table), table).toBeGreaterThan(0)
      })

      it('an agent cannot select a single row of it, by any query', async () => {
        for (const table of OFFICER_TABLES) {
          expect(await count(user(agent, 'aal1'), table), table).toBe(0)
          expect(await count(user(agent, 'aal2'), table), table).toBe(0)
        }
        expect(await as(user(agent, 'aal1'), `select id from public.reports where id = $1::uuid`, [reportId])).toEqual([])
        expect(await as(user(agent, 'aal1'), `select count(*)::text as n from public.reports`)).toEqual([{ n: '0' }])
        /* The timeline the agent may read leaves out officer-only events, and has no seq to show a gap. */
        const timeline = await as(user(agent, 'aal1'), `select * from public.event_timeline($1::uuid)`, [ORG])
        expect(timeline.length).toBeGreaterThan(0)
        expect(timeline.some((row) => row['subject_type'] === 'report' || String(row['kind']).startsWith('report'))).toBe(false)
        expect(Object.keys(timeline[0] ?? {})).not.toContain('seq')
      })

      it('the same holds for a viewer, an admin and a developer', async () => {
        for (const caller of [viewer, admin, developerOfficer]) {
          for (const table of ['reports', 'report_filings', 'events'] as const) expect(await count(user(caller), table), `${table} as ${caller.role}`).toBe(0)
        }
        for (const table of OFFICER_TABLES) expect(await count(user(developerOfficer), table), table).toBe(0)
      })

      it('an officer without the second factor reads no reports', async () => {
        expect(await count(user(officer, 'aal1'), 'reports')).toBe(0)
        expect(await count(user(officer, 'aal1'), 'events')).toBe(0)
      })

      it('a store bound to the agent gets nothing back, and cannot write a report', async () => {
        const agentStore = createPostgresStore(db.client, { identity: { kind: 'user', userId: agent.userId, aal: 'aal1' } })
        expect(await agentStore.screenings.list(ORG)).toEqual([])
        expect(await agentStore.matchDecisions.list(ORG)).toEqual([])
        expect(await agentStore.decisions.list(ORG)).toEqual([])
        expect(await agentStore.riskAssessments.list(ORG)).toEqual([])
        expect(await agentStore.enhancedChecks.list(ORG)).toEqual([])
        expect(await agentStore.reports.list(agent, ORG)).toEqual([])
        /* The agent still reads their own deal. */
        expect(await agentStore.deals.get(ORG, DEAL)).toMatchObject({ id: DEAL })
        expect(
          await refused(user(agent, 'aal1'), `insert into public.reports (org_id, type, status, created_by) values ('${ORG}', 'STR', 'draft', '${agent.userId}')`),
        ).toBe('42501')
        expect(await refused(user(agent, 'aal1'), `update public.reports set payload = '{}'::jsonb where org_id = '${ORG}'`)).toBe('succeeded')
        /* An update the policy filters changes nothing. */
        expect((await store.reports.get(officer, ORG, reportId))?.payload).toEqual({ narrative: 'Demo narrative' })
      })

      it('an organisation sees only its own rows', async () => {
        const [row] = await as(user(developerOfficer), `select count(*)::text as n from public.deals`)
        expect(row?.['n']).toBe('0')
        const [own] = await as(user(developerOfficer), `select count(*)::text as n from public.organisations`)
        expect(own?.['n']).toBe('1')
        expect(DEV_ORG).not.toBe(ORG)
      })
    })

    describe('attacks as the roles a signed-in person can take straight to the database', () => {
      /* Anyone signed in holds their own access token and can send SQL through the Data API as `authenticated`. These run as that. */
      it('an agent cannot mark their own deal cleared, approved or completed, nor undo a decline', async () => {
        for (const status of ['cleared', 'approved', 'completed']) {
          expect(await refused(user(agent, 'aal1'), `update public.deals set status = '${status}' where id = '${DEAL}'`), status).toMatch(/^(IL003|42501)$/)
        }
        /* The fixture's party has an officer's proceed on it. After a decline, the agent cannot move it back to cleared. */
        await store.decisions.append(officer, ORG, { subjectType: 'party', subjectId: PARTY, decision: 'decline', reason: 'Source of funds not shown' })
        expect(await refused(user(agent, 'aal1'), `update public.parties set status = 'cleared' where id = '${PARTY}'`)).toMatch(/^(IL003|42501|succeeded)$/)
        const [party] = await as({ role: 'service_role' }, `select status from public.parties where id = $1::uuid`, [PARTY])
        expect(party?.['status']).toBe('declined')
        const [deal] = await as({ role: 'service_role' }, `select status from public.deals where id = $1::uuid`, [DEAL])
        expect(deal?.['status']).toBe('open')
      })

      it('no deal or party status can name a report, whoever writes it', async () => {
        for (const status of ['str_filed', 'reported', 'goaml_pending', 'suspicious_activity', 'sar', 'with_fiu', 'reporting']) {
          expect(await refused({ role: 'service_role' }, `update public.deals set status = '${status}' where id = '${DEAL}'`), status).toBe('23514')
          expect(await refused({ role: 'service_role' }, `update public.parties set status = '${status}' where id = '${PARTY}'`), status).toBe('23514')
        }
        /* The app's own words still go in. */
        for (const status of ['with_compliance', 'on_hold', 'in_progress', 'review_overdue']) {
          expect(await refused({ role: 'service_role' }, `update public.deals set status = '${status}' where id = '${DEAL}'`), status).toBe('succeeded')
        }
      })

      it('a managed officer who is not the named officer cannot decide or file, even straight to the database', async () => {
        await store.managedAssignments.insert(MANAGED_ORG, { clientOrgId: ORG, userId: managedOfficer.userId, namedAsOfficer: false })
        const before = await count({ role: 'service_role' }, 'decisions')
        expect(
          await refused(
            user(managedOfficer),
            `insert into public.decisions (org_id, subject_type, subject_id, decision, reason, officer_user_id) values ('${ORG}', 'deal', '${DEAL}', 'proceed', 'Demo reason', '${managedOfficer.userId}')`,
          ),
        ).toMatch(/^(IL002|42501)$/)
        expect(await count({ role: 'service_role' }, 'decisions')).toBe(before)
        /* A ready report that nobody has filed, so only the rule about who files can refuse it. */
        const second = await store.reports.insert(officer, ORG, { type: 'STR', dealId: DEAL, partyId: PARTY, status: 'draft', triggerRuleId: null, dueAt: null, holdUntil: null, goamlReference: null, filedBy: null, filedAt: null, payload: {} })
        await store.reports.update(officer, ORG, second.id, { status: 'ready' })
        expect(await as(user(managedOfficer), `select id::text from public.reports where id = $1::uuid`, [second.id])).toHaveLength(1)
        const filings = await count({ role: 'service_role' }, 'report_filings')
        expect(
          await refused(user(managedOfficer), `insert into public.report_filings (org_id, report_id, goaml_reference, filed_by) values ('${ORG}', '${second.id}', 'DEMO-REF-M', '${managedOfficer.userId}')`),
        ).toMatch(/^(IL002|42501)$/)
        expect(await count({ role: 'service_role' }, 'report_filings')).toBe(filings)
      })

      it('platform staff and a developer read no officer material and no other organisation', async () => {
        for (const caller of [platformAdmin, developerOfficer]) {
          for (const table of OFFICER_TABLES) expect(await count(user(caller), table), `${table} as ${caller.orgId}`).toBe(0)
          expect(await count(user(caller), 'deals'), 'deals').toBe(0)
          expect(await count(user(caller), 'parties'), 'parties').toBe(0)
          expect(await as(user(caller), `select * from public.event_timeline($1::uuid)`, [ORG])).toEqual([])
        }
      })

      it('a party shows the rating everyone may see, never the officer\'s fuller one', async () => {
        /* As assessPartyRisk does it: the full assessment, rated high because of an officer-only reason, then the view everyone may see on the party. */
        const second = await store.parties.insert(ORG, { kind: 'individual', displayName: 'Demo Rated Person', residenceCountry: null, nationalityCountry: null, sumsubApplicantId: null, riskRating: null, status: 'invited' })
        await store.dealParties.insert(ORG, { dealId: DEAL, partyId: second.id, side: 'seller' })
        await store.riskAssessments.append(ORG, { subjectType: 'party', subjectId: second.id, score: 80, rating: 'high', factors: [], engineVersion: 'demo', packVersion: 'demo' })
        const [straightAfter] = await as(user(agent, 'aal1'), `select risk_rating::text as r from public.parties where id = $1::uuid`, [second.id])
        expect(straightAfter, 'the agent reads the party').toBeDefined()
        expect(straightAfter?.['r'], 'the full rating never lands on the party').not.toBe('high')
        expect((await store.parties.update(ORG, second.id, { riskRating: 'low' })).riskRating).toBe('low')
        const [seen] = await as(user(agent, 'aal1'), `select risk_rating::text as r from public.parties where id = $1::uuid`, [second.id])
        expect(seen?.['r']).toBe('low')
        /* A rating still comes from an assessment, and never says more than it. */
        await store.riskAssessments.append(ORG, { subjectType: 'party', subjectId: second.id, score: 30, rating: 'medium', factors: [], engineVersion: 'demo', packVersion: 'demo' })
        await expect(store.parties.update(ORG, second.id, { riskRating: 'high' })).rejects.toMatchObject({ code: 'IL003' })
        const unrated = await store.parties.insert(ORG, { kind: 'individual', displayName: 'Demo Unrated Person', residenceCountry: null, nationalityCountry: null, sumsubApplicantId: null, riskRating: null, status: 'invited' })
        await expect(store.parties.update(ORG, unrated.id, { riskRating: 'low' })).rejects.toMatchObject({ code: 'IL003' })
      })

      it('an exit reads as a decline to an agent, never as an exit, at any moment', async () => {
        /* The app shows an exit as declined, so nobody outside compliance learns which kind of refusal it was. The database sets the status in the same statement as the decision. */
        await store.decisions.append(officer, ORG, { subjectType: 'deal', subjectId: DEAL, decision: 'exit_relationship', reason: 'Relationship ended' })
        const [deal] = await as(user(agent, 'aal1'), `select status from public.deals where id = $1::uuid`, [DEAL])
        expect(deal?.['status']).toBe('declined')
      })

      it('a link holder (the anonymous role) reads nothing', async () => {
        for (const table of [...OFFICER_TABLES, 'deals', 'parties', 'links', 'files', 'shares', 'memberships', 'organisations']) {
          const result = await db.client
            .transaction(async (tx) => {
              await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'anon', true)`, [JSON.stringify({ role: 'anon' })])
              return tx.query(`select count(*)::text as n from public.${table}`)
            })
            .then((rows) => rows[0]?.['n'])
            .catch((error: unknown) => sqlState(error))
          expect(['0', '42501'], `${table} as anon`).toContain(result)
        }
      })
    })

    describe('append-only, for every role', () => {
      it('nobody can update an event: not the agent, the officer, the service role or the table owner', async () => {
        const before = await as({ role: 'owner' }, `select hash, summary from public.events where org_id = $1::uuid order by seq`, [ORG])
        for (const who of [user(agent, 'aal1'), user(officer), { role: 'service_role' } as Who, { role: 'owner' } as Who]) {
          const update = await refused(who, `update public.events set summary = 'Changed' where org_id = '${ORG}'`)
          /* The officer and the agent have no update privilege (42501); the service role and the owner hit the trigger (IL001). */
          expect(['42501', 'IL001'], `update as ${who.role}`).toContain(update)
          expect(['42501', 'IL001'], `delete as ${who.role}`).toContain(await refused(who, `delete from public.events where org_id = '${ORG}'`))
        }
        expect(['42501', 'IL001']).toContain(await refused({ role: 'service_role' }, `truncate public.events cascade`))
        expect(['IL001']).toContain(await refused({ role: 'owner' }, `truncate public.events cascade`))
        expect(await as({ role: 'owner' }, `select hash, summary from public.events where org_id = $1::uuid order by seq`, [ORG])).toEqual(before)
        expect((await store.events.verify(ORG)).ok).toBe(true)
      })

      it('nobody can update or delete an issued file, a filing, an access log entry or a decision', async () => {
        for (const table of APPEND_ONLY_TABLES) {
          /* A row-level trigger only fires for a row, so each table must hold one for the refusal to mean anything. */
          expect(await count({ role: 'service_role' }, table), table).toBeGreaterThan(0)
          for (const who of [{ role: 'service_role' } as Who, { role: 'owner' } as Who, user(officer)]) {
            expect(['42501', 'IL001'], `update ${table} as ${who.role}`).toContain(await refused(who, `update public.${table} set org_id = org_id where org_id = '${ORG}'`))
            expect(['42501', 'IL001'], `delete ${table} as ${who.role}`).toContain(await refused(who, `delete from public.${table} where org_id = '${ORG}'`))
          }
        }
        expect(await count({ role: 'service_role' }, 'files')).toBe(1)
        expect(await count({ role: 'service_role' }, 'access_log')).toBe(1)
      })

      it('a filed report cannot be changed or deleted', async () => {
        expect(['42501', 'IL001', 'IL003']).toContain(await refused({ role: 'service_role' }, `update public.reports set payload = '{}'::jsonb where id = '${reportId}'`))
        expect(['42501', 'IL001', 'IL003']).toContain(await refused({ role: 'owner' }, `delete from public.reports where id = '${reportId}'`))
      })

      it('an edit made by switching the triggers off is caught by the chain', async () => {
        await db.superuser(`alter table public.events disable trigger user`)
        await db.superuser(`update public.events set summary = 'Edited behind the chain' where org_id = $1::uuid and seq = 2`, [ORG])
        await db.superuser(`alter table public.events enable always trigger events_append_only`)
        const check = await store.events.verify(ORG)
        expect(check.ok).toBe(false)
        expect(check.firstBrokenIndex).toBe(1)
      })
    })

    describe('the rules the app relies on', () => {
      it('a deal reads cleared only after an officer proceeds, and declined holds until another decision', async () => {
        await expect(store.deals.update(ORG, DEAL, { status: 'cleared' })).rejects.toMatchObject({ code: 'IL003' })
        await store.decisions.append(officer, ORG, { subjectType: 'deal', subjectId: DEAL, decision: 'proceed', reason: 'Checks complete' })
        expect((await store.deals.update(ORG, DEAL, { status: 'cleared' })).status).toBe('cleared')
        await store.decisions.append(officer, ORG, { subjectType: 'deal', subjectId: DEAL, decision: 'decline', reason: 'Source of funds not shown' })
        expect((await store.deals.get(ORG, DEAL))?.status).toBe('declined')
        await expect(store.deals.update(ORG, DEAL, { status: 'with_compliance' })).rejects.toBeInstanceOf(DatabaseRuleError)
        await store.decisions.append(officer, ORG, { subjectType: 'deal', subjectId: DEAL, decision: 'hold', reason: 'Waiting for the bank letter' })
        expect((await store.deals.get(ORG, DEAL))?.status).toBe('declined')
        expect((await store.deals.update(ORG, DEAL, { status: 'on_hold' })).status).toBe('on_hold')
        await store.decisions.append(officer, ORG, { subjectType: 'deal', subjectId: DEAL, decision: 'exit_relationship', reason: 'Relationship ended' })
        expect((await store.deals.update(ORG, DEAL, { status: 'declined' })).status).toBe('declined')
      })

      it('accepts an event by a party link and a share that names its consent by hash', async () => {
        const link = await store.links.insert(ORG, { partyId: PARTY, dealId: DEAL, purpose: 'onboarding', tokenHash: hashCanonical({ token: 'demo' }), expiresAt: '2026-12-20T00:00:00.000Z', usedAt: null })
        const event = await store.events.append(ORG, {
          subjectType: 'party',
          subjectId: PARTY,
          kind: 'link.opened',
          actor: `link:${link.id}`,
          summary: 'Link opened',
          payloadHash: hashCanonical({}),
          officerOnly: false,
        })
        expect(event.actor).toBe(`link:${link.id}`)
        const share = await store.shares.append(officer, ORG, { fileId, toOrgId: DEV_ORG, consentEventId: consentHash })
        expect(share.consentEventId).toBe(consentHash)
        /* Refusals of the share rules read as ShareRefusedError since the shares pass (shares-parity.test.ts holds each reason in both stores). */
        await expect(store.shares.append(officer, ORG, { fileId, toOrgId: DEV_ORG, consentEventId: hashCanonical({ other: true }) })).rejects.toBeInstanceOf(ShareRefusedError)
        await expect(store.shares.append(officer, ORG, { fileId, toOrgId: DEV_ORG, consentEventId: null })).rejects.toBeInstanceOf(ShareRefusedError)
      })

      it('refuses ids that are not uuids on write and finds nothing for them on read', async () => {
        expect(await store.deals.get(ORG, 'deal-1')).toBeNull()
        expect(await store.deals.list('org-demo-realty')).toEqual([])
        await expect(store.parties.insert('org-demo-realty', { kind: 'individual', displayName: 'Demo', residenceCountry: null, nationalityCountry: null, sumsubApplicantId: null, riskRating: null, status: 'invited' })).rejects.toThrow(/uuid/)
        expect(id('x')).toMatch(/^[0-9a-f-]{36}$/)
      })
    })
  })
}

suite('database rules (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('database rules (Postgres server)', () => createServerTestDatabase(serverUrl))
