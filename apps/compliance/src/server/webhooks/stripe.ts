/**
 * What the Stripe webhook route does, without Next, so it can be tested.
 *
 * The signature is checked over the raw body with the SDK
 * (`webhooks.constructEvent`, in ../gateways/billing-stripe.ts). A verified
 * event is only a prompt: the subscription it names is fetched from Stripe
 * and that snapshot is recorded, so deliveries that arrive out of order
 * cannot leave an older state on record. The record is keyed by the event id:
 * a delivery seen twice is recorded once.
 *
 * Answers: 503 while billing, the webhook secret or the mode (STRIPE_MODE) is
 * not configured, and for any failure of our own, so Stripe tries again; 400
 * for a body whose signature does not verify, and for an event of the other
 * mode (`Event.livemode`, esm/resources/Events.d.ts: true in live mode, false
 * in test mode), which is refused and recorded nowhere; 200 for everything
 * handled or deliberately ignored. An event naming no organisation of ours
 * (none, one that does not exist, or an id that is not a uuid) is recorded
 * once per event id (a `webhook_unmatched` billing record, listed on
 * /admin/billing-events, and a `billing.webhook_unmatched` event on the
 * platform's own chain) and answered 200: retrying cannot make it match. A
 * `checkout.session.expired` event ends the lock of the checkout it names. Nothing from the body is logged. Retry behaviour is from the SDK's
 * notes and open question 128 asks for a check against Stripe's webhook page.
 */
import type { BillingGateway, BillingRecords } from '../gateways/types'
import { BillingSignatureError, NotConfiguredError } from '../gateways/types'
import { recordBillingEvent, recordCheckoutClosed, recordUnmatchedBillingEvent, type Ctx } from '../usecases'

export const STRIPE_WEBHOOK_ACTOR = 'webhook:stripe'

/** Event types that say something about a subscription (`Event.Type`, esm/resources/Events.d.ts in the stripe package). */
export const STRIPE_SUBSCRIPTION_EVENTS: readonly string[] = [
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.paused',
  'customer.subscription.resumed',
]

/** A checkout session that closed unpaid (`Event.Type`, esm/resources/Events.d.ts). */
export const STRIPE_CHECKOUT_EXPIRED = 'checkout.session.expired'

export interface StripeWebhookDeps {
  billing: Pick<BillingGateway, 'mode' | 'readWebhook' | 'subscription' | 'livemode'>
  records: Pick<BillingRecords, 'orgOfCustomer'>
  /** Whether an organisation with this id exists. */
  organisationExists(orgId: string): Promise<boolean>
  /** A system context inside one organisation. */
  contextFor(orgId: string): Promise<Ctx>
  /** A system context inside the platform's own organisation, or null when there is none. */
  platformContext(): Promise<Ctx | null>
  /** The clock read when a snapshot comes back from Stripe (its `observedAt`). */
  now(): Date
}

/** Organisation ids are uuids in supabase mode; the demo store's ids are `org-demo-*`. Anything else is not ours. */
const ORG_ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|org-demo-[a-z0-9-]{1,60})$/i

/** The first candidate that looks like one of our organisation ids, or null. */
function orgIdFrom(...candidates: ReadonlyArray<string | null>): { orgId: string | null; malformed: boolean } {
  let malformed = false
  for (const candidate of candidates) {
    if (candidate === null) continue
    if (ORG_ID.test(candidate)) return { orgId: candidate, malformed }
    malformed = true
  }
  return { orgId: null, malformed }
}

export type StripeWebhookAnswer = { status: 200 | 400 | 503; body: { received: boolean; outcome: string } }

export async function handleStripeWebhook(input: { rawBody: string; signature: string | null }, deps: StripeWebhookDeps): Promise<StripeWebhookAnswer> {
  if (deps.billing.mode !== 'stripe') return { status: 503, body: { received: false, outcome: 'not_configured' } }
  let event
  try {
    event = deps.billing.readWebhook(input.rawBody, input.signature)
  } catch (error) {
    if (error instanceof BillingSignatureError) return { status: 400, body: { received: false, outcome: 'rejected' } }
    if (error instanceof NotConfiguredError) return { status: 503, body: { received: false, outcome: 'not_configured' } }
    return { status: 400, body: { received: false, outcome: 'rejected' } }
  }
  if (deps.billing.livemode === null) return { status: 503, body: { received: false, outcome: 'not_configured' } }
  if (event.livemode !== deps.billing.livemode) {
    /* The event id and mode only: nothing from the body. */
    console.warn('[billing] refused a Stripe event of the other mode:', event.livemode ? 'live' : 'test')
    return { status: 400, body: { received: false, outcome: 'wrong_mode' } }
  }
  if (event.type === STRIPE_CHECKOUT_EXPIRED) {
    /*
     * A checkout session that closed unpaid (`checkout.session.expired`, `Event.Type`): the checkout lock it held
     * ends (recordCheckoutClosed, keyed by `closed:<key>`, so a second delivery writes nothing). A session with no
     * key of ours, or no organisation of ours, has no lock to end.
     */
    try {
      const named = orgIdFrom(event.orgId)
      const key = event.checkoutKey ?? null
      if (named.orgId === null || key === null || !(await deps.organisationExists(named.orgId))) return { status: 200, body: { received: true, outcome: 'ignored_unknown_checkout' } }
      const outcome = await recordCheckoutClosed(await deps.contextFor(named.orgId), { checkoutKey: key, reason: 'expired' })
      return { status: 200, body: { received: true, outcome } }
    } catch {
      return { status: 503, body: { received: false, outcome: 'failed' } }
    }
  }
  if (!STRIPE_SUBSCRIPTION_EVENTS.includes(event.type)) return { status: 200, body: { received: true, outcome: 'ignored_event_type' } }
  if (event.subscriptionId === null) return { status: 200, body: { received: true, outcome: 'ignored_no_subscription' } }
  try {
    const subscription = await deps.billing.subscription(event.subscriptionId)
    /* Read as soon as Stripe answers: two deliveries may write in the other order than they fetched, and the later fetch is the newer state. */
    const observedAt = deps.now().toISOString()
    const named = orgIdFrom(event.orgId, subscription.orgId)
    const orgId = named.orgId ?? (await deps.records.orgOfCustomer(subscription.customerId))
    /* Not started from our checkout and no customer of ours, or an id that is not one of ours: recorded for the platform and acknowledged. */
    if (orgId === null || !(await deps.organisationExists(orgId))) {
      const reason = orgId === null ? (named.malformed ? 'malformed_organisation_id' : 'no_organisation') : 'unknown_organisation'
      const platform = await deps.platformContext()
      if (platform !== null) await recordUnmatchedBillingEvent(platform, { event, reason })
      else console.warn('[billing] Stripe event with no organisation of ours, and no platform organisation to record it on:', event.id)
      return { status: 200, body: { received: true, outcome: 'ignored_unknown_organisation' } }
    }
    const outcome = await recordBillingEvent(await deps.contextFor(orgId), { event, subscription, observedAt })
    return { status: 200, body: { received: true, outcome } }
  } catch {
    /* Our own failure or Stripe's: answer so the delivery is tried again. Nothing was recorded (the record and its event are one write). */
    return { status: 503, body: { received: false, outcome: 'failed' } }
  }
}
