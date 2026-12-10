'use server'

import { runAction } from '@/server/action'
import { cancelCheckout, openBillingPortal, startCheckout } from '@/server/usecases'

const options = { surface: 'billing' as const, revalidate: ['/app/billing'] }

/** "Start checkout" on a plan card. Bound to the plan id in the page. */
export async function startCheckoutAction(planId: string) {
  return runAction(options, (ctx) => startCheckout(ctx, { planId }))
}

export async function openPortalAction() {
  return runAction(options, (ctx) => openBillingPortal(ctx))
}

/** "Cancel checkout": the open Stripe checkout is expired, so another plan can be chosen. */
export async function cancelCheckoutAction() {
  return runAction(options, (ctx) => cancelCheckout(ctx))
}
