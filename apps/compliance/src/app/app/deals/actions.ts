'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { parseAmount } from '@/components/workspace/amount'
import { runAction } from '@/server/action'
import { addParty, issuePartyLink, recordPayment, startDeal, UseCaseError, type StartDealInput } from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const PATHS = ['/app', '/app/deals', '/app/parties'] as const

function amountOrRefuse(value: unknown): number {
  const amount = parseAmount(text(value))
  if (amount === null) throw new UseCaseError('invalid_input', 'The amount is not a number', ['amountAed'])
  return amount
}

/** "Create deal": the deal and the parties typed on the form, in one go. */
export async function createDealAction(input: StartDealInput) {
  return runAction({ surface: 'workspace', revalidate: PATHS }, async (ctx) => startDeal(ctx, input))
}

/** "Add party" on the deal page. */
export async function addPartyAction(dealId: string, values: FormValues) {
  return runAction({ surface: 'workspace', revalidate: PATHS }, async (ctx) => {
    const { party } = await addParty(ctx, {
      dealId,
      side: text(values['side']) as 'buyer',
      kind: text(values['kind']) as 'individual',
      displayName: text(values['displayName']),
    })
    return { partyId: party.id }
  })
}

/**
 * "Send link" (with an email) or "Create link to copy" (without). The link
 * itself is returned once, for the person who asked, to copy into a message.
 */
export async function sendLinkAction(dealId: string, partyId: string, email: string | null) {
  return runAction({ surface: 'workspace', revalidate: PATHS }, async (ctx) => {
    const issued = await issuePartyLink(ctx, { partyId, dealId, ...(email !== null && email.trim() !== '' ? { email: email.trim() } : {}) })
    return { url: issued.url, expiresAt: issued.expiresAt }
  })
}

/** "Record payment". The answer is the same whatever the payment means for compliance. */
export async function recordPaymentAction(dealId: string, values: FormValues) {
  return runAction({ surface: 'workspace', revalidate: PATHS }, async (ctx) => {
    const payer = text(values['payerPartyId'])
    const paidOn = text(values['paidOn'])
    await recordPayment(ctx, {
      dealId,
      method: text(values['method']) as 'cash',
      amountAed: amountOrRefuse(values['amountAed']),
      payerPartyId: payer === '' ? null : payer,
      paidOn: paidOn === '' ? null : paidOn,
    })
    return { recorded: true as const }
  })
}
