import { describe, expect, it } from 'vitest'
import { aeRealEstate } from '../sectors/ae-real-estate'
import { aeAuditors } from '../sectors/ae-auditors'
import { DEMO_COUNTRY_LIST, deal, payment } from './fixtures'
import { evaluateTriggers, formatAed } from './triggers'
import type { PaymentInput } from './types'

const pack = aeRealEstate
const cash = (amountAed: number, overrides: Partial<PaymentInput> = {}): PaymentInput =>
  payment({ method: 'cash', amountAed, ...overrides })
const ids = (result: ReturnType<typeof evaluateTriggers>): string[] => result.fired.map((fired) => fired.triggerId)

describe('REAR cash trigger', () => {
  it('does not fire at AED 54,999', () => {
    expect(ids(evaluateTriggers(deal(), [cash(54_999)], pack))).toEqual([])
  })

  it('does not fire at AED 54,999.99', () => {
    expect(ids(evaluateTriggers(deal(), [cash(54_999.99)], pack))).toEqual([])
  })

  it('fires at exactly AED 55,000', () => {
    expect(ids(evaluateTriggers(deal(), [cash(55_000)], pack))).toEqual(['rear.cash'])
  })

  it('fires at AED 60,000 in one payment', () => {
    const paid = cash(60_000)
    const result = evaluateTriggers(deal(), [paid], pack)
    expect(ids(result)).toEqual(['rear.cash'])
    expect(result.fired[0]?.reportType).toBe('REAR')
    expect(result.fired[0]?.paymentIds).toEqual([paid.id])
  })

  it('adds up AED 30,000 and AED 25,000 on the same deal', () => {
    const first = cash(30_000, { paidOn: '2026-01-05' })
    const second = cash(25_000, { paidOn: '2026-11-20' })
    const result = evaluateTriggers(deal(), [first, payment({ amountAed: 500_000 }), second], pack)
    expect(ids(result)).toEqual(['rear.cash'])
    const fired = result.fired[0]!
    expect(fired.paymentIds).toEqual([first.id, second.id])
    expect(fired.explanation).toContain('AED 55,000')
    expect(fired.explanation).toContain('2 cash payments')
    expect(fired.explanation).toContain('does not define how payments are linked')
    expect(fired.explanation).toContain('no time window')
    expect(fired.gaps.map((gap) => gap.openQuestion)).toEqual(expect.arrayContaining([3, 4]))
  })

  it('adds up many small payments with no time window', () => {
    const payments = Array.from({ length: 11 }, (_, index) => cash(5_000, { paidOn: `20${15 + index}-01-01` }))
    expect(ids(evaluateTriggers(deal(), payments, pack))).toEqual(['rear.cash'])
  })

  it('does not add cents wrongly', () => {
    const payments = Array.from({ length: 10 }, () => cash(5_499.99))
    expect(ids(evaluateTriggers(deal(), payments, pack))).toEqual([])
    expect(ids(evaluateTriggers(deal(), [...payments, cash(0.1)], pack))).toEqual(['rear.cash'])
  })

  it('does not count cash paid on another deal', () => {
    const result = evaluateTriggers(deal(), [cash(30_000), cash(25_000, { dealId: 'deal-2' })], pack)
    expect(ids(result)).toEqual([])
  })

  it('does not count payments that are not cash', () => {
    expect(ids(evaluateTriggers(deal(), [payment({ method: 'cheque', amountAed: 900_000 }), cash(10_000)], pack))).toEqual([])
  })

  it('has no deadline, and says so with a gap', () => {
    const fired = evaluateTriggers(deal(), [cash(60_000)], pack).fired[0]!
    expect(fired.deadline).toBeNull()
    expect(fired.dueOn).toBeNull()
    expect(fired.deadlineConfirmed).toBe(false)
    expect(fired.gaps.find((gap) => gap.openQuestion === 4)?.text).toContain('Deadline not confirmed')
    expect(fired.source).toMatchObject({ kind: 'guidance', requirementId: 'CR-004' })
  })

  it('applies to a purchase as well as a sale', () => {
    expect(ids(evaluateTriggers(deal({ type: 'purchase' }), [cash(60_000)], pack))).toEqual(['rear.cash'])
  })

  it('notes the other reading of "the amount" when cash is below the threshold', () => {
    const result = evaluateTriggers(deal(), [cash(10_000)], pack)
    expect(result.fired).toEqual([])
    expect(result.gaps.map((gap) => gap.code)).toContain('cash_amount_reading')
  })
})

describe('REAR virtual asset triggers', () => {
  it('fires on a virtual asset payment of any amount', () => {
    const paid = payment({ method: 'virtual_asset', amountAed: 1 })
    const result = evaluateTriggers(deal(), [paid], pack)
    expect(ids(result)).toEqual(['rear.virtual_asset_payment'])
    expect(result.fired[0]?.paymentIds).toEqual([paid.id])
    expect(result.fired[0]?.explanation).toContain('no minimum')
    expect(result.fired[0]?.source).toMatchObject({ requirementId: 'CR-008' })
  })

  it('fires when funds were converted from a virtual asset', () => {
    const paid = payment({ amountAed: 10, virtualAssetConversion: 'from_virtual_asset' })
    const result = evaluateTriggers(deal(), [paid], pack)
    expect(ids(result)).toEqual(['rear.virtual_asset_conversion'])
    expect(result.fired[0]?.explanation).toContain('converted from a virtual asset')
    expect(result.fired[0]?.source).toMatchObject({ requirementId: 'RE-114' })
  })

  it('fires when funds were converted to a virtual asset', () => {
    const paid = payment({ amountAed: 10, virtualAssetConversion: 'to_virtual_asset' })
    const result = evaluateTriggers(deal(), [paid], pack)
    expect(ids(result)).toEqual(['rear.virtual_asset_conversion'])
    expect(result.fired[0]?.explanation).toContain('converted to a virtual asset')
  })

  it('does not fire when the conversion is "none"', () => {
    expect(ids(evaluateTriggers(deal(), [payment({ virtualAssetConversion: 'none' })], pack))).toEqual([])
  })

  it('fires all three REAR triggers together when each applies', () => {
    const result = evaluateTriggers(
      deal(),
      [cash(55_000), payment({ method: 'virtual_asset' }), payment({ virtualAssetConversion: 'to_virtual_asset' })],
      pack,
    )
    expect(ids(result)).toEqual(['rear.cash', 'rear.virtual_asset_payment', 'rear.virtual_asset_conversion'])
  })
})

describe('tenure', () => {
  const everything = (): PaymentInput[] => [
    cash(60_000),
    payment({ method: 'virtual_asset' }),
    payment({ virtualAssetConversion: 'from_virtual_asset' }),
  ]

  it('does not fire on leasehold', () => {
    const result = evaluateTriggers(deal({ tenure: 'leasehold' }), everything(), pack)
    expect(result.fired).toEqual([])
  })

  it('does not fire on other tenure', () => {
    expect(evaluateTriggers(deal({ tenure: 'other' }), everything(), pack).fired).toEqual([])
  })

  it('treats unknown tenure as freehold and reports a gap', () => {
    const result = evaluateTriggers(deal({ tenure: 'unknown' }), everything(), pack)
    expect(ids(result)).toEqual(['rear.cash', 'rear.virtual_asset_payment', 'rear.virtual_asset_conversion'])
    for (const fired of result.fired) {
      const gap = fired.gaps.find((candidate) => candidate.code === 'tenure_unknown')
      expect(gap?.text).toContain('treated as freehold')
    }
  })

  it('reports no tenure gap on freehold', () => {
    const result = evaluateTriggers(deal(), [cash(60_000)], pack)
    expect(result.fired[0]?.gaps.some((gap) => gap.code === 'tenure_unknown')).toBe(false)
  })
})

describe('high-risk country trigger', () => {
  it('returns a gap when no country list is supplied', () => {
    const result = evaluateTriggers(deal(), [payment({ originCountry: 'XX' })], pack)
    expect(result.fired).toEqual([])
    expect(result.gaps).toEqual([expect.objectContaining({ code: 'high_risk_country_list_missing', openQuestion: 12 })])
  })

  it('fires on a payment from a listed country, with the list named', () => {
    const paid = payment({ originCountry: 'xx' })
    const result = evaluateTriggers(deal({ tenure: 'leasehold' }), [paid], pack, { highRiskCountries: DEMO_COUNTRY_LIST })
    expect(ids(result)).toEqual(['hrc.high_risk_country'])
    const fired = result.fired[0]!
    expect(fired.reportType).toBe('HRC')
    expect(fired.paymentIds).toEqual([paid.id])
    expect(fired.deadline).toBeNull()
    expect(fired.explanation).toContain('Demo list for tests dated 2026-12-01')
    expect(fired.explanation).toContain('three working days')
    expect(result.gaps).toEqual([])
  })

  it('fires on a party linked to a listed country', () => {
    const result = evaluateTriggers(deal(), [payment()], pack, {
      highRiskCountries: DEMO_COUNTRY_LIST,
      parties: [{ id: 'buyer', nationalityCountry: 'ZZ' }],
    })
    expect(ids(result)).toEqual(['hrc.high_risk_country'])
    expect(result.fired[0]?.paymentIds).toEqual([])
  })

  it('does not fire when nothing is on the list', () => {
    const result = evaluateTriggers(deal(), [payment({ originCountry: 'AE' })], pack, {
      highRiskCountries: DEMO_COUNTRY_LIST,
      parties: [{ id: 'buyer', residenceCountry: 'AE' }],
    })
    expect(result.fired).toEqual([])
  })
})

describe('what the engine never does', () => {
  it('never raises a suspicion or sanctions report from deal data', () => {
    const result = evaluateTriggers(
      deal(),
      [cash(5_000_000), payment({ method: 'virtual_asset', anonymityEnhanced: true, thirdPartyPayer: true, originCountry: 'XX' })],
      pack,
      { highRiskCountries: DEMO_COUNTRY_LIST },
    )
    const types = result.fired.map((fired) => fired.reportType)
    for (const type of ['STR', 'SAR', 'CNMR', 'PNMR']) expect(types).not.toContain(type)
  })

  it('refuses a pack that is not built', () => {
    // Every pack is built since 9 December 2026, so the test marks a copy as not built.
    expect(() => evaluateTriggers(deal(), [cash(60_000)], { ...aeAuditors, status: 'not_built' })).toThrow('not built')
  })

  it('does not change its inputs', () => {
    const payments = [cash(30_000), cash(25_000)]
    const snapshot = JSON.stringify(payments)
    evaluateTriggers(deal(), payments, pack)
    expect(JSON.stringify(payments)).toBe(snapshot)
  })
})

describe('formatAed', () => {
  it('formats amounts', () => {
    expect(formatAed(55000)).toBe('AED 55,000')
    expect(formatAed(1234567.5)).toBe('AED 1,234,567.50')
  })
})
