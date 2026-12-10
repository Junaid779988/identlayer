import { describe, expect, it } from 'vitest'
import {
  aedFromMinorUnits,
  currentSubscription,
  overageToReport,
  reportedOverage,
  seatCheck,
  seatLimit,
  usageIdentifier,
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
