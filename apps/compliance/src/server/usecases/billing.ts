import type { BillingPlan } from '../gateways/types'
import { notPermitted, requireUser, type Ctx } from './_ctx'

/** The plans on offer, from config. Only the owner of an organisation sees billing. */
export async function plansForBilling(ctx: Ctx): Promise<BillingPlan[]> {
  const user = requireUser(ctx)
  if (user.role !== 'owner') throw notPermitted()
  return ctx.gateways.billing.plans()
}
