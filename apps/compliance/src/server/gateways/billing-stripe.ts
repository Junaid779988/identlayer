/**
 * Billing on Stripe, through the installed SDK (stripe 23.3.0, pinned to the
 * API version it was generated for, `ApiVersion` in
 * node_modules/stripe/cjs/apiVersion.js: '2026-11-18.endive').
 *
 * Sources. docs.stripe.com could not be reached from the build environment,
 * so every call, field and event name below is taken from the SDK's own type
 * definitions and their doc comments, cited at each use (paths under
 * node_modules/stripe/esm). Open question 128 asks for a check against the
 * public reference before launch.
 *
 * What it does:
 *  - Checkout (`checkout.sessions.create`, mode `subscription`): the plan's
 *    base price at the number of seats, and its overage price (metered, no
 *    quantity) when one is set. The organisation id goes in
 *    `client_reference_id` and in the subscription's metadata.
 *  - The customer portal (`billingPortal.sessions.create`).
 *  - Invoices (`invoices.list` for the customer).
 *  - The subscription as Stripe holds it now (`subscriptions.retrieve`). A
 *    webhook is only a prompt to call this, so deliveries out of order cannot
 *    leave an older state on record.
 *  - Webhooks verified with `webhooks.constructEvent` over the raw body, and
 *    their `livemode` compared with STRIPE_MODE by the webhook handler.
 *  - Checkout carries an idempotency key and closes after 40 minutes (Stripe's 30 minute minimum plus a margin, core CHECKOUT_OPEN_MS); the
 *    lock on a second checkout is ours (billingAccount.ts, startCheckout).
 *  - Overage as billing meter events (`billing.meterEvents.create`). The SDK
 *    for this API version has no usage records on subscription items; meter
 *    events are its usage API.
 *
 * Prices are never written here: each plan's price ids come from the
 * environment variables named in src/config/plans.ts, and the amounts shown
 * are read from Stripe for those prices.
 */
import { aedFromMinorUnits } from '@identlayer/core'
import Stripe from 'stripe'
import { PLANS } from '../../config/plans'
import { BillingSignatureError, NotConfiguredError, type BillingGateway, type BillingInvoice, type BillingPlan, type BillingSubscriptionSnapshot, type BillingWebhookEvent, type PlanOffer } from './types'

/** The SDK's HTTP client interface (`Stripe.HttpClient`, the `HttpClientInterface` of esm/net/HttpClient.d.ts). Tests pass a fake. */
export type StripeHttpClient = Stripe.HttpClient

/** The API version the installed SDK's types describe (esm/apiVersion.d.ts, `ApiVersion`). */
export const STRIPE_API_VERSION = '2026-11-18.endive' as const

export interface StripePlanPrices {
  /** Base price id (licensed, per seat), or null: checkout for the plan stays closed. */
  base: string | null
  /** Overage price id (metered), or null: no overage line at checkout. */
  overage: string | null
}

export interface StripeBillingConfig {
  secretKey: string
  /** Null: webhooks are refused with 503. */
  webhookSecret: string | null
  /** Null: overage is not reported. */
  meterEventName: string | null
  /**
   * The mode webhook events must be in (`Event.livemode`, esm/resources/Events.d.ts: "true" for live mode,
   * "false" for test mode), from STRIPE_MODE (`live` or `test`). Null: not stated, webhooks are refused.
   */
  livemode: boolean | null
  prices: Record<string, StripePlanPrices>
}

const value = (env: NodeJS.ProcessEnv, name: string): string | null => {
  const raw = env[name]?.trim() ?? ''
  return raw.length > 0 ? raw : null
}

/** Stripe's configuration from the environment, or null without STRIPE_SECRET_KEY. */
export function stripeBillingConfig(env: NodeJS.ProcessEnv): StripeBillingConfig | null {
  const secretKey = value(env, 'STRIPE_SECRET_KEY')
  if (secretKey === null) return null
  const prices: Record<string, StripePlanPrices> = {}
  for (const plan of PLANS) prices[plan.id] = { base: value(env, plan.stripePriceEnv), overage: value(env, plan.stripeOveragePriceEnv) }
  const mode = value(env, 'STRIPE_MODE')?.toLowerCase() ?? null
  return { secretKey, webhookSecret: value(env, 'STRIPE_WEBHOOK_SECRET'), meterEventName: value(env, 'STRIPE_METER_EVENT_NAME'), livemode: mode === 'live' ? true : mode === 'test' ? false : null, prices }
}

const iso = (seconds: number | null | undefined): string | null => (typeof seconds === 'number' ? new Date(seconds * 1000).toISOString() : null)
const idOf = (field: string | { id: string } | null | undefined): string | null => (field === null || field === undefined ? null : typeof field === 'string' ? field : field.id)

/** Invoice statuses we list (`Invoice.Status`, esm/resources/Invoices.d.ts). Drafts are not issued yet and are left out. */
const LISTED_INVOICE: Record<string, BillingInvoice['status']> = { paid: 'paid', open: 'open', void: 'void', uncollectible: 'uncollectible' }

export function createStripeBillingGateway(config: StripeBillingConfig, httpClient?: StripeHttpClient): BillingGateway {
  /* `StripeConfig` (esm/lib.d.ts): apiVersion, httpClient, maxNetworkRetries. Retries carry idempotency keys the SDK adds. */
  const stripe = new Stripe(config.secretKey, { apiVersion: STRIPE_API_VERSION, maxNetworkRetries: 2, ...(httpClient !== undefined ? { httpClient } : {}) })
  const pricesOf = (planId: string): StripePlanPrices => config.prices[planId] ?? { base: null, overage: null }

  const planOfPrice = (priceId: string): BillingPlan | null => PLANS.find((plan) => pricesOf(plan.id).base === priceId) ?? null

  /* `Price.unit_amount` and `Price.currency` (esm/resources/Prices.d.ts). */
  async function amount(priceId: string | null): Promise<number | null> {
    if (priceId === null) return null
    const price = await stripe.prices.retrieve(priceId)
    return aedFromMinorUnits(price.unit_amount, price.currency)
  }

  function snapshot(subscription: Stripe.Subscription): BillingSubscriptionSnapshot {
    /* `Subscription.items: ApiList<SubscriptionItem>`; each item has `price`, `quantity?`, `current_period_start`, `current_period_end` (esm/resources/SubscriptionItems.d.ts). */
    const items = subscription.items.data
    const matched = items.map((item) => ({ item, plan: planOfPrice(item.price.id) })).find((entry) => entry.plan !== null)
    const item = matched?.item ?? items[0]
    const plan = matched?.plan ?? null
    const metadataOrg = subscription.metadata['orgId']
    return {
      id: subscription.id,
      customerId: idOf(subscription.customer) ?? '',
      status: subscription.status,
      planId: plan?.id ?? null,
      quantity: matched?.item.quantity ?? null,
      managedService: plan?.managedService ?? false,
      periodStart: iso(item?.current_period_start),
      periodEnd: iso(item?.current_period_end),
      orgId: typeof metadataOrg === 'string' && metadataOrg.length > 0 ? metadataOrg : null,
    }
  }

  return {
    mode: 'stripe',
    plans: () => [...PLANS],
    checkoutReady: (planId) => pricesOf(planId).base !== null,
    livemode: config.livemode,

    async offers(): Promise<PlanOffer[]> {
      return Promise.all(
        PLANS.map(async (plan) => {
          const prices = pricesOf(plan.id)
          return { planId: plan.id, monthlyPriceAed: await amount(prices.base), overagePerVerificationAed: await amount(prices.overage), checkoutReady: prices.base !== null, fromStripe: { monthly: prices.base !== null, overage: prices.overage !== null } }
        }),
      )
    },

    async startCheckout(input) {
      const prices = pricesOf(input.planId)
      if (prices.base === null) throw new NotConfiguredError('Checkout for this plan (no price id)')
      /*
       * `Checkout.SessionCreateParams` (esm/resources/Checkout/Sessions.d.ts): `mode`, `line_items[].price`,
       * `line_items[].quantity` ("should not be defined when recurring.usage_type=metered"), `customer`
       * ("If blank for Checkout Sessions in subscription mode ... Checkout will create a new Customer"),
       * `client_reference_id` ("can be used to reconcile the session with your internal systems"),
       * `subscription_data.metadata`, `success_url`, `cancel_url`.
       */
      /*
       * `expires_at`: "anywhere from 30 minutes to 24 hours after Checkout Session creation" (same file). The
       * idempotency key goes in the request options (`RequestOptions.idempotencyKey`, esm/lib.d.ts, which points to
       * https://stripe.com/docs/api/idempotent_requests). That a repeat with the same key and parameters is answered
       * with the first session, and for how long a key is kept, is that page's, not reachable from here (open
       * question 150). The SDK sends the same key on its own retries (esm/RequestSender.js).
       */
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        line_items: [{ price: prices.base, quantity: Math.max(1, input.seats) }, ...(prices.overage !== null ? [{ price: prices.overage }] : [])],
        client_reference_id: input.orgId,
        ...(input.customerId !== null ? { customer: input.customerId } : {}),
        /* `metadata.checkoutKey` ties the session to our checkout record, for `checkout.session.expired` and for a cancel. */
        metadata: { orgId: input.orgId, planId: input.planId, checkoutKey: input.idempotencyKey },
        subscription_data: { metadata: { orgId: input.orgId, planId: input.planId } },
        success_url: `${input.returnUrl}?checkout=done`,
        cancel_url: input.returnUrl,
        expires_at: Math.floor(input.expiresAt.getTime() / 1000),
      }, { idempotencyKey: input.idempotencyKey })
      /* `Checkout.Session.url: string | null`. */
      if (session.url === null) throw new Error('Checkout gave no address')
      return { url: session.url }
    },

    async expireCheckout(input) {
      /*
       * `checkout.sessions.list` with `status: 'open'` ("Only return the Checkout Sessions matching the given
       * status") and `created` ("Only return Checkout Sessions that were created during the given date interval",
       * a `RangeQueryParam`), then `checkout.sessions.expire(id)` ("A Checkout Session can be expired when it is in
       * one of these statuses: open"), all in esm/resources/Checkout/Sessions.d.ts (stripe 23.3.0). The session is
       * the one whose `metadata.checkoutKey` (set by startCheckout) is the key, or, for a session opened before the
       * key was sent, the one whose `client_reference_id` is the organisation.
       *
       * Every page is read, not only the first 100 (open question 162): `list` returns an `ApiListPromise`, which
       * is an `AsyncIterableIterator` over every item (esm/lib.d.ts, "try auto-pagination ... when iterating over
       * many items"); the SDK asks for the next page with `starting_after` set to the last id while `has_more` is
       * true (`PaginationParams.starting_after` in esm/shared.d.ts, esm/autoPagination.js). A session that carries
       * our key ends the search at once.
       */
      const since = Math.floor(input.openedAt.getTime() / 1000) - 60
      const ours = (session: Stripe.Checkout.Session): boolean => session.client_reference_id === input.orgId
      let withKey: Stripe.Checkout.Session | undefined
      let withoutKey: Stripe.Checkout.Session | undefined
      for await (const item of stripe.checkout.sessions.list({ status: 'open', created: { gte: since }, limit: 100 })) {
        if (!ours(item)) continue
        if (item.metadata?.['checkoutKey'] === input.checkoutKey) {
          withKey = item
          break
        }
        if (withoutKey === undefined && item.metadata?.['checkoutKey'] === undefined) withoutKey = item
      }
      const session = withKey ?? withoutKey
      if (session === undefined) {
        /*
         * No open session: it may have been paid a moment ago (`SessionListParams.Status` 'complete', same file),
         * with the subscription's webhook still on its way. Then the lock must stay, or a second checkout would
         * start a second subscription. Every page again.
         */
        for await (const item of stripe.checkout.sessions.list({ status: 'complete', created: { gte: since }, limit: 100 })) {
          if (ours(item) && (item.metadata?.['checkoutKey'] === input.checkoutKey || item.metadata?.['checkoutKey'] === undefined)) return 'completed'
        }
        return 'none_open'
      }
      await stripe.checkout.sessions.expire(session.id)
      return 'expired'
    },

    async openPortal(input) {
      /* `BillingPortal.SessionCreateParams`: `customer`, `return_url`; `BillingPortal.Session.url` (esm/resources/BillingPortal/Sessions.d.ts). */
      const session = await stripe.billingPortal.sessions.create({ customer: input.customerId, return_url: input.returnUrl })
      return { url: session.url }
    },

    async invoices(customerId) {
      if (customerId === null) return []
      /* `InvoiceListParams.customer`, `limit`; `Invoice.status`, `created`, `total`, `currency`, `hosted_invoice_url` (esm/resources/Invoices.d.ts). Newest first is the list's own order. */
      const list = await stripe.invoices.list({ customer: customerId, limit: 24 })
      return list.data.flatMap((invoice): BillingInvoice[] => {
        const status = LISTED_INVOICE[invoice.status ?? '']
        if (status === undefined) return []
        return [{ id: invoice.id, issuedOn: new Date(invoice.created * 1000).toISOString(), amountAed: aedFromMinorUnits(invoice.total, invoice.currency), status, url: invoice.hosted_invoice_url ?? null }]
      })
    },

    async subscription(subscriptionId) {
      return snapshot(await stripe.subscriptions.retrieve(subscriptionId))
    },

    readWebhook(rawBody, signature): BillingWebhookEvent {
      if (config.webhookSecret === null) throw new NotConfiguredError('Billing webhooks (STRIPE_WEBHOOK_SECRET)')
      if (signature === null || signature.length === 0) throw new BillingSignatureError()
      let event: Stripe.Event
      try {
        /* `webhooks.constructEvent(payload, header, secret)` verifies the `Stripe-Signature` header and its age (esm/Webhooks.d.ts). */
        event = stripe.webhooks.constructEvent(rawBody, signature, config.webhookSecret)
      } catch (error) {
        if (error instanceof Stripe.errors.StripeSignatureVerificationError) throw new BillingSignatureError()
        throw error
      }
      /* `Event.id`, `type`, `livemode`, `data.object` (esm/resources/Events.d.ts). */
      const object = event.data.object as unknown as Record<string, unknown>
      const field = (name: string): string | null => {
        const raw = object[name]
        return typeof raw === 'string' ? raw : raw !== null && typeof raw === 'object' && typeof (raw as { id?: unknown }).id === 'string' ? (raw as { id: string }).id : null
      }
      const isSubscription = object['object'] === 'subscription'
      return {
        id: event.id,
        type: event.type,
        livemode: event.livemode,
        subscriptionId: isSubscription ? field('id') : field('subscription'),
        customerId: field('customer'),
        orgId: object['object'] === 'checkout.session' ? field('client_reference_id') : null,
        /* `Checkout.Session.metadata` (`Metadata | null`), where startCheckout put the checkout's key. */
        checkoutKey: object['object'] === 'checkout.session' ? checkoutKeyOf(object['metadata']) : null,
      }
    },

    usageReporting: () => config.meterEventName !== null,

    async reportUsage(input) {
      if (config.meterEventName === null) throw new NotConfiguredError('Billing usage (STRIPE_METER_EVENT_NAME)')
      /*
       * `Billing.MeterEventCreateParams` (esm/resources/Billing/MeterEvents.d.ts): `event_name`; `payload` with the
       * meter's customer key (default `stripe_customer_id`) and value key (default `value`), as strings;
       * `identifier` (unique "within a rolling period of at least 24 hours"); `timestamp` in seconds
       * ("within the past 35 calendar days or up to 5 minutes in the future").
       */
      await stripe.billing.meterEvents.create({
        event_name: config.meterEventName,
        payload: { stripe_customer_id: input.customerId, value: String(input.value) },
        identifier: input.identifier,
        timestamp: Math.floor(input.at.getTime() / 1000),
      })
    },
  }
}

function checkoutKeyOf(metadata: unknown): string | null {
  if (metadata === null || typeof metadata !== 'object') return null
  const key = (metadata as Record<string, unknown>)['checkoutKey']
  return typeof key === 'string' && key.length > 0 ? key : null
}
