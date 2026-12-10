/**
 * Billing records on Postgres (app.billing_records,
 * supabase/migrations/20261210200100_billing_records.sql), on PGlite with
 * every migration and, when IDENTLAYER_TEST_DATABASE_URL names a throwaway
 * Postgres server, on that server too. The webhook's record and its event are
 * one transaction; records are append-only and once per source id; nobody
 * signed in can read or write them. Stripe is the real SDK with a fake at
 * the HTTP boundary.
 */
import type { Store } from '@identlayer/core'
import { atomically, createPostgresStore } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import Stripe from 'stripe'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL } from '../test/harness'
import { buildSystemCtx } from './ctx-factory'
import { createMemoryGateways } from './gateways'
import { createPostgresBillingRecords } from './gateways/billing-records'
import { createStripeBillingGateway } from './gateways/billing-stripe'
import { answer, createFakeStripe, fakeSubscription } from './gateways/testing/stripe-fake'
import { createSystemPort } from './system'
import { handleStripeWebhook, STRIPE_WEBHOOK_ACTOR } from './webhooks/stripe'

const ORG = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f'
const OWNER = { userId: '8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f1a', orgId: ORG, role: 'owner' as const, orgType: 'brokerage' as const }
const SECRET = 'whsec_demo_postgres_secret'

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
      await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [OWNER.userId])
      await bare.organisations.insert({ id: ORG, type: 'brokerage', name: 'Demo billing realty', slug: 'demo-billing', tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
      await bare.memberships.insert(ORG, { userId: OWNER.userId, role: 'owner', mfaRequired: true })
      const records = createPostgresBillingRecords(() => opened.client)
      const fake = createFakeStripe()
      const gateways = { ...createMemoryGateways(), billing: createStripeBillingGateway({ secretKey: 'sk_test_demo', webhookSecret: SECRET, meterEventName: null, livemode: false, prices: { brokerage: { base: 'price_demo_base', overage: null } } }, fake.client), billingRecords: records }
      const system = createSystemPort(bare, { atomically: (fn) => atomically(opened.client, fn) })
      const now = new Date()
      const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
      const periodEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
      fake.on(answer('GET', '/v1/subscriptions/sub_demo', fakeSubscription({ id: 'sub_demo', customer: 'cus_demo', status: 'active', priceId: 'price_demo_base', quantity: 4, periodStart, periodEnd, orgId: ORG })))
      const deps = {
        billing: gateways.billing,
        records,
        contextFor: async (orgId: string) => buildSystemCtx({ store: bare, gateways, baseUrl: TEST_BASE_URL, now: new Date(), system }, orgId, STRIPE_WEBHOOK_ACTOR),
        organisationExists: async (orgId: string) => (await system.organisationType(orgId)) !== null,
        platformContext: async () => null,
        now: () => new Date('2026-12-10T08:00:00.123Z'),
      }
      const delivery = (id: string) => {
        const rawBody = JSON.stringify({ id, object: 'event', type: 'checkout.session.completed', livemode: false, created: Math.floor(Date.now() / 1000), data: { object: { id: 'cs_demo', object: 'checkout.session', client_reference_id: ORG, customer: 'cus_demo', subscription: 'sub_demo' } } })
        return { rawBody, signature: Stripe.webhooks.generateTestHeaderString({ payload: rawBody, secret: SECRET }) }
      }
      const billingEvents = async () => (await bare.events.list(OWNER, ORG)).filter((event) => event.kind.startsWith('billing.'))
      return { opened, bare, records, deps, delivery, billingEvents, periodStart, periodEnd }
    }

    it('records a subscription and its event once, however often the delivery comes', async () => {
      const { records, deps, delivery, billingEvents, bare, periodStart, periodEnd } = await setUp()
      const event = delivery('evt_demo_pg_1')
      const answers = await Promise.all([handleStripeWebhook(event, deps), handleStripeWebhook(event, deps), handleStripeWebhook(event, deps)])
      expect(answers.map((item) => item.body.outcome).sort()).toEqual(['duplicate', 'duplicate', 'recorded'])
      expect(await records.list(ORG)).toEqual([
        expect.objectContaining({ kind: 'subscription', orgId: ORG, sourceId: 'evt_demo_pg_1', customerId: 'cus_demo', subscriptionId: 'sub_demo', status: 'active', planId: 'brokerage', quantity: 4, managedService: false, periodStart: periodStart.toISOString(), periodEnd: periodEnd.toISOString(), observedAt: '2026-12-10T08:00:00.123Z' }),
      ])
      expect((await billingEvents()).map((item) => item.kind)).toEqual(['billing.subscription_recorded'])
      expect((await bare.events.verify(ORG)).ok).toBe(true)
      expect(await records.orgIds()).toEqual([ORG])
      expect(await records.orgOfCustomer('cus_demo')).toBe(ORG)
      expect(await records.orgOfCustomer('cus_other')).toBeNull()
    }, 120_000)

    it('keeps usage records and reads them back in order', async () => {
      const { records, periodStart, periodEnd } = await setUp()
      const base = { orgId: ORG, customerId: 'cus_demo', subscriptionId: 'sub_demo', periodStart: periodStart.toISOString(), periodEnd: periodEnd.toISOString() }
      expect(await records.append({ ...base, kind: 'usage_reported', sourceId: 'il-usage-a', value: 2 })).toBe('recorded')
      expect(await records.append({ ...base, kind: 'usage_reported', sourceId: 'il-usage-a', value: 2 })).toBe('duplicate')
      expect(await records.append({ ...base, kind: 'usage_reported', sourceId: 'il-usage-b', value: 1 })).toBe('recorded')
      expect((await records.list(ORG)).map((row) => [row.sourceId, row.kind === 'usage_reported' ? row.value : null])).toEqual([
        ['il-usage-a', 2],
        ['il-usage-b', 1],
      ])
      /* No subscription on record yet: the usage job has no organisation to visit. */
      expect(await records.orgIds()).toEqual([])
    }, 120_000)

    it('keeps the checkout lock: one record per key, a first checkout with no customer, read back as written', async () => {
      const { opened, records } = await setUp()
      const expiresAt = '2026-12-10T08:30:00.000Z'
      const lock = { kind: 'checkout_started' as const, orgId: ORG, sourceId: `il-checkout-${ORG}-0`, customerId: null, planId: 'brokerage', quantity: 3, expiresAt }
      const outcomes = await Promise.all([records.append(lock), records.append(lock), records.append({ ...lock, planId: 'brokerage_managed' })])
      expect(outcomes.sort()).toEqual(['duplicate', 'duplicate', 'recorded'])
      expect(await records.append({ ...lock, sourceId: `il-checkout-${ORG}-1`, customerId: 'cus_demo' })).toBe('recorded')
      const read = await records.list(ORG)
      expect(read).toHaveLength(2)
      expect(read[0]).toMatchObject({ kind: 'checkout_started', sourceId: `il-checkout-${ORG}-0`, customerId: null, quantity: 3, expiresAt })
      expect(read[1]).toMatchObject({ kind: 'checkout_started', customerId: 'cus_demo' })
      /* A checkout is not a subscription: the usage job has nobody to visit, and its customer names no organisation. */
      expect(await records.orgIds()).toEqual([])
      expect(await records.orgOfCustomer('cus_demo')).toBeNull()
      /* The shape is the database's too: no checkout without a time it closes, no subscription record without a customer. */
      const insert = (columns: string, values: string) => opened.superuser(`insert into app.billing_records (id, org_id, kind, source_id, ${columns}) values (gen_random_uuid(), '${ORG}', ${values})`)
      await expect(insert('plan_id, quantity', `'checkout_started', 'x-1', 'brokerage', 1`)).rejects.toThrow()
      await expect(insert('plan_id, quantity, expires_at', `'checkout_started', 'x-2', 'brokerage', 0, now()`)).rejects.toThrow()
      await expect(insert('subscription_id, status, observed_at', `'subscription', 'x-3', 'sub_x', 'active', now()`)).rejects.toThrow()
    }, 120_000)

    it('takes the record back when its event cannot be written', async () => {
      const { opened, records, deps, delivery, billingEvents } = await setUp()
      /* An event whose summary the database refuses makes the transaction fail after the record is written. */
      await opened.superuser(`create function public.demo_refuse_billing_event() returns trigger language plpgsql as $$ begin if new.kind like 'billing.%' then raise exception 'refused for the test'; end if; return new; end $$`)
      await opened.superuser(`create trigger demo_refuse_billing_event before insert on public.events for each row execute function public.demo_refuse_billing_event()`)
      expect((await handleStripeWebhook(delivery('evt_demo_pg_2'), deps)).status).toBe(503)
      expect(await records.list(ORG)).toEqual([])
      expect(await billingEvents()).toEqual([])
      await opened.superuser(`drop trigger demo_refuse_billing_event on public.events`)
      expect((await handleStripeWebhook(delivery('evt_demo_pg_2'), deps)).body.outcome).toBe('recorded')
      expect(await records.list(ORG)).toHaveLength(1)
    }, 120_000)

    it('refuses every change to a record, and every signed-in reader', async () => {
      const { opened, deps, delivery } = await setUp()
      await handleStripeWebhook(delivery('evt_demo_pg_3'), deps)
      const asRole = (role: string, statement: string) =>
        opened.client.transaction(async (tx) => {
          await tx.query(`select set_config('role', $1::text, true)`, [role])
          return tx.query(statement)
        })
      await expect(asRole('service_role', `update app.billing_records set status = 'canceled'`)).rejects.toThrow()
      await expect(asRole('service_role', `delete from app.billing_records`)).rejects.toThrow()
      await expect(opened.superuser(`update app.billing_records set status = 'canceled'`)).rejects.toThrow(/append-only/)
      await expect(opened.superuser(`delete from app.billing_records`)).rejects.toThrow(/append-only/)
      for (const role of ['authenticated', 'anon']) await expect(asRole(role, `select * from app.billing_records`)).rejects.toThrow()
      expect(await asRole('service_role', `select count(*)::text as n from app.billing_records`)).toEqual([{ n: '1' }])
    }, 120_000)
  })
}

suite('billing records (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('billing records (Postgres server)', () => createServerTestDatabase(serverUrl))
