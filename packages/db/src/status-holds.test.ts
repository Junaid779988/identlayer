/**
 * A hold is kept off the status column (tipping off, CLAUDE.md rule 3;
 * 20261210200000_hold_kept_from_status.sql). On a store bound to the agent the
 * deal and party read exactly as before the officer's hold, by every read the
 * store makes; the officer, the owner and the service role read `on_hold`. On
 * PGlite with every migration applied, and on a real server when
 * IDENTLAYER_TEST_DATABASE_URL is set.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Caller, Store } from '@identlayer/core'
import { agent, DEAL, officer, ORG, owner, PARTY, seedContractFixture } from './contract'
import { createPostgresStore } from './postgres-store'
import { sqlState } from './sql'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    let service: Store
    const bound = (caller: Caller, aal: 'aal1' | 'aal2' = 'aal2') =>
      createPostgresStore(db.client, { identity: { kind: 'user', userId: caller.userId, aal }, callerAal: () => aal })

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

    async function hold(): Promise<void> {
      const store = bound(officer)
      await store.decisions.append(officer, ORG, { subjectType: 'deal', subjectId: DEAL, decision: 'hold', reason: 'Demo waiting for a bank letter' })
      expect((await store.deals.update(ORG, DEAL, { status: 'on_hold' })).status).toBe('on_hold')
      await store.decisions.append(officer, ORG, { subjectType: 'party', subjectId: PARTY, decision: 'hold', reason: 'Demo waiting for a bank letter' })
      expect((await store.parties.update(ORG, PARTY, { status: 'on_hold' })).status).toBe('on_hold')
    }

    it('the agent reads the same deal and party before and after the hold, at either level', async () => {
      const read = async (aal: 'aal1' | 'aal2') => {
        const store = bound(agent, aal)
        return { deal: await store.deals.get(ORG, DEAL), deals: await store.deals.list(ORG), party: await store.parties.get(ORG, PARTY), parties: await store.parties.list(ORG) }
      }
      const before = { aal1: await read('aal1'), aal2: await read('aal2') }
      expect(before.aal1.deal).not.toBeNull()
      expect(before.aal1.party).not.toBeNull()
      await hold()
      expect(await read('aal1')).toEqual(before.aal1)
      expect(await read('aal2')).toEqual(before.aal2)
      expect(JSON.stringify(await read('aal2'))).not.toMatch(/on_hold|hold/)
      /* A list filtered by the held word finds nothing for the agent. */
      expect(await bound(agent).deals.list(ORG, { status: 'on_hold' })).toEqual([])
    })

    it('the officer, the owner and the service role read on_hold, and the list filter finds it', async () => {
      await hold()
      for (const store of [bound(officer), bound(owner), service]) {
        expect((await store.deals.get(ORG, DEAL))?.status).toBe('on_hold')
        expect((await store.parties.get(ORG, PARTY))?.status).toBe('on_hold')
        expect((await store.deals.list(ORG, { status: 'on_hold' })).map((deal) => deal.id)).toEqual([DEAL])
      }
      /* Before the second factor, the officer reads no hold. */
      expect((await bound(officer, 'aal1').deals.get(ORG, DEAL))?.status).not.toBe('on_hold')
    })

    it('nothing stores on_hold, and a new status ends the hold', async () => {
      await hold()
      const stored = await db.superuser(`select status from public.deals where id = $1::uuid union all select status from public.parties where id = $2::uuid`, [DEAL, PARTY])
      expect(stored.map((row) => row['status'])).not.toContain('on_hold')
      await bound(officer).deals.update(ORG, DEAL, { status: 'open' })
      expect((await service.deals.get(ORG, DEAL))?.status).toBe('open')
      expect(await db.superuser(`select 1 from public.status_holds where subject_id = $1::uuid`, [DEAL])).toHaveLength(0)
    })

    it('the agent can neither place a hold nor read or write the table', async () => {
      const code = (promise: Promise<unknown>) => promise.then(() => 'succeeded').catch((error: unknown) => sqlState(error) ?? String(error))
      expect(await code(bound(agent).deals.update(ORG, DEAL, { status: 'on_hold' }))).toBe('42501')
      await hold()
      /* The same answer on a held deal, so the refusal says nothing about a hold. */
      expect(await code(bound(agent).deals.update(ORG, DEAL, { status: 'on_hold' }))).toBe('42501')
      const asAgent = (sql: string) =>
        db.client.transaction(async (tx) => {
          await tx.query(`select set_config('request.jwt.claims', $1::text, true), set_config('role', 'authenticated', true)`, [JSON.stringify({ sub: agent.userId, role: 'authenticated', aal: 'aal2' })])
          return tx.query(sql)
        })
      expect(await asAgent('select * from public.status_holds')).toEqual([])
      expect(await asAgent(`select app.status_as_seen('deal', id, status) as status from public.deals`)).not.toContainEqual({ status: 'on_hold' })
      expect(await code(asAgent(`delete from public.status_holds`))).toBe('42501')
    })
  })
}

suite('holds kept off the status (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('holds kept off the status (Postgres server)', () => createServerTestDatabase(serverUrl))
