'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import type { RecordSaleInput } from '@/components/dealer/RecordSaleForm'
import { parseAmount } from '@/components/workspace/amount'
import { runAction } from '@/server/action'
import { addDealerPayment, issuePartyLink, recordDealerSale, UseCaseError, type DealerPaymentMethod } from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const PATHS = ['/dealer', '/dealer/customers'] as const

/** "Record sale". The answer is the same whatever the sale means for compliance. */
export async function recordSaleAction(input: RecordSaleInput) {
  return runAction({ surface: 'workspace', revalidate: PATHS }, async (ctx) => {
    const made = await recordDealerSale(ctx, {
      customerId: input.customerId,
      /* Countries pass: the nationality the form gives for a person is recorded (it was forced to none); a company has none. */
      newCustomer: input.newCustomer === null ? null : { ...input.newCustomer, nationalityCountry: input.newCustomer.kind === 'individual' ? input.newCustomer.nationalityCountry : null },
      goods: input.goods,
      reference: input.reference,
      amountAed: input.amountAed,
      method: input.method as DealerPaymentMethod,
      paidOn: input.paidOn,
      thirdPartyPayer: input.thirdPartyPayer,
    })
    return { saleId: made.saleId }
  })
}

/** "Record payment" on a sale paid in parts. */
export async function addPaymentAction(saleId: string, values: FormValues) {
  return runAction({ surface: 'workspace', revalidate: [...PATHS, `/dealer/sales/${saleId}`] }, async (ctx) => {
    const amount = parseAmount(text(values['amountAed']))
    if (amount === null) throw new UseCaseError('invalid_input', 'The amount is not a number', ['amountAed'])
    const paidOn = text(values['paidOn'])
    const third = values['thirdPartyPayer']
    return addDealerPayment(ctx, {
      saleId,
      method: text(values['method']) as DealerPaymentMethod,
      amountAed: amount,
      paidOn: paidOn === '' ? null : paidOn,
      thirdPartyPayer: Array.isArray(third) && third.includes('yes'),
    })
  })
}

/** "Send link" or "Create link to copy" for the customer on a sale. */
export async function sendLinkAction(saleId: string, customerId: string, email: string | null) {
  return runAction({ surface: 'workspace', revalidate: [...PATHS, `/dealer/sales/${saleId}`] }, async (ctx) => {
    const issued = await issuePartyLink(ctx, { partyId: customerId, dealId: saleId, ...(email !== null && email.trim() !== '' ? { email: email.trim() } : {}) })
    return { url: issued.url, expiresAt: issued.expiresAt }
  })
}
