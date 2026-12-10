/**
 * Billing with Stripe connected, on the local demo store: the webhook records
 * subscription state append-only and once per event, the billing page reads
 * it back, seats are enforced on invitations, and overage is reported as
 * meter events. Stripe is the real SDK with a fake at the HTTP boundary
 * (../gateways/testing/stripe-fake.ts). Billing without Stripe (the local
 * demo path) is in ./account.test.ts and must stay as it is.
 */
import Stripe from 'stripe'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_ORGS } from '../personas'
import { seededHarness, type Harness } from '../../test/harness'
import billingWords from '../../messages/en/billing.json'
import { PLANS } from '../../config/plans'
import { createStripeBillingGateway, type StripeBillingConfig } from '../gateways/billing-stripe'
import { answer, createFakeStripe, fakeSubscription, type FakeStripe } from '../gateways/testing/stripe-fake'
import { createMemoryBillingRecords } from '../gateways/billing-records'
import { handleStripeWebhook, STRIPE_WEBHOOK_ACTOR, type StripeWebhookDeps } from '../webhooks/stripe'
import { billingOverview, inviteMember, openBillingPortal, reportBillingUsage, startCheckout, UseCaseError } from '.'

const SECRET = 'whsec_demo_usecase_secret'
const ORG = DEMO_ORGS.realty.id

const CONFIG: StripeBillingConfig = {
  secretKey: 'sk_test_demo',
  webhookSecret: SECRET,
  meterEventName: 'demo_verifications',
  prices: {
    brokerage: { base: 'price_demo_base', overage: 'price_demo_overage' },
    brokerage_managed: { base: 'price_demo_managed', overage: null },
    developer: { base: null, overage: null },
  },
}

async function failure(promise: Promise<unknown>): Promise<{ code: string; details: readonly string[] }> {
  try {
    await promise
    return { code: 'ok', details: [] }
  } catch (error) {
    if (error instanceof UseCaseError) return { code: error.code, details: error.details }
    throw error
  }
}

let h: Harness
let fake: FakeStripe
let periodStart: Date
let periodEnd: Date

function connect(included: number | null = null) {
  fake = createFakeStripe()
  const stripe = createStripeBillingGateway(CONFIG, fake.client)
  /* The included number is the owner's to set in src/config/plans.ts (null today). Tests set one to exercise the arithmetic. */
  h.gateways.billing = { ...stripe, plans: () => PLANS.map((plan) => ({ ...plan, verificationsIncluded: included })) }
  h.gateways.billingRecords = createMemoryBillingRecords(() => h.now)
}

function deps(): StripeWebhookDeps {
  return {
    billing: h.gateways.billing,
    records: h.gateways.billingRecords,
    contextFor: async (orgId) => h.asSystem(orgId, STRIPE_WEBHOOK_ACTOR),
    organisationExists: async (orgId) => (await h.system.organisationType(orgId)) !== null,
    now: () => h.now,
  }
}

function subscriptionIs(over: { status?: string; quantity?: number; priceId?: string; id?: string } = {}) {
  fake.on(
    answer(
      'GET',
      `/v1/subscriptions/${over.id ?? 'sub_demo'}`,
      fakeSubscription({ id: over.id ?? 'sub_demo', customer: 'cus_demo', status: over.status ?? 'active', priceId: over.priceId ?? 'price_demo_base', quantity: over.quantity ?? 10, periodStart, periodEnd, orgId: ORG, overagePriceId: 'price_demo_overage' }),
    ),
  )
}

let eventSeq = 0
function delivery(type: string, object: Record<string, unknown>, id = `evt_demo_${String(++eventSeq)}`) {
  const rawBody = JSON.stringify({ id, object: 'event', type, livemode: false, created: Math.floor(Date.now() / 1000), data: { object } })
  return { rawBody, signature: Stripe.webhooks.generateTestHeaderString({ payload: rawBody, secret: SECRET }) }
}

const completed = (id?: string) => delivery('checkout.session.completed', { id: 'cs_demo', object: 'checkout.session', client_reference_id: ORG, customer: 'cus_demo', subscription: 'sub_demo' }, id)
const updated = (id?: string) => delivery('customer.subscription.updated', { id: 'sub_demo', object: 'subscription', customer: 'cus_demo' }, id)

async function billingEvents() {
  return (await h.host.store.events.list({ userId: 'user-demo-owner', orgId: ORG, role: 'owner', orgType: 'brokerage' }, ORG)).filter((event) => event.kind.startsWith('billing.'))
}

async function members(): Promise<number> {
  return (await h.host.store.memberships.list(ORG)).length
}

beforeEach(async () => {
  h = await seededHarness()
  periodStart = new Date(Date.UTC(h.now.getUTCFullYear(), h.now.getUTCMonth(), 1))
  periodEnd = new Date(Date.UTC(h.now.getUTCFullYear(), h.now.getUTCMonth() + 1, 1))
  connect()
})

describe('the Stripe webhook', () => {
  it('records the subscription as Stripe holds it, with one event, once per Stripe event', async () => {
    subscriptionIs({ quantity: 7 })
    const first = completed('evt_demo_once')
    expect(await handleStripeWebhook(first, deps())).toEqual({ status: 200, body: { received: true, outcome: 'recorded' } })
    expect(await handleStripeWebhook(first, deps())).toEqual({ status: 200, body: { received: true, outcome: 'duplicate' } })
    const records = await h.gateways.billingRecords.list(ORG)
    expect(records).toEqual([expect.objectContaining({ kind: 'subscription', sourceId: 'evt_demo_once', subscriptionId: 'sub_demo', customerId: 'cus_demo', status: 'active', planId: 'brokerage', quantity: 7, managedService: false })])
    const events = await billingEvents()
    expect(events).toEqual([expect.objectContaining({ kind: 'billing.subscription_recorded', actor: `system:${STRIPE_WEBHOOK_ACTOR}`, summary: 'Subscription active, seats 7', officerOnly: false })])
    expect((await h.host.store.events.verify(ORG)).ok).toBe(true)
  })

  it('records what Stripe holds now, not what the event body says, so late deliveries cannot go back in time', async () => {
    subscriptionIs({ status: 'canceled', quantity: 7 })
    /* An older "updated" event arrives after the cancellation: the snapshot fetched is still the cancellation. */
    await handleStripeWebhook(updated(), deps())
    const records = await h.gateways.billingRecords.list(ORG)
    expect(records.map((record) => (record.kind === 'subscription' ? record.status : null))).toEqual(['canceled'])
  })

  it('keeps the newest state when two deliveries race and the older fetch is written last', async () => {
    subscriptionIs({ status: 'active', quantity: 7 })
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    /* The first delivery fetches "active", then stalls before writing. */
    const slow: StripeWebhookDeps = { ...deps(), contextFor: async (orgId) => (await gate, h.asSystem(orgId, STRIPE_WEBHOOK_ACTOR)) }
    const first = handleStripeWebhook(updated('evt_demo_race_old'), slow)
    await vi.waitFor(() => expect(fake.requests).toHaveLength(1))
    /* Meanwhile the subscription is cancelled and the second delivery fetches and writes that. */
    h.now = new Date(h.now.getTime() + 1000)
    subscriptionIs({ status: 'canceled', quantity: 7 })
    expect((await handleStripeWebhook(updated('evt_demo_race_new'), deps())).body.outcome).toBe('recorded')
    release()
    expect((await first).body.outcome).toBe('recorded')
    expect(await failure(inviteMember(h.as('owner'), { email: 'demo.race@example.com', role: 'agent' }))).toEqual({ code: 'blocked', details: [billingWords.errors.planEnded] })
  })

  it('finds the organisation from a subscription event by the customer on record', async () => {
    fake.on(answer('GET', '/v1/subscriptions/sub_demo', fakeSubscription({ id: 'sub_demo', customer: 'cus_demo', status: 'active', priceId: 'price_demo_base', quantity: 2, periodStart, periodEnd })))
    expect((await handleStripeWebhook(updated(), deps())).body.outcome).toBe('ignored_unknown_organisation')
    await handleStripeWebhook(completed(), deps())
    expect((await handleStripeWebhook(updated(), deps())).body.outcome).toBe('recorded')
    expect(await h.gateways.billingRecords.list(ORG)).toHaveLength(2)
  })

  it('refuses a delivery whose signature does not verify, and records nothing', async () => {
    subscriptionIs()
    const good = completed()
    expect(await handleStripeWebhook({ rawBody: good.rawBody, signature: 't=1,v1=00' }, deps())).toEqual({ status: 400, body: { received: false, outcome: 'rejected' } })
    expect(await handleStripeWebhook({ rawBody: good.rawBody, signature: null }, deps())).toMatchObject({ status: 400 })
    expect(fake.requests).toHaveLength(0)
    expect(await h.gateways.billingRecords.list(ORG)).toEqual([])
  })

  it('refuses a correctly signed delivery replayed after the SDK tolerance, and a body changed after signing', async () => {
    subscriptionIs()
    const rawBody = JSON.parse(completed().rawBody) as Record<string, unknown>
    const body = JSON.stringify(rawBody)
    /* `constructEvent` tolerance defaults to 300 seconds (esm/Webhooks.d.ts, `tolerance?`). */
    const old = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: SECRET, timestamp: Math.floor(Date.now() / 1000) - 600 })
    expect((await handleStripeWebhook({ rawBody: body, signature: old }, deps())).status).toBe(400)
    const signed = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: SECRET })
    const changed = body.replace(ORG, DEMO_ORGS.realty.id.replace(/.$/, 'x'))
    expect((await handleStripeWebhook({ rawBody: changed, signature: signed }, deps())).status).toBe(400)
    const otherSecret = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_demo_other' })
    expect((await handleStripeWebhook({ rawBody: body, signature: otherSecret }, deps())).status).toBe(400)
    expect(fake.requests).toHaveLength(0)
    expect(await h.gateways.billingRecords.list(ORG)).toEqual([])
  })

  it('answers 503 while billing is not connected, so Stripe tries again later', async () => {
    h.gateways.billing = { ...h.gateways.billing, mode: 'not_configured' }
    expect(await handleStripeWebhook(completed(), deps())).toEqual({ status: 503, body: { received: false, outcome: 'not_configured' } })
  })

  it('ignores events that are not about a subscription', async () => {
    expect((await handleStripeWebhook(delivery('invoice.paid', { id: 'in_demo', object: 'invoice', customer: 'cus_demo' }), deps())).body.outcome).toBe('ignored_event_type')
    expect(fake.requests).toHaveLength(0)
  })

  it('ignores an organisation that does not exist', async () => {
    fake.on(answer('GET', '/v1/subscriptions/sub_demo', fakeSubscription({ id: 'sub_demo', customer: 'cus_other', status: 'active', priceId: 'price_demo_base', quantity: 2, periodStart, periodEnd })))
    const body = delivery('checkout.session.completed', { id: 'cs_x', object: 'checkout.session', client_reference_id: 'org-that-does-not-exist', customer: 'cus_other', subscription: 'sub_demo' })
    expect((await handleStripeWebhook(body, deps())).body.outcome).toBe('ignored_unknown_organisation')
    expect(await billingEvents()).toEqual([])
  })

  it('answers 503 and records nothing when Stripe cannot be read, then records on the retry', async () => {
    const event = completed('evt_demo_retry')
    expect(await handleStripeWebhook(event, deps())).toEqual({ status: 503, body: { received: false, outcome: 'failed' } })
    expect(await h.gateways.billingRecords.list(ORG)).toEqual([])
    subscriptionIs()
    expect((await handleStripeWebhook(event, deps())).body.outcome).toBe('recorded')
  })

  it('answers 503 when its event cannot be written (local mode keeps the record; the Postgres test checks both go together)', async () => {
    subscriptionIs()
    const original = h.host.store.events.append.bind(h.host.store.events)
    h.host.store.events.append = async () => {
      throw new Error('event write failed')
    }
    try {
      expect((await handleStripeWebhook(completed('evt_demo_atomic'), deps())).status).toBe(503)
    } finally {
      h.host.store.events.append = original
    }
    expect(await billingEvents()).toEqual([])
  })
})

describe('the billing page with Stripe connected', () => {
  it('shows the amounts Stripe holds, the plan on record, seats, managed flag and invoices', async () => {
    fake.on(answer('GET', '/v1/prices/price_demo_base', { id: 'price_demo_base', object: 'price', unit_amount: 49_900, currency: 'aed' }))
    fake.on(answer('GET', '/v1/prices/price_demo_overage', { id: 'price_demo_overage', object: 'price', unit_amount: 1_500, currency: 'aed' }))
    fake.on(answer('GET', '/v1/prices/price_demo_managed', { id: 'price_demo_managed', object: 'price', unit_amount: 99_900, currency: 'aed' }))
    fake.on(answer('GET', '/v1/invoices', { object: 'list', data: [{ id: 'in_demo', object: 'invoice', status: 'paid', total: 99_900, currency: 'aed', created: Math.floor(h.now.getTime() / 1000), hosted_invoice_url: 'https://invoice.stripe.test/in_demo' }], has_more: false }))

    const before = await billingOverview(h.as('owner'))
    expect(before).toMatchObject({ gateway: 'stripe', checkoutOpen: true, portalOpen: false, subscription: null, invoices: [] })
    expect(before.plans.map((plan) => [plan.id, plan.monthlyPriceAed, plan.checkoutReady])).toEqual([
      ['brokerage', 499, true],
      ['brokerage_managed', 999, true],
    ])

    subscriptionIs({ priceId: 'price_demo_managed', quantity: 9 })
    await handleStripeWebhook(completed(), deps())
    const after = await billingOverview(h.as('owner'))
    expect(after.currentPlanId).toBe('brokerage_managed')
    expect(after.subscription).toEqual({ status: 'active', live: true, seats: { limit: 9, used: await members(), available: true }, managedService: true, periodEnd: periodEnd.toISOString() })
    expect(after.usage.period).toEqual({ from: periodStart.toISOString(), to: periodEnd.toISOString() })
    expect(after.portalOpen).toBe(true)
    expect(after.invoices).toEqual([{ id: 'in_demo', issuedOn: new Date(Math.floor(h.now.getTime() / 1000) * 1000).toISOString(), amountAed: 999, status: 'paid', url: 'https://invoice.stripe.test/in_demo' }])
  })

  it('opens checkout for as many seats as there are people, and keeps a plan without a price id closed', async () => {
    fake.on(answer('POST', '/v1/checkout/sessions', { id: 'cs_demo', object: 'checkout.session', url: 'https://checkout.stripe.test/c/cs_demo' }))
    expect(await startCheckout(h.as('owner'), { planId: 'brokerage' })).toEqual({ url: 'https://checkout.stripe.test/c/cs_demo' })
    expect(fake.requests[0]?.form.get('line_items[0][quantity]')).toBe(String(await members()))
    expect(fake.requests[0]?.form.get('client_reference_id')).toBe(ORG)
    expect((await billingEvents()).map((event) => event.kind)).toEqual(['billing.checkout_started'])

    h.gateways.billing = createStripeBillingGateway({ ...CONFIG, prices: { ...CONFIG.prices, brokerage: { base: null, overage: null } } }, fake.client)
    expect((await failure(startCheckout(h.as('owner'), { planId: 'brokerage' }))).code).toBe('not_configured')
    expect(await failure(startCheckout(h.as('agent'), { planId: 'brokerage' }))).toMatchObject({ code: 'not_permitted' })
  })

  it('sends a live subscription to the portal instead of a second checkout, with its customer', async () => {
    subscriptionIs()
    await handleStripeWebhook(completed(), deps())
    expect(await failure(startCheckout(h.as('owner'), { planId: 'brokerage' }))).toEqual({ code: 'blocked', details: [billingWords.errors.alreadySubscribed] })
    fake.on(answer('POST', '/v1/billing_portal/sessions', { id: 'bps_demo', object: 'billing_portal.session', url: 'https://billing.stripe.test/p/bps_demo' }))
    expect(await openBillingPortal(h.as('owner'))).toEqual({ url: 'https://billing.stripe.test/p/bps_demo' })
    expect(fake.requests.at(-1)?.form.get('customer')).toBe('cus_demo')
  })

  it('reuses the customer of an ended subscription at checkout', async () => {
    subscriptionIs({ status: 'canceled' })
    await handleStripeWebhook(completed(), deps())
    fake.on(answer('POST', '/v1/checkout/sessions', { id: 'cs_demo', object: 'checkout.session', url: 'https://checkout.stripe.test/c/cs_demo' }))
    await startCheckout(h.as('owner'), { planId: 'brokerage' })
    expect(fake.requests.at(-1)?.form.get('customer')).toBe('cus_demo')
  })

  it('keeps the portal closed until a customer is on record', async () => {
    expect(await failure(openBillingPortal(h.as('owner')))).toEqual({ code: 'blocked', details: [billingWords.errors.noCustomer] })
  })
})

describe('seats', () => {
  const invite = () => inviteMember(h.as('owner'), { email: 'new.agent@demo.identlayer.test', role: 'agent' })

  it('invites while a seat is free, and refuses once every seat is taken', async () => {
    subscriptionIs({ quantity: (await members()) + 1 })
    await handleStripeWebhook(completed(), deps())
    expect(await failure(invite())).toEqual({ code: 'ok', details: [] })

    subscriptionIs({ quantity: await members() })
    await handleStripeWebhook(updated(), deps())
    expect(await failure(invite())).toEqual({ code: 'blocked', details: [billingWords.errors.seatsFull] })
  })

  it('refuses every invitation once the plan has ended', async () => {
    subscriptionIs({ status: 'canceled', quantity: 50 })
    await handleStripeWebhook(completed(), deps())
    expect(await failure(invite())).toEqual({ code: 'blocked', details: [billingWords.errors.planEnded] })
  })

  it('enforces nothing with no subscription on record or while one is starting', async () => {
    expect((await failure(invite())).code).toBe('ok')
    subscriptionIs({ status: 'incomplete', quantity: 1 })
    await handleStripeWebhook(completed(), deps())
    expect((await failure(invite())).code).toBe('ok')
  })
})

describe('overage', () => {
  const meterEvents = () => fake.requests.filter((request) => request.path === '/v1/billing/meter_events')

  async function ownerWithPrices() {
    for (const price of ['price_demo_base', 'price_demo_overage', 'price_demo_managed']) fake.on(answer('GET', `/v1/prices/${price}`, { id: price, object: 'price', unit_amount: 100, currency: 'aed' }))
    fake.on(answer('GET', '/v1/invoices', { object: 'list', data: [], has_more: false }))
    return h.as('owner')
  }

  async function verifications(): Promise<number> {
    return (await h.host.store.verifications.list(ORG)).filter((row) => row.createdAt >= periodStart.toISOString() && row.createdAt < periodEnd.toISOString()).length
  }

  it('reports nothing while the plan has no included number set', async () => {
    subscriptionIs()
    await handleStripeWebhook(completed(), deps())
    expect(await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))).toEqual({ outcome: 'included_not_set' })
    expect(meterEvents()).toHaveLength(0)
  })

  it('reports the verifications over the included number once, then only new ones', async () => {
    const count = await verifications()
    expect(count).toBeGreaterThan(1)
    connect(1)
    subscriptionIs()
    await handleStripeWebhook(completed(), deps())
    fake.on(answer('POST', '/v1/billing/meter_events', { object: 'billing.meter_event', event_name: 'demo_verifications', identifier: 'x', payload: {}, created: 0, timestamp: 0, livemode: false }))

    expect(await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))).toEqual({ outcome: 'reported', value: count - 1 })
    expect(meterEvents()).toHaveLength(1)
    expect(meterEvents()[0]?.form.get('payload[value]')).toBe(String(count - 1))
    expect(meterEvents()[0]?.form.get('payload[stripe_customer_id]')).toBe('cus_demo')
    expect((await billingEvents()).map((event) => event.kind)).toEqual(['billing.subscription_recorded', 'billing.usage_reported'])

    expect(await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))).toEqual({ outcome: 'nothing_to_report' })
    /* The last report is sent again inside Stripe's dedupe window, with the same identifier: Stripe counts it once. */
    expect(new Set(meterEvents().map((request) => request.form.get('identifier'))).size).toBe(1)
    for (const price of ['price_demo_base', 'price_demo_overage', 'price_demo_managed']) fake.on(answer('GET', `/v1/prices/${price}`, { id: price, object: 'price', unit_amount: 100, currency: 'aed' }))
    fake.on(answer('GET', '/v1/invoices', { object: 'list', data: [], has_more: false }))
    expect((await billingOverview(h.as('owner'))).usage.overageReported).toBe(count - 1)
  })

  it('sends the same identifier again after a failed report, so Stripe does not count it twice', async () => {
    connect(0)
    subscriptionIs()
    await handleStripeWebhook(completed(), deps())
    fake.on(answer('POST', '/v1/billing/meter_events', { error: { type: 'api_error', message: 'Demo outage' } }, 400))
    await expect(reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))).rejects.toThrow()
    fake.on(answer('POST', '/v1/billing/meter_events', { object: 'billing.meter_event', event_name: 'demo_verifications', identifier: 'x', payload: {}, created: 0, timestamp: 0, livemode: false }))
    /* The report was written before it was sent; the next run sends it again and finds nothing new. */
    expect((await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))).outcome).toBe('nothing_to_report')
    const [failed, sent] = meterEvents()
    expect(failed?.form.get('identifier')).toBe(sent?.form.get('identifier'))
    expect(failed?.form.get('payload[value]')).toBe(sent?.form.get('payload[value]'))
    expect(meterEvents()).toHaveLength(2)
    /* A day later the report is not sent again: Stripe may no longer drop the repeat. */
    h.now = new Date(h.now.getTime() + 24 * 60 * 60 * 1000)
    if (h.now.toISOString() < periodEnd.toISOString()) {
      await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))
      expect(meterEvents()).toHaveLength(2)
    }
  })

  it('never has Stripe count more than the verifications over the included number, when a report reached Stripe but was not written down', async () => {
    const count = await verifications()
    connect(1)
    subscriptionIs()
    await handleStripeWebhook(completed(), deps())
    fake.on(answer('POST', '/v1/billing/meter_events', { object: 'billing.meter_event', event_name: 'demo_verifications', identifier: 'x', payload: {}, created: 0, timestamp: 0, livemode: false }))
    const records = h.gateways.billingRecords
    const original = records.append.bind(records)
    /* The first run's own write of its report fails once. */
    let failOnce = true
    records.append = async (row) => {
      if (row.kind === 'usage_reported' && failOnce) {
        failOnce = false
        throw new Error('demo write failure')
      }
      return original(row)
    }
    await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage')).catch(() => undefined)
    /* By the next run the included number is lower (more overage), as if more verifications had come in. */
    h.gateways.billing = { ...h.gateways.billing, plans: () => PLANS.map((plan) => ({ ...plan, verificationsIncluded: 0 })) }
    await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))
    /* Stripe keeps the first event for each identifier (MeterEventCreateParams.identifier). */
    const counted = new Map<string, number>()
    for (const request of meterEvents()) {
      const identifier = request.form.get('identifier') ?? ''
      if (!counted.has(identifier)) counted.set(identifier, Number(request.form.get('payload[value]')))
    }
    expect([...counted.values()].reduce((sum, value) => sum + value, 0)).toBe(count)
    expect((await billingOverview(await ownerWithPrices())).usage.overageReported).toBe(count)
  })

  it('has two runs at once report the overage once', async () => {
    const count = await verifications()
    connect(0)
    subscriptionIs()
    await handleStripeWebhook(completed(), deps())
    fake.on(answer('POST', '/v1/billing/meter_events', { object: 'billing.meter_event', event_name: 'demo_verifications', identifier: 'x', payload: {}, created: 0, timestamp: 0, livemode: false }))
    const outcomes = await Promise.all([reportBillingUsage(h.asSystem(ORG, 'job:billing_usage')), reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))])
    expect(outcomes.filter((item) => item.outcome === 'reported')).toEqual([{ outcome: 'reported', value: count }])
    expect((await billingOverview(await ownerWithPrices())).usage.overageReported).toBe(count)
  })

  it('reports nothing without a live subscription, after its period, or without a meter', async () => {
    connect(0)
    expect((await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))).outcome).toBe('no_live_subscription')
    subscriptionIs()
    await handleStripeWebhook(completed(), deps())
    h.now = periodEnd
    expect((await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))).outcome).toBe('period_closed')
    h.now = periodStart
    h.gateways.billing = { ...h.gateways.billing, usageReporting: () => false }
    expect((await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))).outcome).toBe('not_configured')
    expect(meterEvents()).toHaveLength(0)
  })

  it('is for the system only', async () => {
    expect((await failure(reportBillingUsage(h.as('owner')))).code).toBe('not_permitted')
  })
})
