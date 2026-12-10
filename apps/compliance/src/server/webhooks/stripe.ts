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
 * Answers: 503 while billing or the webhook secret is not configured, and for
 * any failure of our own, so Stripe tries again; 400 for a body whose
 * signature does not verify; 200 for everything handled or deliberately
 * ignored. Nothing from the body is logged. Retry behaviour is from the SDK's
 * notes and open question 128 asks for a check against Stripe's webhook page.
 */
import type { BillingGateway, BillingRecords } from '../gateways/types'
import { BillingSignatureError, NotConfiguredError } from '../gateways/types'
import { recordBillingEvent, type Ctx } from '../usecases'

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

export interface StripeWebhookDeps {
  billing: Pick<BillingGateway, 'mode' | 'readWebhook' | 'subscription'>
  records: Pick<BillingRecords, 'orgOfCustomer'>
  /** Whether an organisation with this id exists. */
  organisationExists(orgId: string): Promise<boolean>
  /** A system context inside one organisation. */
  contextFor(orgId: string): Promise<Ctx>
  /** The clock read when a snapshot comes back from Stripe (its `observedAt`). */
  now(): Date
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
  if (!STRIPE_SUBSCRIPTION_EVENTS.includes(event.type)) return { status: 200, body: { received: true, outcome: 'ignored_event_type' } }
  if (event.subscriptionId === null) return { status: 200, body: { received: true, outcome: 'ignored_no_subscription' } }
  try {
    const subscription = await deps.billing.subscription(event.subscriptionId)
    /* Read as soon as Stripe answers: two deliveries may write in the other order than they fetched, and the later fetch is the newer state. */
    const observedAt = deps.now().toISOString()
    const orgId = event.orgId ?? subscription.orgId ?? (await deps.records.orgOfCustomer(subscription.customerId))
    /* Not started from our checkout and no customer of ours: nothing to record it against. */
    if (orgId === null || !(await deps.organisationExists(orgId))) return { status: 200, body: { received: true, outcome: 'ignored_unknown_organisation' } }
    const outcome = await recordBillingEvent(await deps.contextFor(orgId), { event, subscription, observedAt })
    return { status: 200, body: { received: true, outcome } }
  } catch {
    /* Our own failure or Stripe's: answer so the delivery is tried again. Nothing was recorded (the record and its event are one write). */
    return { status: 503, body: { received: false, outcome: 'failed' } }
  }
}
