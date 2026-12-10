import { describe, expect, it } from 'vitest'
import { aeRealEstate } from '../sectors/ae-real-estate'
import { getSectorPack } from '../sectors'
import { comparePaymentMethods, expectsEveryMethod, normalisePaymentMethods, PAYMENT_METHODS } from './payment-methods'

describe('expected and recorded payment methods', () => {
  it('the real estate pack carries the rule, citing RE-076 with RE-031 behind it', () => {
    expect(aeRealEstate.paymentMonitoring?.source).toMatchObject({ kind: 'guidance', requirementId: 'RE-076' })
    expect(aeRealEstate.paymentMonitoring?.supportingSources).toMatchObject([{ kind: 'guidance', requirementId: 'RE-031' }])
  })

  it('compares nothing where the pack has no rule', () => {
    for (const id of ['ae.dpms', 'ae.csp', 'ae.auditors'] as const) {
      const pack = getSectorPack(id)
      expect(pack.paymentMonitoring).toBeUndefined()
      expect(comparePaymentMethods(pack, ['cash'], [{ method: 'virtual_asset', amountAed: 1 }])).toEqual({ state: 'no_rule' })
    }
  })

  it('says when nothing was expected, or nothing paid yet', () => {
    expect(comparePaymentMethods(aeRealEstate, undefined, [{ method: 'cash', amountAed: 1 }]).state).toBe('no_expectation')
    expect(comparePaymentMethods(aeRealEstate, [], []).state).toBe('no_expectation')
    expect(comparePaymentMethods(aeRealEstate, ['mortgage'], []).state).toBe('no_payments')
  })

  it('names each method recorded that was not expected, with its count and total', () => {
    const result = comparePaymentMethods(aeRealEstate, ['bank_transfer', 'mortgage'], [
      { method: 'bank_transfer', amountAed: 1_000_000 },
      { method: 'cash', amountAed: 30_000 },
      { method: 'cash', amountAed: 20_000 },
      { method: 'virtual_asset', amountAed: 5 },
    ])
    expect(result.state).toBe('changed')
    if (result.state !== 'changed') return
    expect(result.rule.id).toBe('re.payment_method_change')
    expect(result.unexpected).toEqual([
      { method: 'cash', payments: 2, amountAed: 50_000 },
      { method: 'virtual_asset', payments: 1, amountAed: 5 },
    ])
  })

  it('is as expected when every recorded method was expected, whatever the amounts', () => {
    expect(comparePaymentMethods(aeRealEstate, ['cash', 'bank_transfer'], [{ method: 'cash', amountAed: 900_000 }]).state).toBe('as_expected')
  })

  it('keeps known methods once, in the screens order', () => {
    expect(normalisePaymentMethods(['cash', 'bogus', 'bank_transfer', 'cash', 3])).toEqual(['bank_transfer', 'cash'])
  })

  it('says when every method was expected, so no method is excluded and nothing can read as changed', () => {
    const all = [...PAYMENT_METHODS]
    expect(expectsEveryMethod(all)).toBe(true)
    expect(expectsEveryMethod(all.slice(1))).toBe(false)
    const none = comparePaymentMethods(aeRealEstate, all, [])
    expect(none).toMatchObject({ state: 'no_payments', excludesNone: true })
    const paid = comparePaymentMethods(aeRealEstate, all, [{ method: 'cash', amountAed: 1 }, { method: 'virtual_asset', amountAed: 2 }])
    expect(paid).toMatchObject({ state: 'as_expected', excludesNone: true })
    /* Nothing is refused or flagged: no cited source limits how many methods may be expected (open question 184). */
    expect(comparePaymentMethods(aeRealEstate, ['cash'], [{ method: 'cash', amountAed: 1 }])).toMatchObject({ state: 'as_expected', excludesNone: false })
  })
})
