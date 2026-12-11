/**
 * Billing records and the rules read from them: which subscription is in
 * force, how many seats it gives, and how many verifications over the plan's
 * included number are still to be reported for the period.
 *
 * Records are append-only. A subscription record is a snapshot of the
 * subscription as the payment provider held it when we fetched it, keyed by
 * the provider's event id so a delivery seen twice is recorded once. A usage
 * record is one report of overage, keyed by the identifier sent with it.
 *
 * Pure functions, no network. The provider's shapes are mapped to these in
 * apps/compliance/src/server/gateways/billing-stripe.ts.
 */

/** Subscription statuses as the Stripe SDK types them (stripe 23.3.0, `Subscription.Status` in resources/Subscriptions.d.ts). */
export type BillingSubscriptionStatus = 'active' | 'canceled' | 'incomplete' | 'incomplete_expired' | 'past_due' | 'paused' | 'trialing' | 'unpaid'

/** Statuses under which the subscription's seats are in force. Our reading; open question 129. */
export const BILLING_LIVE_STATUSES: readonly BillingSubscriptionStatus[] = ['active', 'trialing', 'past_due']
/** Statuses that end a subscription: no seats remain. Our reading; open question 129. */
export const BILLING_ENDED_STATUSES: readonly BillingSubscriptionStatus[] = ['canceled', 'incomplete_expired', 'unpaid', 'paused']

export interface BillingRecordBase {
  id: string
  orgId: string
  /** The provider's event id (subscription records) or the usage identifier (usage records). Unique across all records. */
  sourceId: string
  customerId: string
  subscriptionId: string
  /** ISO 8601 UTC, set by the ledger. */
  recordedAt: string
}

export interface BillingSubscriptionRecord extends BillingRecordBase {
  kind: 'subscription'
  status: string
  /** The plan whose base price is on the subscription, or null when no configured price matches. */
  planId: string | null
  /** Seats bought: the quantity of the plan's base price. */
  quantity: number | null
  managedService: boolean
  periodStart: string | null
  periodEnd: string | null
  /**
   * ISO 8601 UTC time the snapshot was fetched from the provider. Two
   * deliveries can fetch in one order and write in the other; the snapshot
   * fetched last is the newer state, whatever order the rows were written in.
   */
  observedAt: string
}

export interface BillingUsageRecord extends BillingRecordBase {
  kind: 'usage_reported'
  periodStart: string
  periodEnd: string
  /** Verifications over the included number reported in this record. */
  value: number
}

/**
 * A checkout we opened, written before the provider is asked for it. It is
 * the lock on checkout: while one is open (until `expiresAt`) no other
 * checkout starts for the organisation, and the same one is offered again.
 * Its source id is the idempotency key sent with the request, so two clicks
 * at once write it once and the provider answers both with one session.
 */
export interface BillingCheckoutRecord {
  kind: 'checkout_started'
  id: string
  orgId: string
  /** The idempotency key sent to the provider. Unique across all records. */
  sourceId: string
  /** The customer on record when checkout started; null for a first checkout (the provider makes one). */
  customerId: string | null
  planId: string
  /** Seats asked for. Sent again unchanged, so a repeat is the same request. */
  quantity: number
  /** ISO 8601 UTC time the provider's checkout session closes. */
  expiresAt: string
  recordedAt: string
}

/**
 * A checkout that closed before it was paid: Stripe expired the session
 * (`checkout.session.expired`, `Event.Type` in stripe 23.3.0
 * esm/resources/Events.d.ts) or the owner cancelled it and we expired it
 * (`checkout.sessions.expire`: "A Checkout Session can be expired when it is
 * in one of these statuses: open", esm/resources/Checkout/Sessions.d.ts). It
 * ends the lock of the checkout whose key it names. Its source id is
 * `closed:<key>`, so the webhook and the owner's cancel record it once.
 */
export interface BillingCheckoutClosedRecord {
  kind: 'checkout_closed'
  id: string
  orgId: string
  sourceId: string
  /** The idempotency key of the checkout it closes (BillingCheckoutRecord.sourceId). */
  checkoutKey: string
  reason: 'expired' | 'cancelled'
  recordedAt: string
}

/**
 * A verified Stripe event that named no organisation of ours, kept on the
 * platform organisation's records so that a delivery seen twice is recorded
 * once (source id `unmatched:<event id>`) and the platform team can list them.
 * Nothing from the event body beyond its id, type and mode.
 */
export interface BillingUnmatchedRecord {
  kind: 'webhook_unmatched'
  id: string
  /** The platform organisation. */
  orgId: string
  sourceId: string
  eventId: string
  eventType: string
  livemode: boolean
  reason: 'no_organisation' | 'unknown_organisation' | 'malformed_organisation_id'
  recordedAt: string
}

export type BillingRecord = BillingSubscriptionRecord | BillingUsageRecord | BillingCheckoutRecord | BillingCheckoutClosedRecord | BillingUnmatchedRecord

export type NewBillingRecord =
  | Omit<BillingSubscriptionRecord, 'id' | 'recordedAt'>
  | Omit<BillingUsageRecord, 'id' | 'recordedAt'>
  | Omit<BillingCheckoutRecord, 'id' | 'recordedAt'>
  | Omit<BillingCheckoutClosedRecord, 'id' | 'recordedAt'>
  | Omit<BillingUnmatchedRecord, 'id' | 'recordedAt'>

/** The source id of the record that closes a checkout. */
export function checkoutClosedSourceId(checkoutKey: string): string {
  return `closed:${checkoutKey}`
}

/** The source id of an unmatched webhook event's record. */
export function unmatchedSourceId(eventId: string): string {
  return `unmatched:${eventId}`
}

/**
 * The subscription in force for an organisation: the latest snapshot of each
 * subscription (the one fetched last, by `observedAt`; written last on a
 * tie), then a live one if there is one (the most recently recorded),
 * otherwise the most recently recorded of any. Null when none is on record.
 * Records are taken in the order the ledger gives them (oldest first).
 */
export function currentSubscription(records: readonly BillingRecord[]): BillingSubscriptionRecord | null {
  const latest = new Map<string, { record: BillingSubscriptionRecord; order: number }>()
  records.forEach((record, order) => {
    if (record.kind !== 'subscription') return
    const held = latest.get(record.subscriptionId)
    if (held === undefined || record.observedAt >= held.record.observedAt) latest.set(record.subscriptionId, { record, order })
  })
  const all = [...latest.values()].sort((a, b) => a.order - b.order).map((entry) => entry.record)
  const live = all.filter((record) => isLive(record.status))
  return live.at(-1) ?? all.at(-1) ?? null
}

export function isLive(status: string): boolean {
  return (BILLING_LIVE_STATUSES as readonly string[]).includes(status)
}

export function hasEnded(status: string): boolean {
  return (BILLING_ENDED_STATUSES as readonly string[]).includes(status)
}

/** Whether a client is on a plan that includes the managed service, as far as the record says. */
export type ManagedServicePlan = 'managed' | 'self_serve' | 'unknown'

/**
 * Copy pass (11 December 2026): which kind of plan a client brokerage is on,
 * read the way the billing page reads the plan (billingAccount.ts
 * `billingOverview`): a live subscription's own flag (`managedService`, set
 * from the plan whose price is on it), otherwise the plan chosen at setup
 * (`setupPlanManaged`, the configured plan's `managedService`, null when no
 * plan or an unknown one is recorded). An ended or unfinished subscription
 * does not say what the client is on now, so the setup plan is read instead.
 * The platform team is warned, never blocked, when it names a desk officer
 * for a client on a self-serve plan: the plan is a commercial fact, and who
 * is named is a person's decision (/admin/desks).
 */
export function managedServicePlan(input: { subscription: BillingSubscriptionRecord | null; setupPlanManaged: boolean | null }): ManagedServicePlan {
  const { subscription, setupPlanManaged } = input
  if (subscription !== null && isLive(subscription.status)) return subscription.managedService ? 'managed' : 'self_serve'
  if (setupPlanManaged === null) return 'unknown'
  return setupPlanManaged ? 'managed' : 'self_serve'
}

/**
 * How many people the subscription allows. Null means no limit is enforced:
 * no subscription on record, or one that has not finished starting
 * (`incomplete`). An ended subscription allows nobody new (0). A live one
 * allows its quantity; a live one with no quantity enforces nothing.
 */
export function seatLimit(subscription: BillingSubscriptionRecord | null): number | null {
  if (subscription === null) return null
  if (hasEnded(subscription.status)) return 0
  if (!isLive(subscription.status)) return null
  return subscription.quantity
}

export interface SeatCheck {
  limit: number | null
  used: number
  /** True when one more person may be invited. */
  available: boolean
}

/** Whether one more person fits. `used` is the people the organisation has now. */
export function seatCheck(subscription: BillingSubscriptionRecord | null, used: number): SeatCheck {
  const limit = seatLimit(subscription)
  return { limit, used, available: limit === null || used < limit }
}

/** Overage already reported for one subscription period. */
export function reportedOverage(records: readonly BillingRecord[], subscriptionId: string, periodStart: string): number {
  return records
    .filter((record): record is BillingUsageRecord => record.kind === 'usage_reported' && record.subscriptionId === subscriptionId && record.periodStart === periodStart)
    .reduce((sum, record) => sum + record.value, 0)
}

/**
 * Overage still to report: verifications in the period over the included
 * number, less what was reported already. Never negative. Null when the plan
 * has no included number set: nothing is computed from a number nobody set.
 */
export function overageToReport(input: { verifications: number; included: number | null; alreadyReported: number }): number | null {
  if (input.included === null) return null
  return Math.max(0, Math.max(0, input.verifications - input.included) - input.alreadyReported)
}

/**
 * The identifier sent with an overage report: the organisation, the
 * subscription, the period and the overage already on record before this
 * report. Two runs at once compute the same identifier, so only one report is
 * written; a report sent again carries the identifier it was written with, so
 * Stripe does not count it twice (Stripe dedupes meter events on
 * `identifier`, `Billing.MeterEventCreateParams.identifier` in the SDK types).
 */
export function usageIdentifier(orgId: string, subscriptionId: string, periodStart: string, reportedBefore: number): string {
  return `il-usage-${orgId}-${subscriptionId}-${String(Date.parse(periodStart) / 1000)}-${String(reportedBefore)}`
}

/** Currencies the provider bills in units of a hundredth (AED among them). Open question 130 for any other. */
const TWO_DECIMAL = new Set(['aed'])

/** An amount in the provider's smallest unit as AED, or null for another currency: no conversion is invented. */
export function aedFromMinorUnits(amount: number | null, currency: string | null): number | null {
  if (amount === null || currency === null || !TWO_DECIMAL.has(currency.toLowerCase())) return null
  return amount / 100
}

/* Checkout lock ------------------------------------------------------------ */

/**
 * How long a checkout stays open. Stripe allows a Checkout Session to close
 * "anywhere from 30 minutes to 24 hours after Checkout Session creation"
 * (`Checkout.SessionCreateParams.expires_at`, stripe 23.3.0
 * esm/resources/Checkout/Sessions.d.ts). Creation is when Stripe gets the
 * request, after we read the clock, and a request resent with the same key
 * (the first may never have arrived) is created later still, so exactly 30
 * minutes would be refused. We ask for 30 plus CHECKOUT_RESEND_MARGIN_MS (our
 * number): a resend within that margin still clears Stripe's minimum. The
 * lock lasts exactly as long as the session.
 */
export const CHECKOUT_RESEND_MARGIN_MS = 10 * 60 * 1000
export const CHECKOUT_OPEN_MS = 30 * 60 * 1000 + CHECKOUT_RESEND_MARGIN_MS

/** The checkout still open at `now`, the latest one, or null. A checkout with a `checkout_closed` record is not open. */
export function openCheckout(records: readonly BillingRecord[], now: Date): BillingCheckoutRecord | null {
  const latest = records.filter((record): record is BillingCheckoutRecord => record.kind === 'checkout_started').at(-1)
  if (latest === undefined) return null
  if (records.some((record) => record.kind === 'checkout_closed' && record.checkoutKey === latest.sourceId)) return null
  return Date.parse(latest.expiresAt) > now.getTime() ? latest : null
}

/**
 * Whether a subscription is still being paid for the first time: `incomplete`
 * ("a subscription moves into `incomplete` if the initial payment attempt
 * fails ... If the first invoice is not paid within 23 hours, the
 * subscription transitions to `incomplete_expired`", `Subscription.status`,
 * stripe 23.3.0 esm/resources/Subscriptions.d.ts). While it is, no other
 * checkout starts: paying it makes it active, and a second checkout would
 * start a second subscription. The lock ends when Stripe reports it active or
 * `incomplete_expired`.
 */
export function paymentPending(subscription: BillingSubscriptionRecord | null): boolean {
  return subscription !== null && subscription.status === 'incomplete'
}

/** Unmatched webhook events on record, newest first. */
export function unmatchedEvents(records: readonly BillingRecord[]): BillingUnmatchedRecord[] {
  return records.filter((record): record is BillingUnmatchedRecord => record.kind === 'webhook_unmatched').reverse()
}

/**
 * The idempotency key of the next checkout: the organisation and how many
 * checkouts it has on record. Two clicks at once compute the same key, so
 * only one record is written and the provider replays one answer to both.
 * No personal data.
 */
export function checkoutKey(orgId: string, records: readonly BillingRecord[]): string {
  return `il-checkout-${orgId}-${String(records.filter((record) => record.kind === 'checkout_started').length)}`
}

/* Overage: the tail of a period that has ended ------------------------------ */

/**
 * How far back a meter event may be dated: "within the past 35 calendar
 * days" (`Billing.MeterEventCreateParams.timestamp`, stripe 23.3.0
 * esm/resources/Billing/MeterEvents.d.ts).
 */
export const METER_EVENT_MAX_AGE_MS = 35 * 86_400_000

export interface BillingPeriod {
  subscriptionId: string
  customerId: string
  planId: string | null
  periodStart: string
  periodEnd: string
}

/** The time a late report for a period is dated: one second before it ends, so it counts in that period. */
export function lateReportTime(periodEnd: string): Date {
  return new Date(Date.parse(periodEnd) - 1000)
}

/**
 * Periods that have ended and whose tail can still be reported: the
 * subscription was live in them (some snapshot of that period is live), they
 * ended at or before `now`, and a meter event dated inside them is still
 * within the provider's limit. The plan and customer are the latest live
 * snapshot's for that period. Oldest first.
 */
export function closedPeriods(records: readonly BillingRecord[], now: Date): BillingPeriod[] {
  const periods = new Map<string, { period: BillingPeriod; observedAt: string }>()
  for (const record of records) {
    if (record.kind !== 'subscription' || !isLive(record.status) || record.periodStart === null || record.periodEnd === null) continue
    const key = `${record.subscriptionId} ${record.periodStart}`
    const held = periods.get(key)
    if (held !== undefined && held.observedAt > record.observedAt) continue
    periods.set(key, {
      observedAt: record.observedAt,
      period: { subscriptionId: record.subscriptionId, customerId: record.customerId, planId: record.planId, periodStart: record.periodStart, periodEnd: record.periodEnd },
    })
  }
  return [...periods.values()]
    .map((entry) => entry.period)
    .filter((period) => Date.parse(period.periodEnd) <= now.getTime() && now.getTime() - lateReportTime(period.periodEnd).getTime() < METER_EVENT_MAX_AGE_MS)
    .sort((a, b) => (a.periodEnd < b.periodEnd ? -1 : a.periodEnd > b.periodEnd ? 1 : 0))
}
