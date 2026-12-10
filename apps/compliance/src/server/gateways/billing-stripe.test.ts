/**
 * The Stripe billing gateway through the real SDK, with a fake at the HTTP
 * boundary (./testing/stripe-fake.ts). Each test checks what the SDK sent
 * (method, path, form fields) and how the answer is read.
 */
import Stripe from 'stripe'
import { describe, expect, it } from 'vitest'
import { PLANS } from '../../config/plans'
import { createProductionBillingGateway } from './billing'
import { createStripeBillingGateway, STRIPE_API_VERSION, stripeBillingConfig, type StripeBillingConfig } from './billing-stripe'
import { answer, createFakeStripe, fakeSubscription } from './testing/stripe-fake'
import { BillingSignatureError, NotConfiguredError } from './types'

const SECRET = 'whsec_demo_test_secret'

function config(over: Partial<StripeBillingConfig> = {}): StripeBillingConfig {
  return {
    secretKey: 'sk_test_demo',
    webhookSecret: SECRET,
    meterEventName: 'demo_verifications',
    livemode: false,
    prices: {
      brokerage: { base: 'price_demo_base', overage: 'price_demo_overage' },
      brokerage_managed: { base: 'price_demo_managed', overage: null },
      developer: { base: null, overage: null },
    },
    ...over,
  }
}

function setup(over: Partial<StripeBillingConfig> = {}) {
  const fake = createFakeStripe()
  return { fake, gateway: createStripeBillingGateway(config(over), fake.client) }
}

describe('configuration', () => {
  it('is closed without a secret key, and reads price ids from the variables plans.ts names', () => {
    expect(stripeBillingConfig({} as NodeJS.ProcessEnv)).toBeNull()
    expect(createProductionBillingGateway({} as NodeJS.ProcessEnv).mode).toBe('not_configured')
    const env = { STRIPE_SECRET_KEY: 'sk_test_demo', STRIPE_PRICE_BROKERAGE: 'price_a', STRIPE_PRICE_BROKERAGE_OVERAGE: ' ', STRIPE_METER_EVENT_NAME: 'demo_meter' } as unknown as NodeJS.ProcessEnv
    const read = stripeBillingConfig(env)
    expect(read?.prices['brokerage']).toEqual({ base: 'price_a', overage: null })
    expect(read?.prices['developer']).toEqual({ base: null, overage: null })
    expect(read?.webhookSecret).toBeNull()
    expect(read?.meterEventName).toBe('demo_meter')
    expect(read?.livemode).toBeNull()
    expect(stripeBillingConfig({ ...env, STRIPE_MODE: 'live' } as unknown as NodeJS.ProcessEnv)?.livemode).toBe(true)
    expect(stripeBillingConfig({ ...env, STRIPE_MODE: ' Test ' } as unknown as NodeJS.ProcessEnv)?.livemode).toBe(false)
    expect(stripeBillingConfig({ ...env, STRIPE_MODE: 'production' } as unknown as NodeJS.ProcessEnv)?.livemode).toBeNull()
    expect(createProductionBillingGateway(env).mode).toBe('stripe')
  })

  it('names a price variable for every plan, and no price in code', () => {
    for (const plan of PLANS) {
      expect(plan.stripePriceEnv).toMatch(/^STRIPE_PRICE_[A-Z_]+$/)
      expect(plan.stripeOveragePriceEnv).toBe(`${plan.stripePriceEnv}_OVERAGE`)
      expect(plan.monthlyPriceAed).toBeNull()
    }
  })
})

describe('the Stripe gateway', () => {
  it('sends the key and the pinned API version', async () => {
    const { fake, gateway } = setup()
    fake.on(answer('GET', '/v1/invoices', { object: 'list', data: [], has_more: false }))
    await gateway.invoices('cus_demo')
    expect(fake.requests[0]?.headers['authorization']).toBe('Bearer sk_test_demo')
    expect(fake.requests[0]?.headers['stripe-version']).toBe(STRIPE_API_VERSION)
  })

  it('reads each plan amount from its Stripe price, AED only, and opens checkout only where a price id is set', async () => {
    const { fake, gateway } = setup()
    fake.on(answer('GET', '/v1/prices/price_demo_base', { id: 'price_demo_base', object: 'price', unit_amount: 49_900, currency: 'aed' }))
    fake.on(answer('GET', '/v1/prices/price_demo_overage', { id: 'price_demo_overage', object: 'price', unit_amount: 1_500, currency: 'aed' }))
    fake.on(answer('GET', '/v1/prices/price_demo_managed', { id: 'price_demo_managed', object: 'price', unit_amount: 99_900, currency: 'usd' }))
    const offers = await gateway.offers()
    expect(offers.find((offer) => offer.planId === 'brokerage')).toEqual({ planId: 'brokerage', monthlyPriceAed: 499, overagePerVerificationAed: 15, checkoutReady: true, fromStripe: { monthly: true, overage: true } })
    expect(offers.find((offer) => offer.planId === 'brokerage_managed')).toEqual({ planId: 'brokerage_managed', monthlyPriceAed: null, overagePerVerificationAed: null, checkoutReady: true, fromStripe: { monthly: true, overage: false } })
    expect(offers.find((offer) => offer.planId === 'developer')).toEqual({ planId: 'developer', monthlyPriceAed: null, overagePerVerificationAed: null, checkoutReady: false, fromStripe: { monthly: false, overage: false } })
    expect(fake.requests.some((request) => request.path.includes('developer'))).toBe(false)
  })

  it('starts a subscription checkout for the seats, with the overage price and the organisation id', async () => {
    const { fake, gateway } = setup()
    fake.on(answer('POST', '/v1/checkout/sessions', { id: 'cs_demo', object: 'checkout.session', url: 'https://checkout.stripe.test/c/cs_demo' }))
    const result = await gateway.startCheckout({ orgId: 'org-demo', planId: 'brokerage', seats: 3, customerId: null, returnUrl: 'https://demo.identlayer.test/app/billing', idempotencyKey: 'il-checkout-demo-0', expiresAt: new Date('2026-12-10T10:30:00.000Z') })
    expect(result.url).toBe('https://checkout.stripe.test/c/cs_demo')
    const form = fake.requests[0]?.form
    expect(form?.get('mode')).toBe('subscription')
    expect(form?.get('line_items[0][price]')).toBe('price_demo_base')
    expect(form?.get('line_items[0][quantity]')).toBe('3')
    expect(form?.get('line_items[1][price]')).toBe('price_demo_overage')
    expect(form?.has('line_items[1][quantity]')).toBe(false)
    expect(form?.get('client_reference_id')).toBe('org-demo')
    expect(form?.get('subscription_data[metadata][orgId]')).toBe('org-demo')
    expect(form?.get('subscription_data[metadata][planId]')).toBe('brokerage')
    expect(form?.get('success_url')).toBe('https://demo.identlayer.test/app/billing?checkout=done')
    expect(form?.get('cancel_url')).toBe('https://demo.identlayer.test/app/billing')
    expect(form?.has('customer')).toBe(false)
    /* Our idempotency key, not one the SDK makes up, and a session that closes with the lock. */
    expect(fake.requests[0]?.headers['idempotency-key']).toBe('il-checkout-demo-0')
    expect(form?.get('expires_at')).toBe(String(Date.parse('2026-12-10T10:30:00.000Z') / 1000))
  })

  it('reuses the customer on record and leaves out an overage line the plan does not have', async () => {
    const { fake, gateway } = setup()
    fake.on(answer('POST', '/v1/checkout/sessions', { id: 'cs_demo', object: 'checkout.session', url: 'https://checkout.stripe.test/c/cs_demo' }))
    await gateway.startCheckout({ orgId: 'org-demo', planId: 'brokerage_managed', seats: 0, customerId: 'cus_demo', returnUrl: 'https://demo.identlayer.test/app/billing', idempotencyKey: 'il-checkout-demo-0', expiresAt: new Date('2026-12-10T10:30:00.000Z') })
    const form = fake.requests[0]?.form
    expect(form?.get('customer')).toBe('cus_demo')
    expect(form?.get('line_items[0][quantity]')).toBe('1')
    expect(form?.has('line_items[1][price]')).toBe(false)
  })

  it('keeps checkout closed for a plan with no price id, without calling Stripe', async () => {
    const { fake, gateway } = setup()
    await expect(gateway.startCheckout({ orgId: 'o', planId: 'developer', seats: 1, customerId: null, returnUrl: 'https://demo.identlayer.test', idempotencyKey: 'il-checkout-demo-0', expiresAt: new Date('2026-12-10T10:30:00.000Z') })).rejects.toBeInstanceOf(NotConfiguredError)
    expect(fake.requests).toHaveLength(0)
  })

  it('opens the customer portal', async () => {
    const { fake, gateway } = setup()
    fake.on(answer('POST', '/v1/billing_portal/sessions', { id: 'bps_demo', object: 'billing_portal.session', url: 'https://billing.stripe.test/p/bps_demo' }))
    expect(await gateway.openPortal({ customerId: 'cus_demo', returnUrl: 'https://demo.identlayer.test/app/billing' })).toEqual({ url: 'https://billing.stripe.test/p/bps_demo' })
    expect(fake.requests[0]?.form.get('customer')).toBe('cus_demo')
    expect(fake.requests[0]?.form.get('return_url')).toBe('https://demo.identlayer.test/app/billing')
  })

  it('lists the customer invoices, leaving drafts out', async () => {
    const { fake, gateway } = setup()
    const invoice = (id: string, status: string | null, total: number, currency = 'aed') => ({ id, object: 'invoice', status, total, currency, created: 1_796_083_200, hosted_invoice_url: `https://invoice.stripe.test/${id}` })
    fake.on(answer('GET', '/v1/invoices', { object: 'list', data: [invoice('in_1', 'paid', 49_900), invoice('in_2', 'draft', 100), invoice('in_3', 'uncollectible', 10_000, 'usd'), invoice('in_4', 'open', 1_000)], has_more: false }))
    const list = await gateway.invoices('cus_demo')
    expect(fake.requests[0]?.query.get('customer')).toBe('cus_demo')
    expect(fake.requests[0]?.query.get('limit')).toBe('24')
    expect(list.map((item) => [item.id, item.status, item.amountAed])).toEqual([
      ['in_1', 'paid', 499],
      ['in_3', 'uncollectible', null],
      ['in_4', 'open', 10],
    ])
    expect(list[0]?.url).toBe('https://invoice.stripe.test/in_1')
    expect(list[0]?.issuedOn).toBe(new Date(1_796_083_200_000).toISOString())
    expect(await gateway.invoices(null)).toEqual([])
    expect(fake.requests).toHaveLength(1)
  })

  it('maps a subscription to its plan by the configured price, with seats, period and the managed flag', async () => {
    const { fake, gateway } = setup()
    const periodStart = new Date('2026-12-01T00:00:00.000Z')
    const periodEnd = new Date('2027-01-01T00:00:00.000Z')
    fake.on(answer('GET', '/v1/subscriptions/sub_demo', fakeSubscription({ id: 'sub_demo', customer: 'cus_demo', status: 'active', priceId: 'price_demo_managed', quantity: 4, periodStart, periodEnd, orgId: 'org-demo' })))
    expect(await gateway.subscription('sub_demo')).toEqual({
      id: 'sub_demo',
      customerId: 'cus_demo',
      status: 'active',
      planId: 'brokerage_managed',
      quantity: 4,
      managedService: true,
      periodStart: periodStart.toISOString(),
      periodEnd: periodEnd.toISOString(),
      orgId: 'org-demo',
    })
  })

  it('names no plan for a price it was not configured with', async () => {
    const { fake, gateway } = setup()
    fake.on(answer('GET', '/v1/subscriptions/sub_other', fakeSubscription({ id: 'sub_other', customer: 'cus_demo', status: 'active', priceId: 'price_unknown', quantity: 2, periodStart: new Date(0), periodEnd: new Date(1000) })))
    const snapshot = await gateway.subscription('sub_other')
    expect(snapshot.planId).toBeNull()
    expect(snapshot.quantity).toBeNull()
    expect(snapshot.managedService).toBe(false)
    expect(snapshot.orgId).toBeNull()
  })

  it('turns a Stripe error into a thrown error', async () => {
    const { gateway } = setup()
    await expect(gateway.subscription('sub_missing')).rejects.toBeInstanceOf(Stripe.errors.StripeError)
  })

  it('reports overage as a meter event', async () => {
    const { fake, gateway } = setup()
    fake.on(answer('POST', '/v1/billing/meter_events', { object: 'billing.meter_event', event_name: 'demo_verifications', identifier: 'il-usage-x', payload: {}, created: 0, timestamp: 0, livemode: false }))
    const at = new Date('2026-12-10T08:00:00.000Z')
    expect(gateway.usageReporting()).toBe(true)
    await gateway.reportUsage({ customerId: 'cus_demo', value: 3, identifier: 'il-usage-x', at })
    const form = fake.requests[0]?.form
    expect(form?.get('event_name')).toBe('demo_verifications')
    expect(form?.get('payload[stripe_customer_id]')).toBe('cus_demo')
    expect(form?.get('payload[value]')).toBe('3')
    expect(form?.get('identifier')).toBe('il-usage-x')
    expect(form?.get('timestamp')).toBe(String(at.getTime() / 1000))
  })

  it('reports no usage without a meter event name', async () => {
    const { fake, gateway } = setup({ meterEventName: null })
    expect(gateway.usageReporting()).toBe(false)
    await expect(gateway.reportUsage({ customerId: 'cus_demo', value: 1, identifier: 'x', at: new Date() })).rejects.toBeInstanceOf(NotConfiguredError)
    expect(fake.requests).toHaveLength(0)
  })
})

describe('webhooks', () => {
  const event = (type: string, object: Record<string, unknown>) => JSON.stringify({ id: 'evt_demo_1', object: 'event', type, livemode: false, created: 1_796_083_200, data: { object } })
  const sign = (payload: string, secret = SECRET) => Stripe.webhooks.generateTestHeaderString({ payload, secret })

  it('reads a verified subscription event', () => {
    const { gateway } = setup()
    const body = event('customer.subscription.updated', { id: 'sub_demo', object: 'subscription', customer: 'cus_demo', status: 'active' })
    expect(gateway.readWebhook(body, sign(body))).toEqual({ id: 'evt_demo_1', type: 'customer.subscription.updated', livemode: false, subscriptionId: 'sub_demo', customerId: 'cus_demo', orgId: null, checkoutKey: null })
  })

  it('reads the organisation from a completed checkout', () => {
    const { gateway } = setup()
    const body = event('checkout.session.completed', { id: 'cs_demo', object: 'checkout.session', client_reference_id: 'org-demo', customer: 'cus_demo', subscription: 'sub_demo' })
    expect(gateway.readWebhook(body, sign(body))).toMatchObject({ type: 'checkout.session.completed', subscriptionId: 'sub_demo', customerId: 'cus_demo', orgId: 'org-demo' })
  })

  it('refuses a body whose signature does not verify', () => {
    const { gateway } = setup()
    const body = event('customer.subscription.updated', { id: 'sub_demo', object: 'subscription' })
    expect(() => gateway.readWebhook(body, sign(body, 'whsec_other'))).toThrow(BillingSignatureError)
    expect(() => gateway.readWebhook(body.replace('active', 'canceled') + ' ', sign(body))).toThrow(BillingSignatureError)
    expect(() => gateway.readWebhook(body, null)).toThrow(BillingSignatureError)
    expect(() => gateway.readWebhook(body, 't=1,v1=00')).toThrow(BillingSignatureError)
  })

  it('refuses an old signature', () => {
    const { gateway } = setup()
    const body = event('customer.subscription.updated', { id: 'sub_demo', object: 'subscription' })
    const old = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: SECRET, timestamp: Math.floor(Date.now() / 1000) - 3600 })
    expect(() => gateway.readWebhook(body, old)).toThrow(BillingSignatureError)
  })

  it('is closed without a webhook secret', () => {
    const { gateway } = setup({ webhookSecret: null })
    expect(() => gateway.readWebhook('{}', 't=1,v1=00')).toThrow(NotConfiguredError)
  })
})

describe('cancelling a checkout (team polish pass, open question 162)', () => {
  const ORG_ID = 'org-demo-checkout'
  const openedAt = new Date(1_796_083_200_000)
  const session = (id: string, over: { client_reference_id?: string | null; checkoutKey?: string } = {}) => ({
    id,
    object: 'checkout.session',
    client_reference_id: over.client_reference_id ?? 'org-someone-else',
    metadata: over.checkoutKey === undefined ? {} : { checkoutKey: over.checkoutKey },
  })
  /** Pages of a list at one path, chosen by `starting_after` the way the SDK's auto-pagination asks for them. */
  const paged = (status: string, pages: Array<Array<ReturnType<typeof session>>>) => (request: { method: string; path: string; query: URLSearchParams }) => {
    if (request.method !== 'GET' || request.path !== '/v1/checkout/sessions' || request.query.get('status') !== status) return null
    const after = request.query.get('starting_after')
    const index = after === null ? 0 : pages.findIndex((page) => page[page.length - 1]?.id === after) + 1
    const data = pages[index] ?? []
    return { body: { object: 'list', data, has_more: index < pages.length - 1, url: '/v1/checkout/sessions' } }
  }
  const filler = (from: number) => Array.from({ length: 100 }, (_, n) => session(`cs_other_${String(from + n)}`))

  it('reads every page of open sessions, not only the first 100, and expires ours', async () => {
    const { fake, gateway } = setup()
    fake.on(paged('open', [filler(0), filler(100), [session('cs_ours', { client_reference_id: ORG_ID, checkoutKey: 'key-1' })]]))
    fake.on(answer('POST', '/v1/checkout/sessions/cs_ours/expire', { id: 'cs_ours', object: 'checkout.session', status: 'expired' }))
    expect(await gateway.expireCheckout({ orgId: ORG_ID, checkoutKey: 'key-1', openedAt })).toBe('expired')
    const lists = fake.requests.filter((request) => request.method === 'GET')
    expect(lists.map((request) => request.query.get('starting_after'))).toEqual([null, 'cs_other_99', 'cs_other_199'])
    expect(lists.every((request) => request.query.get('limit') === '100' && request.query.get('created[gte]') === String(Math.floor(openedAt.getTime() / 1000) - 60))).toBe(true)
    expect(fake.requests.filter((request) => request.method === 'POST').map((request) => request.path)).toEqual(['/v1/checkout/sessions/cs_ours/expire'])
  })

  it('prefers the session with our key over an older one without a key, wherever it is', async () => {
    const { fake, gateway } = setup()
    fake.on(paged('open', [[session('cs_keyless', { client_reference_id: ORG_ID }), ...filler(0).slice(1)], [session('cs_keyed', { client_reference_id: ORG_ID, checkoutKey: 'key-2' })]]))
    fake.on(answer('POST', '/v1/checkout/sessions/cs_keyed/expire', { id: 'cs_keyed', object: 'checkout.session', status: 'expired' }))
    expect(await gateway.expireCheckout({ orgId: ORG_ID, checkoutKey: 'key-2', openedAt })).toBe('expired')
  })

  it('finds a session paid a moment ago on a later page of complete sessions, and keeps the lock', async () => {
    const { fake, gateway } = setup()
    fake.on(paged('open', [filler(0), filler(100)]))
    fake.on(paged('complete', [filler(500), [session('cs_paid', { client_reference_id: ORG_ID, checkoutKey: 'key-3' })]]))
    expect(await gateway.expireCheckout({ orgId: ORG_ID, checkoutKey: 'key-3', openedAt })).toBe('completed')
    expect(fake.requests.some((request) => request.method === 'POST')).toBe(false)
  })

  it('answers none open after the last page', async () => {
    const { fake, gateway } = setup()
    fake.on(paged('open', [filler(0), filler(100)]))
    fake.on(paged('complete', [filler(500)]))
    expect(await gateway.expireCheckout({ orgId: ORG_ID, checkoutKey: 'key-4', openedAt })).toBe('none_open')
    expect(fake.requests.filter((request) => request.method === 'GET').length).toBe(3)
  })
})
