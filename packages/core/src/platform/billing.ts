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

export type BillingRecord = BillingSubscriptionRecord | BillingUsageRecord

export type NewBillingRecord = Omit<BillingSubscriptionRecord, 'id' | 'recordedAt'> | Omit<BillingUsageRecord, 'id' | 'recordedAt'>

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
