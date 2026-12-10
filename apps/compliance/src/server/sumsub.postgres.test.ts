/**
 * The Sumsub pieces that live in the database, on PGlite with every migration
 * and, when IDENTLAYER_TEST_DATABASE_URL names a throwaway Postgres server,
 * on that server too:
 *  - the durable webhook seen-store (app.webhook_deliveries_seen,
 *    20261210241000_sumsub_webhook_seen.sql): a delivery is handled once
 *    across two server instances, also when both arrive at once, and a
 *    forgotten key is handled again; nobody signed in can read or write it.
 *  - the order of provider screening answers (screenings_provider_order,
 *    20261210241100_provider_screening_order.sql): an answer read earlier
 *    than one kept is refused by the database, also when both are written
 *    at the same moment.
 */
import { createHmac } from 'node:crypto'
import { StaleProviderScreeningError, type Store } from '@identlayer/core'
import { createPostgresStore } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { createPostgresSeenStore } from './webhooks/seen-store'
import { handleSumsubWebhook, type SumsubWebhookDeps } from './webhooks/sumsub'

const ORG = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d'
const SECRET = 'demo-webhook-secret'
const KEY = 'b'.repeat(64)

function signed(payload: Record<string, unknown>) {
  const rawBody = JSON.stringify(payload)
  return { rawBody, headers: { 'x-payload-digest': createHmac('sha256', SECRET).update(rawBody).digest('hex'), 'x-payload-digest-alg': 'HMAC_SHA256_HEX' } }
}

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    it('claims a delivery once across two instances, also at the same moment, and again after it is forgotten', async () => {
      db = await open()
      const opened = db
      const one = createPostgresSeenStore(() => opened.client, 'sumsub')
      const two = createPostgresSeenStore(() => opened.client, 'sumsub')
      const answers = await Promise.all([one.claim(KEY), two.claim(KEY), one.claim(KEY), two.claim(KEY)])
      expect(answers.filter(Boolean)).toHaveLength(1)
      expect(await two.claim(KEY)).toBe(false)
      await one.forget?.(KEY)
      expect(await two.claim(KEY)).toBe(true)
      /* Another provider's key space is its own. */
      expect(await createPostgresSeenStore(() => opened.client, 'other').claim(KEY)).toBe(true)
      await expect(Promise.resolve().then(() => one.claim('not-a-hash'))).rejects.toThrow()
    }, 120_000)

    it('drops a resent webhook on a second server instance', async () => {
      db = await open()
      const opened = db
      let handled = 0
      const deps = (): SumsubWebhookDeps => ({
        secretKey: SECRET,
        seenStore: createPostgresSeenStore(() => opened.client, 'sumsub'),
        system: {
          findVerification: async () => {
            handled += 1
            return null
          },
        },
        contextFor: async () => {
          throw new Error('not reached')
        },
        refuseTestEvents: true,
      })
      const delivery = signed({ applicantId: 'demoapplicant000000000001', type: 'applicantPending', sandboxMode: false })
      /* Not ours yet: the key is given back and the retry is handled, on either instance. */
      expect((await handleSumsubWebhook(delivery, deps())).status).toBe(503)
      expect((await handleSumsubWebhook(delivery, deps())).status).toBe(503)
      expect(handled).toBe(2)
      /* An event with no applicant is accepted once and dropped on the other instance. */
      const other = signed({ type: 'applicantPending', sandboxMode: false, correlationId: 'req-demo-pg' })
      expect((await handleSumsubWebhook(other, deps())).body.outcome).toBe('ignored_no_applicant')
      expect((await handleSumsubWebhook(other, deps())).body.outcome).toBe('duplicate')
    }, 120_000)

    it('keeps the seen-store away from everyone signed in', async () => {
      db = await open()
      const opened = db
      await createPostgresSeenStore(() => opened.client, 'sumsub').claim(KEY)
      const asRole = (role: string, statement: string) =>
        opened.client.transaction(async (tx) => {
          await tx.query(`select set_config('role', $1::text, true)`, [role])
          return tx.query(statement)
        })
      for (const role of ['authenticated', 'anon']) {
        await expect(asRole(role, `select * from app.webhook_deliveries_seen`)).rejects.toThrow()
        await expect(asRole(role, `delete from app.webhook_deliveries_seen`)).rejects.toThrow()
      }
      expect(await asRole('service_role', `select count(*)::text as n from app.webhook_deliveries_seen`)).toEqual([{ n: '1' }])
    }, 120_000)

    it('refuses a provider answer read before the newest one kept, also when both are written at once', async () => {
      db = await open()
      const opened = db
      const store: Store = createPostgresStore(opened.client)
      await store.organisations.insert({ id: ORG, type: 'brokerage', name: 'Demo order realty', slug: 'demo-order', tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
      const party = await store.parties.insert(ORG, { kind: 'company', displayName: 'Demo Order Holdings', residenceCountry: 'AE', nationalityCountry: 'AE', sumsubApplicantId: null, riskRating: null, status: 'invited' })
      const row = (iso: string | null, listId = 'provider:sumsub') => ({ partyId: party.id, listId, listVersionHash: 'c'.repeat(64), result: 'clear', matches: [], providerObservedAt: iso })
      await store.screenings.insert(ORG, row('2026-12-10T09:00:01.000Z'))
      await expect(store.screenings.insert(ORG, row('2026-12-10T09:00:00.000Z'))).rejects.toBeInstanceOf(StaleProviderScreeningError)
      const kept = await store.screenings.insert(ORG, row('2026-12-10T09:00:02.000Z'))
      expect(kept.providerObservedAt).toBe('2026-12-10T09:00:02.000Z')
      /* Our own screening (no provider time) and another list are not ordered against it. */
      await expect(store.screenings.insert(ORG, row(null))).resolves.toBeDefined()
      await expect(store.screenings.insert(ORG, row('2026-12-10T08:00:00.000Z', 'ae.uae_local_terrorist_list'))).resolves.toBeDefined()

      /* Two writes at once, newer and older: whichever lands, the older one never stands after the newer. */
      const results = await Promise.allSettled([store.screenings.insert(ORG, row('2026-12-10T09:00:04.000Z')), store.screenings.insert(ORG, row('2026-12-10T09:00:03.000Z'))])
      const rows = (await store.screenings.list(ORG, { partyId: party.id, listId: 'provider:sumsub' })).filter((item) => item.providerObservedAt)
      const newer = rows.find((item) => item.providerObservedAt === '2026-12-10T09:00:04.000Z')
      const older = rows.find((item) => item.providerObservedAt === '2026-12-10T09:00:03.000Z')
      expect(results[0]?.status).toBe('fulfilled')
      expect(newer).toBeDefined()
      /* The older one either was refused or was written first. */
      if (older !== undefined) expect(older.createdAt <= (newer?.createdAt ?? '')).toBe(true)
      else expect(results[1]?.status).toBe('rejected')
    }, 120_000)
  })
}

suite('Sumsub in the database (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('Sumsub in the database (Postgres server)', () => createServerTestDatabase(serverUrl))
