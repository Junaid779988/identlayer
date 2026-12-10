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
import { billingOverview, cachedPlanAmounts, cancelCheckout, inviteMember, unmatchedBillingEventsForPlatform, openBillingPortal, planChoices, plansWithAmounts, reportBillingUsage, startCheckout, teamForOrg, UseCaseError } from '.'
import { createBillingGateway } from '../gateways/billing'

const SECRET = 'whsec_demo_usecase_secret'
const ORG = DEMO_ORGS.realty.id

const CONFIG: StripeBillingConfig = {
  secretKey: 'sk_test_demo',
  webhookSecret: SECRET,
  meterEventName: 'demo_verifications',
  livemode: false,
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
    platformContext: async () => h.asSystem(DEMO_ORGS.platform.id, STRIPE_WEBHOOK_ACTOR),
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
  let sent = 0
  const invite = () => inviteMember(h.as('owner'), { email: `new.agent.${String((sent += 1))}@demo.identlayer.test`, role: 'agent' })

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

  it('reports nothing without a live subscription or without a meter', async () => {
    connect(0)
    expect((await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))).outcome).toBe('no_live_subscription')
    subscriptionIs()
    await handleStripeWebhook(completed(), deps())
    h.gateways.billing = { ...h.gateways.billing, usageReporting: () => false }
    expect((await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))).outcome).toBe('not_configured')
    h.now = periodEnd
    expect(await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))).toEqual({ outcome: 'period_closed' })
    expect(meterEvents()).toHaveLength(0)
  })

  it('reports the tail of a period after it ends, dated inside it, once, and not into the next period', async () => {
    connect(0)
    subscriptionIs()
    await handleStripeWebhook(completed(), deps())
    fake.on(answer('POST', '/v1/billing/meter_events', { object: 'billing.meter_event', event_name: 'demo_verifications', identifier: 'x', payload: {}, created: 0, timestamp: 0, livemode: false }))
    /* The daily run during the period reports what there is so far. */
    const before = await verifications()
    expect(await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))).toEqual({ outcome: 'reported', value: before })
    /* Two more checks come in before the period ends, after the last daily run. */
    const parties = (await h.host.store.parties.list(ORG)).slice(0, 2)
    expect(parties).toHaveLength(2)
    for (const [index, party] of parties.entries()) {
      const row = await h.host.store.verifications.insert(ORG, { partyId: party.id, provider: 'simulator', providerReference: `DEMO-TAIL-${String(index)}`, level: null, status: 'pending', reviewAnswer: null, resultHash: null })
      expect(row.createdAt < periodEnd.toISOString()).toBe(true)
    }
    /* The first run after the period ends: Stripe has not yet told us of the next period. */
    h.now = new Date(periodEnd.getTime() + 3 * 3_600_000)
    expect(await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))).toEqual({ outcome: 'period_closed', late: 2 })
    const tail = meterEvents().at(-1)
    expect(tail?.form.get('payload[value]')).toBe('2')
    expect(tail?.form.get('timestamp')).toBe(String(periodEnd.getTime() / 1000 - 1))
    const lateEvent = (await billingEvents()).at(-1)
    expect(lateEvent).toMatchObject({ kind: 'billing.usage_reported', summary: 'Extra verifications reported after the period ended: 2' })
    /* The renewal arrives; the next run reports nothing more for the old period. */
    const nextStart = periodEnd
    const nextEnd = new Date(Date.UTC(periodEnd.getUTCFullYear(), periodEnd.getUTCMonth() + 1, 1))
    fake.on(answer('GET', '/v1/subscriptions/sub_demo', fakeSubscription({ id: 'sub_demo', customer: 'cus_demo', status: 'active', priceId: 'price_demo_base', quantity: 10, periodStart: nextStart, periodEnd: nextEnd, orgId: ORG })))
    await handleStripeWebhook(updated(), deps())
    h.now = new Date(periodEnd.getTime() + 27 * 3_600_000)
    const sentBefore = meterEvents().length
    const next = await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))
    expect(next.late).toBeUndefined()
    /* Only the resend of the last report (same identifier) and nothing for the old period's checks in the new one. */
    const fresh = meterEvents().slice(sentBefore)
    expect(fresh.every((request) => request.form.get('identifier') === tail?.form.get('identifier') || Number(request.form.get('timestamp')) >= nextStart.getTime() / 1000)).toBe(true)
  })

  it('does not report a tail once Stripe would no longer take an event dated inside the period', async () => {
    connect(0)
    subscriptionIs()
    await handleStripeWebhook(completed(), deps())
    fake.on(answer('POST', '/v1/billing/meter_events', { object: 'billing.meter_event', event_name: 'demo_verifications', identifier: 'x', payload: {}, created: 0, timestamp: 0, livemode: false }))
    h.now = new Date(periodEnd.getTime() + 35 * 86_400_000)
    expect(await reportBillingUsage(h.asSystem(ORG, 'job:billing_usage'))).toEqual({ outcome: 'period_closed' })
    expect(meterEvents()).toHaveLength(0)
  })

  it('is for the system only', async () => {
    expect((await failure(reportBillingUsage(h.as('owner')))).code).toBe('not_permitted')
  })
})

describe('billing hardening', () => {
  const session = (id: string) => answer('POST', '/v1/checkout/sessions', { id, object: 'checkout.session', url: `https://checkout.stripe.test/c/${id}` })
  const checkoutRequests = () => fake.requests.filter((request) => request.path === '/v1/checkout/sessions')

  it('two clicks at once write one checkout, send one idempotency key and the same request', async () => {
    fake.on(session('cs_demo_once'))
    const [first, second] = await Promise.all([startCheckout(h.as('owner'), { planId: 'brokerage' }), startCheckout(h.as('owner'), { planId: 'brokerage' })])
    expect(first).toEqual(second)
    const records = (await h.gateways.billingRecords.list(ORG)).filter((record) => record.kind === 'checkout_started')
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ sourceId: `il-checkout-${ORG}-0`, planId: 'brokerage', customerId: null, expiresAt: new Date(h.now.getTime() + 40 * 60_000).toISOString() })
    const sent = checkoutRequests()
    expect(sent).toHaveLength(2)
    expect(new Set(sent.map((request) => request.headers['idempotency-key']))).toEqual(new Set([`il-checkout-${ORG}-0`]))
    /* Stripe replays a request only when it is the same: every field matches. */
    expect(sent[0]?.form.toString()).toBe(sent[1]?.form.toString())
    expect((await billingEvents()).map((event) => event.kind)).toEqual(['billing.checkout_started'])
  })

  it('refuses a checkout for another plan while one is open, and opens a new one once it has closed', async () => {
    fake.on(session('cs_demo_lock'))
    await startCheckout(h.as('owner'), { planId: 'brokerage' })
    expect(await failure(startCheckout(h.as('owner'), { planId: 'brokerage_managed' }))).toEqual({ code: 'blocked', details: [billingWords.errors.checkoutOpen] })
    expect(checkoutRequests()).toHaveLength(1)
    h.now = new Date(h.now.getTime() + 40 * 60_000)
    await startCheckout(h.as('owner'), { planId: 'brokerage_managed' })
    expect(checkoutRequests().map((request) => request.headers['idempotency-key'])).toEqual([`il-checkout-${ORG}-0`, `il-checkout-${ORG}-1`])
  })

  it('asks for a session that closes more than 30 minutes after Stripe gets the request, a resend a few minutes later included', async () => {
    /* Stripe refuses an expires_at under 30 minutes after creation (Checkout.SessionCreateParams.expires_at); the request reaches it after we read the clock. */
    fake.on(session('cs_demo_margin'))
    const minimum = (at: Date) => Math.floor(at.getTime() / 1000) + 30 * 60
    await startCheckout(h.as('owner'), { planId: 'brokerage' })
    expect(Number(checkoutRequests()[0]?.form.get('expires_at'))).toBeGreaterThan(minimum(h.now) + 60)
    /* The first request may never have reached Stripe: the resend, with the same key and parameters, must still clear the minimum. */
    h.now = new Date(h.now.getTime() + 3 * 60_000)
    await startCheckout(h.as('owner'), { planId: 'brokerage' })
    expect(Number(checkoutRequests()[1]?.form.get('expires_at'))).toBeGreaterThan(minimum(h.now))
    expect(checkoutRequests()[1]?.form.toString()).toBe(checkoutRequests()[0]?.form.toString())
  })

  it('writes no lock and calls nothing while the plan has no price id', async () => {
    h.gateways.billing = createStripeBillingGateway({ ...CONFIG, prices: { ...CONFIG.prices, brokerage: { base: null, overage: null } } }, fake.client)
    expect((await failure(startCheckout(h.as('owner'), { planId: 'brokerage' }))).code).toBe('not_configured')
    expect(await h.gateways.billingRecords.list(ORG)).toEqual([])
    expect(fake.requests).toHaveLength(0)
  })

  it('refuses an event of the other mode, and every event while the mode is not stated', async () => {
    subscriptionIs()
    const live = (() => {
      const rawBody = JSON.stringify({ id: 'evt_demo_live', object: 'event', type: 'customer.subscription.updated', livemode: true, created: Math.floor(Date.now() / 1000), data: { object: { id: 'sub_demo', object: 'subscription', customer: 'cus_demo' } } })
      return { rawBody, signature: Stripe.webhooks.generateTestHeaderString({ payload: rawBody, secret: SECRET }) }
    })()
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(await handleStripeWebhook(live, deps())).toEqual({ status: 400, body: { received: false, outcome: 'wrong_mode' } })
    expect(await h.gateways.billingRecords.list(ORG)).toEqual([])
    h.gateways.billing = createStripeBillingGateway({ ...CONFIG, livemode: null }, fake.client)
    expect(await handleStripeWebhook(updated(), deps())).toEqual({ status: 503, body: { received: false, outcome: 'not_configured' } })
    h.gateways.billing = createStripeBillingGateway({ ...CONFIG, livemode: true }, fake.client)
    expect((await handleStripeWebhook(live, deps())).body.outcome).toBe('recorded')
    expect((await handleStripeWebhook(updated(), deps())).body.outcome).toBe('wrong_mode')
  })

  it('records an organisation id that is not ours on the platform chain and acknowledges it, instead of failing for ever', async () => {
    fake.on(answer('GET', '/v1/subscriptions/sub_stray', fakeSubscription({ id: 'sub_stray', customer: 'cus_stray', status: 'active', priceId: 'price_demo_base', quantity: 1, periodStart, periodEnd, orgId: 'not-a-uuid; drop table' })))
    const stray = delivery('customer.subscription.updated', { id: 'sub_stray', object: 'subscription', customer: 'cus_stray' }, 'evt_demo_stray')
    expect(await handleStripeWebhook(stray, deps())).toEqual({ status: 200, body: { received: true, outcome: 'ignored_unknown_organisation' } })
    const platform = DEMO_ORGS.platform.id
    const events = (await h.host.store.events.list({ userId: 'user-demo-platform-admin', orgId: platform, role: 'admin', orgType: 'platform' }, platform)).filter((event) => event.kind === 'billing.webhook_unmatched')
    expect(events).toEqual([expect.objectContaining({ actor: `system:${STRIPE_WEBHOOK_ACTOR}`, summary: 'Payment event with no organisation of ours (malformed organisation id)' })])
    /* A well-formed id of no organisation is recorded too, with its own reason. */
    fake.on(answer('GET', '/v1/subscriptions/sub_gone', fakeSubscription({ id: 'sub_gone', customer: 'cus_gone', status: 'active', priceId: 'price_demo_base', quantity: 1, periodStart, periodEnd, orgId: '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f' })))
    await handleStripeWebhook(delivery('customer.subscription.updated', { id: 'sub_gone', object: 'subscription', customer: 'cus_gone' }, 'evt_demo_gone'), deps())
    const after = (await h.host.store.events.list({ userId: 'user-demo-platform-admin', orgId: platform, role: 'admin', orgType: 'platform' }, platform)).filter((event) => event.kind === 'billing.webhook_unmatched')
    expect(after.map((event) => event.summary)).toEqual(['Payment event with no organisation of ours (malformed organisation id)', 'Payment event with no organisation of ours (unknown organisation)'])
    expect(await h.gateways.billingRecords.list(ORG)).toEqual([])
  })

  it('records an unmatched event delivered twice once, and lists it for the platform team only', async () => {
    fake.on(answer('GET', '/v1/subscriptions/sub_twice', fakeSubscription({ id: 'sub_twice', customer: 'cus_twice', status: 'active', priceId: 'price_demo_base', quantity: 1, periodStart, periodEnd, orgId: '' })))
    const twice = delivery('customer.subscription.updated', { id: 'sub_twice', object: 'subscription', customer: 'cus_twice' }, 'evt_demo_twice')
    const answers = await Promise.all([handleStripeWebhook(twice, deps()), handleStripeWebhook(twice, deps())])
    expect(answers.map((item) => item.status)).toEqual([200, 200])
    await handleStripeWebhook(twice, deps())
    const platform = DEMO_ORGS.platform.id
    const events = (await h.host.store.events.list({ userId: 'user-demo-platform-admin', orgId: platform, role: 'admin', orgType: 'platform' }, platform)).filter((event) => event.kind === 'billing.webhook_unmatched')
    expect(events).toHaveLength(1)
    expect(await unmatchedBillingEventsForPlatform(h.as('platform-admin'))).toEqual([
      { eventId: 'evt_demo_twice', eventType: 'customer.subscription.updated', livemode: false, reason: 'no_organisation', recordedAt: expect.any(String) as string },
    ])
    expect((await failure(unmatchedBillingEventsForPlatform(h.as('owner')))).code).toBe('not_permitted')
  })

  it('keeps the checkout lock while the subscription is incomplete, after the session has closed, until Stripe ends it', async () => {
    fake.on(session('cs_demo_incomplete'))
    await startCheckout(h.as('owner'), { planId: 'brokerage' })
    subscriptionIs({ status: 'incomplete', quantity: 3 })
    await handleStripeWebhook(completed(), deps())
    h.now = new Date(h.now.getTime() + 2 * 60 * 60_000)
    expect(await failure(startCheckout(h.as('owner'), { planId: 'brokerage_managed' }))).toEqual({ code: 'blocked', details: [billingWords.errors.paymentPending] })
    expect(await failure(startCheckout(h.as('owner'), { planId: 'brokerage' }))).toEqual({ code: 'blocked', details: [billingWords.errors.paymentPending] })
    subscriptionIs({ status: 'incomplete_expired', quantity: 3 })
    await handleStripeWebhook(updated(), deps())
    expect((await failure(startCheckout(h.as('owner'), { planId: 'brokerage_managed' }))).code).toBe('ok')
  })

  it('lets the owner cancel an open checkout: the session is expired at Stripe and another plan can start at once', async () => {
    fake.on(session('cs_demo_cancel'))
    await startCheckout(h.as('owner'), { planId: 'brokerage' })
    const key = `il-checkout-${ORG}-0`
    fake.on(answer('GET', '/v1/checkout/sessions', { object: 'list', has_more: false, data: [
      { id: 'cs_other_org', object: 'checkout.session', client_reference_id: 'org-demo-estates', metadata: { checkoutKey: key } },
      { id: 'cs_demo_cancel', object: 'checkout.session', client_reference_id: ORG, metadata: { orgId: ORG, planId: 'brokerage', checkoutKey: key } },
    ] }))
    fake.on(answer('POST', '/v1/checkout/sessions/cs_demo_cancel/expire', { id: 'cs_demo_cancel', object: 'checkout.session', status: 'expired' }))
    expect(checkoutRequests()[0]?.form.get('metadata[checkoutKey]')).toBe(key)
    expect((await failure(cancelCheckout(h.as('agent')))).code).toBe('not_permitted')
    expect(await cancelCheckout(h.as('owner'))).toEqual({ cancelled: true })
    const list = fake.requests.find((request) => request.method === 'GET' && request.path === '/v1/checkout/sessions')
    expect(list?.query.get('status')).toBe('open')
    expect(fake.requests.filter((request) => request.path.endsWith('/expire')).map((request) => request.path)).toEqual(['/v1/checkout/sessions/cs_demo_cancel/expire'])
    expect((await failure(cancelCheckout(h.as('owner')))).code).toBe('not_found')
    await startCheckout(h.as('owner'), { planId: 'brokerage_managed' })
    expect((await billingEvents()).map((event) => event.kind)).toEqual(['billing.checkout_started', 'billing.checkout_closed', 'billing.checkout_started'])
    /* Stripe's own expiry of the same session afterwards writes nothing more. */
    const expired = delivery('checkout.session.expired', { id: 'cs_demo_cancel', object: 'checkout.session', client_reference_id: ORG, metadata: { checkoutKey: key } })
    expect((await handleStripeWebhook(expired, deps())).body.outcome).toBe('duplicate')
  })

  it('keeps the lock when the owner cancels a checkout that was already paid (review)', async () => {
    fake.on(session('cs_demo_paid'))
    await startCheckout(h.as('owner'), { planId: 'brokerage' })
    const key = `il-checkout-${ORG}-0`
    /* Paid at Stripe a moment ago; the subscription's webhook has not arrived yet. No open session, one complete one. */
    fake.on((request) => {
      if (request.method !== 'GET' || request.path !== '/v1/checkout/sessions') return null
      const data = request.query.get('status') === 'complete' ? [{ id: 'cs_demo_paid', object: 'checkout.session', status: 'complete', client_reference_id: ORG, metadata: { orgId: ORG, planId: 'brokerage', checkoutKey: key } }] : []
      return { body: { object: 'list', has_more: false, data } }
    })
    expect(await failure(cancelCheckout(h.as('owner')))).toEqual({ code: 'blocked', details: [billingWords.errors.paymentPending] })
    expect(fake.requests.filter((request) => request.path.endsWith('/expire'))).toEqual([])
    expect((await h.gateways.billingRecords.list(ORG)).filter((record) => record.kind === 'checkout_closed')).toEqual([])
    /* A second plan cannot start a second subscription. */
    expect(await failure(startCheckout(h.as('owner'), { planId: 'brokerage_managed' }))).toEqual({ code: 'blocked', details: [billingWords.errors.checkoutOpen] })
  })

  it('ends the lock when Stripe expires the session, once per checkout', async () => {
    fake.on(session('cs_demo_expired'))
    await startCheckout(h.as('owner'), { planId: 'brokerage' })
    const key = `il-checkout-${ORG}-0`
    const expired = delivery('checkout.session.expired', { id: 'cs_demo_expired', object: 'checkout.session', client_reference_id: ORG, metadata: { orgId: ORG, checkoutKey: key } })
    expect(await handleStripeWebhook(expired, deps())).toEqual({ status: 200, body: { received: true, outcome: 'recorded' } })
    expect((await handleStripeWebhook(expired, deps())).body.outcome).toBe('duplicate')
    expect((await h.gateways.billingRecords.list(ORG)).filter((record) => record.kind === 'checkout_closed')).toEqual([expect.objectContaining({ checkoutKey: key, reason: 'expired' })])
    expect((await failure(startCheckout(h.as('owner'), { planId: 'brokerage_managed' }))).code).toBe('ok')
    /* A session of no checkout of ours ends nothing. */
    const stray = delivery('checkout.session.expired', { id: 'cs_stray', object: 'checkout.session', client_reference_id: ORG, metadata: null })
    expect((await handleStripeWebhook(stray, deps())).body.outcome).toBe('ignored_unknown_checkout')
  })

  it('counts waiting invitations as seats, and refuses a second invitation to the same address', async () => {
    const used = await members()
    subscriptionIs({ quantity: used + 2 })
    await handleStripeWebhook(completed(), deps())
    expect(await failure(inviteMember(h.as('owner'), { email: 'demo.one@demo.identlayer.test', role: 'agent' }))).toEqual({ code: 'ok', details: [] })
    /* The same address again while the first waits: refused, one email, one seat. */
    expect(await failure(inviteMember(h.as('owner'), { email: 'Demo.One@demo.identlayer.test', role: 'agent' }))).toEqual({ code: 'conflict', details: ['email'] })
    const sent = (await h.gateways.email.list()).filter((email) => email.tag === 'member_invite')
    expect(sent).toHaveLength(1)
    expect((await billingOverview(await ownerPriced())).subscription?.seats).toEqual({ limit: used + 2, used: used + 1, available: true })
    expect((await teamForOrg(h.as('owner'))).invitations).toHaveLength(1)
    expect(await failure(inviteMember(h.as('owner'), { email: 'demo.two@demo.identlayer.test', role: 'viewer' }))).toEqual({ code: 'ok', details: [] })
    /* Every seat is now taken by members and waiting invitations. */
    expect(await failure(inviteMember(h.as('owner'), { email: 'demo.three@demo.identlayer.test', role: 'viewer' }))).toEqual({ code: 'blocked', details: [billingWords.errors.seatsFull] })
    /* Once it runs out an unanswered invitation frees its seat. */
    h.now = new Date(h.now.getTime() + 15 * 86_400_000)
    expect((await failure(inviteMember(h.as('owner'), { email: 'demo.three@demo.identlayer.test', role: 'viewer' }))).code).toBe('ok')
  })

  it('buys a seat at checkout for each waiting invitation', async () => {
    await inviteMember(h.as('owner'), { email: 'demo.waiting@demo.identlayer.test', role: 'agent' })
    fake.on(session('cs_demo_seats'))
    await startCheckout(h.as('owner'), { planId: 'brokerage' })
    expect(checkoutRequests()[0]?.form.get('line_items[0][quantity]')).toBe(String((await members()) + 1))
  })

  it('sends the team invitation with an idempotency key that names no address, a single-use link and an HTML part on the brand template', async () => {
    const { invitationId } = await inviteMember(h.as('owner'), { email: 'demo.html@demo.identlayer.test', role: 'agent' })
    const email = (await h.gateways.email.list()).find((item) => item.tag === 'member_invite')
    expect(email?.idempotencyKey).toBe(`member-invite:${invitationId}`)
    expect(email?.idempotencyKey).not.toContain('demo.html')
    expect(email?.html).toMatch(/^<!DOCTYPE html>/)
    expect(email?.html).toContain('#15203a')
    expect(email?.html).toContain('Accept invitation')
    expect(email?.text).toContain('with the role')
    expect(email?.text).toMatch(/\/invite\/[A-Za-z0-9_-]{43}/)
  })

  it('shows plan amounts from Stripe, the config only where Stripe has none or cannot be read', async () => {
    fake.on(answer('GET', '/v1/prices/price_demo_base', { id: 'price_demo_base', object: 'price', unit_amount: 49_900, currency: 'aed' }))
    fake.on(answer('GET', '/v1/prices/price_demo_overage', { id: 'price_demo_overage', object: 'price', unit_amount: 1_500, currency: 'aed' }))
    fake.on(answer('GET', '/v1/prices/price_demo_managed', { id: 'price_demo_managed', object: 'price', unit_amount: 99_900, currency: 'aed' }))
    const configured = { ...h.gateways.billing, plans: () => PLANS.map((plan) => ({ ...plan, monthlyPriceAed: plan.id === 'developer' ? 123 : 1 })) }
    expect((await plansWithAmounts(configured)).map((plan) => [plan.id, plan.monthlyPriceAed])).toEqual([
      ['brokerage', 499],
      ['brokerage_managed', 999],
      ['developer', 123],
    ])
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const broken = { ...configured, offers: async () => Promise.reject(new Error('demo outage')) }
    expect((await plansWithAmounts(broken)).map((plan) => [plan.id, plan.monthlyPriceAed, plan.checkoutReady])).toEqual([
      ['brokerage', 1, false],
      ['brokerage_managed', 1, false],
      ['developer', 123, false],
    ])
    /* Not connected: the config, which sets no price today. */
    expect((await plansWithAmounts(createBillingGateway())).every((plan) => plan.monthlyPriceAed === null)).toBe(true)
    expect((await planChoices(h.as('owner'))).map((plan) => [plan.id, plan.monthlyPriceAed])).toEqual([
      ['brokerage', 499],
      ['brokerage_managed', 999],
    ])
  })

  it('never shows the config amount for a plan whose Stripe price it cannot show in AED', async () => {
    /* Stripe holds a price, but in another currency: showing the config's AED amount would state a price Stripe does not charge. */
    fake.on(answer('GET', '/v1/prices/price_demo_base', { id: 'price_demo_base', object: 'price', unit_amount: 9_900, currency: 'usd' }))
    fake.on(answer('GET', '/v1/prices/price_demo_overage', { id: 'price_demo_overage', object: 'price', unit_amount: null, currency: 'aed' }))
    fake.on(answer('GET', '/v1/prices/price_demo_managed', { id: 'price_demo_managed', object: 'price', unit_amount: 99_900, currency: 'aed' }))
    const configured = { ...h.gateways.billing, plans: () => PLANS.map((plan) => ({ ...plan, monthlyPriceAed: 7, overagePerVerificationAed: 3 })) }
    expect((await plansWithAmounts(configured)).map((plan) => [plan.id, plan.monthlyPriceAed, plan.overagePerVerificationAed])).toEqual([
      ['brokerage', null, null],
      ['brokerage_managed', 999, 3],
      ['developer', 7, 3],
    ])
  })

  it('reads Stripe at most once per few minutes for the public pricing page, however many visits', async () => {
    /* /pricing is open to anyone: a visit must not be a Stripe call, or visitors could use up the account's request limit. */
    let calls = 0
    const counted = { ...h.gateways.billing, offers: async () => { calls += 1; return [{ planId: 'brokerage', monthlyPriceAed: 499, overagePerVerificationAed: null, checkoutReady: true }] } }
    let clock = h.now.getTime()
    const cached = cachedPlanAmounts({ ttlMs: 5 * 60_000, now: () => clock })
    const visits = await Promise.all([cached(counted), cached(counted), cached(counted)])
    await cached(counted)
    expect(calls).toBe(1)
    expect(visits.every((plans) => plans.find((plan) => plan.id === 'brokerage')?.monthlyPriceAed === 499)).toBe(true)
    clock += 5 * 60_000
    await cached(counted)
    expect(calls).toBe(2)
  })

  it('keeps the portal button for a connected account with a customer only', async () => {
    h.gateways.billing = createBillingGateway()
    expect((await billingOverview(h.as('owner'))).portalOpen).toBe(false)
  })

  async function ownerPriced() {
    for (const price of ['price_demo_base', 'price_demo_overage', 'price_demo_managed']) fake.on(answer('GET', `/v1/prices/${price}`, { id: price, object: 'price', unit_amount: 100, currency: 'aed' }))
    fake.on(answer('GET', '/v1/invoices', { object: 'list', data: [], has_more: false }))
    return h.as('owner')
  }
})
