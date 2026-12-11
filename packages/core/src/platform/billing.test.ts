import { describe, expect, it } from 'vitest'
import {
  aedFromMinorUnits,
  currentSubscription,
  managedServicePlan,
  overageToReport,
  reportedOverage,
  seatCheck,
  seatLimit,
  usageIdentifier,
  CHECKOUT_OPEN_MS,
  checkoutKey,
  closedPeriods,
  lateReportTime,
  METER_EVENT_MAX_AGE_MS,
  openCheckout,
  checkoutClosedSourceId,
  paymentPending,
  unmatchedEvents,
  unmatchedSourceId,
  type BillingCheckoutRecord,
  type BillingRecord,
  type BillingSubscriptionRecord,
} from './billing'

const sub = (over: Partial<BillingSubscriptionRecord> = {}): BillingSubscriptionRecord => ({
  kind: 'subscription',
  id: 'r1',
  orgId: 'org',
  sourceId: 'evt_1',
  customerId: 'cus_1',
  subscriptionId: 'sub_1',
  status: 'active',
  planId: 'brokerage',
  quantity: 3,
  managedService: false,
  periodStart: '2026-12-01T00:00:00.000Z',
  periodEnd: '2027-01-01T00:00:00.000Z',
  observedAt: '2026-12-01T00:00:00.000Z',
  recordedAt: '2026-12-01T00:00:00.000Z',
  ...over,
})

describe('currentSubscription', () => {
  it('is null with nothing on record', () => {
    expect(currentSubscription([])).toBeNull()
  })

  it('takes the latest snapshot of a subscription', () => {
    const records: BillingRecord[] = [sub({ sourceId: 'evt_1', quantity: 3 }), sub({ id: 'r2', sourceId: 'evt_2', quantity: 5 })]
    expect(currentSubscription(records)?.quantity).toBe(5)
  })

  it('takes the snapshot fetched last, not the one written last, so a slow write cannot bring back an older state', () => {
    const records: BillingRecord[] = [
      sub({ sourceId: 'evt_new', status: 'canceled', observedAt: '2026-12-05T10:00:02.000Z' }),
      sub({ id: 'r2', sourceId: 'evt_old', status: 'active', observedAt: '2026-12-05T10:00:01.000Z' }),
    ]
    expect(currentSubscription(records)?.status).toBe('canceled')
  })

  it('prefers a live subscription over a later ended one', () => {
    const records: BillingRecord[] = [sub({ subscriptionId: 'sub_new', sourceId: 'evt_a' }), sub({ id: 'r2', subscriptionId: 'sub_old', sourceId: 'evt_b', status: 'canceled' })]
    expect(currentSubscription(records)?.subscriptionId).toBe('sub_new')
  })

  it('falls back to the latest ended one when none is live', () => {
    const records: BillingRecord[] = [sub({ status: 'canceled' })]
    expect(currentSubscription(records)?.status).toBe('canceled')
  })

  it('ignores usage records', () => {
    const usage: BillingRecord = { kind: 'usage_reported', id: 'u', orgId: 'org', sourceId: 'x', customerId: 'cus_1', subscriptionId: 'sub_9', periodStart: 'a', periodEnd: 'b', value: 2, recordedAt: 'c' }
    expect(currentSubscription([usage])).toBeNull()
  })
})

describe('seats', () => {
  it('enforces nothing without a subscription or while one is starting', () => {
    expect(seatLimit(null)).toBeNull()
    expect(seatLimit(sub({ status: 'incomplete' }))).toBeNull()
    expect(seatCheck(null, 99).available).toBe(true)
  })

  it('gives the quantity of a live subscription', () => {
    for (const status of ['active', 'trialing', 'past_due']) expect(seatLimit(sub({ status, quantity: 4 }))).toBe(4)
  })

  it('gives no seats once a subscription has ended', () => {
    for (const status of ['canceled', 'unpaid', 'incomplete_expired', 'paused']) expect(seatLimit(sub({ status }))).toBe(0)
  })

  it('allows one more only below the limit', () => {
    expect(seatCheck(sub({ quantity: 3 }), 2)).toEqual({ limit: 3, used: 2, available: true })
    expect(seatCheck(sub({ quantity: 3 }), 3).available).toBe(false)
  })
})

describe('overage', () => {
  it('computes nothing when the included number is not set', () => {
    expect(overageToReport({ verifications: 50, included: null, alreadyReported: 0 })).toBeNull()
  })

  it('reports what is over the included number, less what was reported', () => {
    expect(overageToReport({ verifications: 12, included: 10, alreadyReported: 0 })).toBe(2)
    expect(overageToReport({ verifications: 12, included: 10, alreadyReported: 2 })).toBe(0)
    expect(overageToReport({ verifications: 5, included: 10, alreadyReported: 0 })).toBe(0)
  })

  it('sums what was reported for one period of one subscription', () => {
    const base = { kind: 'usage_reported' as const, orgId: 'org', customerId: 'cus', periodEnd: 'e', recordedAt: 'r' }
    const records: BillingRecord[] = [
      { ...base, id: '1', sourceId: 'a', subscriptionId: 'sub_1', periodStart: 'p1', value: 2 },
      { ...base, id: '2', sourceId: 'b', subscriptionId: 'sub_1', periodStart: 'p1', value: 3 },
      { ...base, id: '3', sourceId: 'c', subscriptionId: 'sub_1', periodStart: 'p0', value: 7 },
      { ...base, id: '4', sourceId: 'd', subscriptionId: 'sub_2', periodStart: 'p1', value: 9 },
    ]
    expect(reportedOverage(records, 'sub_1', 'p1')).toBe(5)
  })

  it('names a report by organisation, subscription, period and running total', () => {
    const one = usageIdentifier('org', 'sub_1', '2026-12-01T00:00:00.000Z', 3)
    expect(one).toBe(usageIdentifier('org', 'sub_1', '2026-12-01T00:00:00.000Z', 3))
    expect(one).not.toBe(usageIdentifier('org', 'sub_1', '2026-12-01T00:00:00.000Z', 4))
  })
})

describe('amounts', () => {
  it('reads AED from hundredths and nothing else', () => {
    expect(aedFromMinorUnits(12_345, 'aed')).toBe(123.45)
    expect(aedFromMinorUnits(12_345, 'usd')).toBeNull()
    expect(aedFromMinorUnits(null, 'aed')).toBeNull()
  })
})

describe('the checkout lock', () => {
  const checkout = (over: Partial<BillingCheckoutRecord> = {}): BillingCheckoutRecord => ({
    kind: 'checkout_started',
    id: 'c1',
    orgId: 'org',
    sourceId: 'il-checkout-org-0',
    customerId: null,
    planId: 'brokerage',
    quantity: 2,
    expiresAt: '2026-12-10T10:30:00.000Z',
    recordedAt: '2026-12-10T10:00:00.000Z',
    ...over,
  })

  it('holds while the latest checkout is open, and lets go when it closes', () => {
    const records: BillingRecord[] = [sub(), checkout()]
    expect(openCheckout(records, new Date('2026-12-10T10:29:59.000Z'))?.sourceId).toBe('il-checkout-org-0')
    expect(openCheckout(records, new Date('2026-12-10T10:30:00.000Z'))).toBeNull()
    expect(openCheckout([sub()], new Date('2026-12-10T10:00:00.000Z'))).toBeNull()
  })

  it('numbers keys by the checkouts on record, so two clicks at once compute the same one', () => {
    expect(checkoutKey('org', [sub()])).toBe('il-checkout-org-0')
    expect(checkoutKey('org', [sub(), checkout()])).toBe('il-checkout-org-1')
    expect(CHECKOUT_OPEN_MS).toBe(40 * 60 * 1000)
  })

  it('lets go of a checkout that Stripe expired or the owner cancelled, and only that one', () => {
    const at = new Date('2026-12-10T10:05:00.000Z')
    const closed = (key: string) => ({ kind: 'checkout_closed' as const, id: 'x', orgId: 'org', sourceId: checkoutClosedSourceId(key), checkoutKey: key, reason: 'expired' as const, recordedAt: at.toISOString() })
    expect(openCheckout([checkout(), closed('il-checkout-org-0')], at)).toBeNull()
    expect(openCheckout([checkout(), closed('il-checkout-org-9')], at)?.sourceId).toBe('il-checkout-org-0')
    /* A newer checkout after a closed one holds again. */
    expect(openCheckout([checkout(), closed('il-checkout-org-0'), checkout({ id: 'c2', sourceId: 'il-checkout-org-1' })], at)?.sourceId).toBe('il-checkout-org-1')
    expect(checkoutClosedSourceId('k')).toBe('closed:k')
  })

  it('counts an incomplete subscription as a payment still pending, and nothing else', () => {
    expect(paymentPending(sub({ status: 'incomplete' }))).toBe(true)
    for (const status of ['active', 'incomplete_expired', 'canceled', 'past_due']) expect(paymentPending(sub({ status }))).toBe(false)
    expect(paymentPending(null)).toBe(false)
  })

  it('lists unmatched webhook events newest first', () => {
    const unmatched = (eventId: string) => ({ kind: 'webhook_unmatched' as const, id: eventId, orgId: 'platform', sourceId: unmatchedSourceId(eventId), eventId, eventType: 'customer.subscription.updated', livemode: false, reason: 'no_organisation' as const, recordedAt: '2026-12-10T10:00:00.000Z' })
    expect(unmatchedEvents([unmatched('evt_1'), sub(), unmatched('evt_2')]).map((row) => row.eventId)).toEqual(['evt_2', 'evt_1'])
    expect(unmatchedSourceId('evt_1')).toBe('unmatched:evt_1')
  })
})

describe('closed periods', () => {
  it('lists ended periods the subscription was live in, while a meter event may still be dated inside them', () => {
    const records: BillingRecord[] = [
      sub({ sourceId: 'e1', periodStart: '2026-10-01T00:00:00.000Z', periodEnd: '2026-11-01T00:00:00.000Z', observedAt: '2026-10-01T00:00:00.000Z' }),
      sub({ sourceId: 'e2', periodStart: '2026-11-01T00:00:00.000Z', periodEnd: '2026-12-01T00:00:00.000Z', observedAt: '2026-11-01T00:00:00.000Z', planId: 'brokerage' }),
      sub({ sourceId: 'e3', periodStart: '2026-11-01T00:00:00.000Z', periodEnd: '2026-12-01T00:00:00.000Z', observedAt: '2026-11-15T00:00:00.000Z', planId: 'brokerage_managed' }),
      sub({ sourceId: 'e4', periodStart: '2026-12-01T00:00:00.000Z', periodEnd: '2027-01-01T00:00:00.000Z', observedAt: '2026-12-01T00:00:00.000Z' }),
      sub({ sourceId: 'e5', subscriptionId: 'sub_2', status: 'incomplete', periodStart: '2026-11-01T00:00:00.000Z', periodEnd: '2026-12-01T00:00:00.000Z' }),
    ]
    const now = new Date('2026-12-02T00:00:00.000Z')
    expect(closedPeriods(records, now)).toEqual([
      { subscriptionId: 'sub_1', customerId: 'cus_1', planId: 'brokerage', periodStart: '2026-10-01T00:00:00.000Z', periodEnd: '2026-11-01T00:00:00.000Z' },
      { subscriptionId: 'sub_1', customerId: 'cus_1', planId: 'brokerage_managed', periodStart: '2026-11-01T00:00:00.000Z', periodEnd: '2026-12-01T00:00:00.000Z' },
    ])
    /* October's tail is dated 31 October 23:59:59: inside 35 days until 5 December 23:59:59. */
    expect(closedPeriods(records.slice(0, 1), new Date('2026-12-05T00:00:00.000Z'))).toHaveLength(1)
    expect(closedPeriods(records.slice(0, 1), new Date('2026-12-06T00:00:01.000Z'))).toHaveLength(0)
    expect(lateReportTime('2026-12-01T00:00:00.000Z').toISOString()).toBe('2026-11-30T23:59:59.000Z')
    expect(METER_EVENT_MAX_AGE_MS).toBe(35 * 86_400_000)
  })
})

describe('managedServicePlan (copy pass)', () => {
  it('reads a live subscription by its own flag, whatever plan was chosen at setup', () => {
    expect(managedServicePlan({ subscription: sub({ managedService: true }), setupPlanManaged: false })).toBe('managed')
    expect(managedServicePlan({ subscription: sub({ managedService: false }), setupPlanManaged: true })).toBe('self_serve')
    expect(managedServicePlan({ subscription: sub({ status: 'past_due', managedService: true }), setupPlanManaged: null })).toBe('managed')
  })

  it('reads the plan chosen at setup when no subscription is live', () => {
    expect(managedServicePlan({ subscription: null, setupPlanManaged: true })).toBe('managed')
    expect(managedServicePlan({ subscription: null, setupPlanManaged: false })).toBe('self_serve')
    expect(managedServicePlan({ subscription: sub({ status: 'canceled', managedService: true }), setupPlanManaged: false })).toBe('self_serve')
    expect(managedServicePlan({ subscription: sub({ status: 'incomplete', managedService: true }), setupPlanManaged: false })).toBe('self_serve')
  })

  it('says unknown when neither a live subscription nor a known setup plan is on record', () => {
    expect(managedServicePlan({ subscription: null, setupPlanManaged: null })).toBe('unknown')
    expect(managedServicePlan({ subscription: sub({ status: 'canceled' }), setupPlanManaged: null })).toBe('unknown')
  })
})
