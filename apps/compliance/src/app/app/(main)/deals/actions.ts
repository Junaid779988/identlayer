'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { parseAmount } from '@/components/workspace/amount'
import { countryValue } from '@/components/workspace/countryFields'
import { runAction } from '@/server/action'
import { addParty, checkNewDealStep, issuePartyLink, recordPayment, requireUser, startDeal, UseCaseError, type CheckNewDealStepInput, type StartDealInput } from '@/server/usecases'
import { DEAL_VIEWS, VIEW_PREFERENCE_COOKIE, withDealView, type DealView } from '@identlayer/core'
import { cookies } from 'next/headers'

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

/** "Continue" on the new deal wizard: the server checks the step before the next one opens. Nothing is written. */
export async function checkNewDealStepAction(step: CheckNewDealStepInput['step'], deal: Record<string, unknown>) {
  return runAction({ surface: 'workspace' }, async (ctx) => checkNewDealStep(ctx, { step, deal }))
}

/** "Add party" on the deal page. */
export async function addPartyAction(dealId: string, values: FormValues) {
  return runAction({ surface: 'workspace', revalidate: PATHS }, async (ctx) => {
    const { party } = await addParty(ctx, {
      dealId,
      side: text(values['side']) as 'buyer',
      kind: text(values['kind']) as 'individual',
      displayName: text(values['displayName']),
      residenceCountry: countryValue(values['residenceCountry']),
      nationalityCountry: text(values['kind']) === 'individual' ? countryValue(values['nationalityCountry']) : null,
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

/**
 * Remember cards or the dense table for the person signed in. The person is
 * taken from the session (the gate), never from the browser; the cookie maps
 * each person's id to their choice (core workspace-settings.ts).
 */
export async function setDealViewAction(view: DealView) {
  return runAction({ surface: 'workspace' }, async (ctx) => {
    const user = requireUser(ctx)
    if (!(DEAL_VIEWS as readonly string[]).includes(view)) throw new UseCaseError('invalid_input', 'Choose cards or the table')
    const jar = await cookies()
    jar.set(VIEW_PREFERENCE_COOKIE, withDealView(jar.get(VIEW_PREFERENCE_COOKIE)?.value, user.userId, view), {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
      secure: process.env.NODE_ENV === 'production' && process.env.IDENTLAYER_INSECURE_COOKIES !== '1',
    })
    return { view }
  })
}
