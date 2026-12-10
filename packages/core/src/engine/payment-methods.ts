/**
 * Expected and recorded payment methods on a deal (brief section 8).
 *
 * The agent records the methods they expect when a deal is started. Where the
 * sector pack carries a payment monitoring rule (the real estate pack cites
 * RE-076: "Reviewing payment methods and funding arrangements to identify
 * changes from the original transaction structure"), this compares the
 * methods recorded on the deal's payments with the expected ones, and names
 * each method recorded that nobody expected.
 *
 * It is a prompt for the officer to look, with the rule's source. It is not a
 * red flag on its own, not a risk factor and never a report trigger: where
 * the pack has no such rule, nothing is compared and the answer says so.
 * Pure: no store, no clock.
 */
import type { PaymentMethod, PaymentMonitoringRule, SectorPack } from '../sectors/types'

/** Every method a deal or a payment can name, in the order the screens list them. */
export const PAYMENT_METHODS: readonly PaymentMethod[] = ['bank_transfer', 'mortgage', 'cheque', 'cash', 'virtual_asset', 'other']

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return typeof value === 'string' && (PAYMENT_METHODS as readonly string[]).includes(value)
}

/** The methods in the screens' order, each once, anything unknown dropped. */
export function normalisePaymentMethods(values: readonly unknown[] | null | undefined): PaymentMethod[] {
  const given = new Set((values ?? []).filter(isPaymentMethod))
  return PAYMENT_METHODS.filter((method) => given.has(method))
}

export interface UnexpectedMethod {
  method: PaymentMethod
  /** How many recorded payments used it. */
  payments: number
  amountAed: number
}

export type PaymentMethodComparison =
  /** The pack has no rule that asks for this comparison. Nothing is shown. */
  | { state: 'no_rule' }
  /** The deal records no expected methods (started before they were kept, or left empty). */
  | { state: 'no_expectation'; rule: PaymentMonitoringRule }
  /** No payment is recorded yet. */
  | { state: 'no_payments'; rule: PaymentMonitoringRule; expected: PaymentMethod[]; excludesNone: boolean }
  /** Every recorded method was expected. */
  | { state: 'as_expected'; rule: PaymentMonitoringRule; expected: PaymentMethod[]; excludesNone: boolean }
  /** At least one recorded method was not expected: a change from the original structure for the officer to look at. */
  | { state: 'changed'; rule: PaymentMonitoringRule; expected: PaymentMethod[]; unexpected: UnexpectedMethod[] }

/**
 * Whether the expectation leaves out no method at all. Then no recorded
 * method can be unexpected and the comparison can never read "changed".
 * Neither cited source sets a limit on how many methods a deal may expect,
 * or says what an expectation of every method means: RE-076 asks for a
 * review of "payment methods and funding arrangements to identify changes
 * from the original transaction structure", RE-031 to remain "alert to
 * unusual changes in ... payment methods" (docs/regulatory/requirements.json).
 * So nothing is refused and nothing is flagged; the officer is told plainly
 * that the comparison excludes no method (open question 184).
 */
export function expectsEveryMethod(expected: readonly PaymentMethod[]): boolean {
  return PAYMENT_METHODS.every((method) => expected.includes(method))
}

export function comparePaymentMethods(
  pack: Pick<SectorPack, 'paymentMonitoring'>,
  expectedMethods: readonly unknown[] | null | undefined,
  payments: ReadonlyArray<{ method: PaymentMethod; amountAed: number }>,
): PaymentMethodComparison {
  const rule = pack.paymentMonitoring
  if (rule === undefined) return { state: 'no_rule' }
  const expected = normalisePaymentMethods(expectedMethods)
  if (expected.length === 0) return { state: 'no_expectation', rule }
  const excludesNone = expectsEveryMethod(expected)
  if (payments.length === 0) return { state: 'no_payments', rule, expected, excludesNone }
  const unexpected: UnexpectedMethod[] = []
  for (const method of PAYMENT_METHODS) {
    if (expected.includes(method)) continue
    const used = payments.filter((payment) => payment.method === method)
    if (used.length === 0) continue
    unexpected.push({ method, payments: used.length, amountAed: used.reduce((sum, payment) => sum + payment.amountAed, 0) })
  }
  return unexpected.length === 0 ? { state: 'as_expected', rule, expected, excludesNone } : { state: 'changed', rule, expected, unexpected }
}
