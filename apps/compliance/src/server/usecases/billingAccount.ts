/**
 * Billing for a brokerage owner: the plans from config, the plan on record,
 * this month's usage, invoices, and the two doors to Stripe (checkout and the
 * customer portal). Both doors sit behind the billing gateway seam and stay
 * closed while it is `not_configured`: prices are not set, and no price is
 * ever invented (src/config/plans.ts).
 */
import { countInPeriod, monthPeriod } from '@identlayer/core'
import { z } from 'zod'
import type { BillingInvoice, BillingPlan } from '../gateways/types'
import { NotConfiguredError } from '../gateways/types'
import { emit, notPermitted, organisation, parse, requireUser, UseCaseError, type Ctx } from './_ctx'

function requireBillingOwner(ctx: Ctx) {
  const user = requireUser(ctx)
  if (user.orgType !== 'brokerage' || user.orgId !== ctx.orgId || user.role !== 'owner') throw notPermitted()
  return user
}

export interface BillingOverview {
  /** Plans a brokerage can be on. Every price may be null: "Price not set". */
  plans: BillingPlan[]
  currentPlanId: string | null
  usage: {
    period: { from: string; to: string }
    verifications: number
    screenings: number
    /** From the plan. Null when the plan has no number set. */
    verificationsIncluded: number | null
  }
  invoices: BillingInvoice[]
  /** `not_configured` until prices and Stripe keys are set. */
  gateway: 'not_configured' | 'stripe'
  /** True only when the gateway is live and the chosen plan has a price. */
  checkoutOpen: boolean
}

export async function billingOverview(ctx: Ctx): Promise<BillingOverview> {
  requireBillingOwner(ctx)
  const org = await organisation(ctx)
  const plans = ctx.gateways.billing.plans().filter((plan) => plan.nameKey !== 'developer')
  const current = plans.find((plan) => plan.id === org.plan) ?? null
  const period = monthPeriod(ctx.now)
  const verifications = countInPeriod(await ctx.store.verifications.list(ctx.orgId), period.from, period.to)
  const screenings = countInPeriod(await ctx.store.screenings.list(ctx.orgId), period.from, period.to)
  const gateway = ctx.gateways.billing.mode
  return {
    plans,
    currentPlanId: org.plan,
    usage: { period, verifications, screenings, verificationsIncluded: current?.verificationsIncluded ?? null },
    invoices: await ctx.gateways.billing.invoices(ctx.orgId),
    gateway,
    checkoutOpen: gateway === 'stripe' && plans.some((plan) => plan.monthlyPriceAed !== null),
  }
}

export const startCheckoutInput = z.object({ planId: z.string().min(1) })
export type StartCheckoutInput = z.input<typeof startCheckoutInput>

/** Open Stripe checkout for a plan. `not_configured` while prices are not set. */
export async function startCheckout(ctx: Ctx, input: StartCheckoutInput): Promise<{ url: string }> {
  requireBillingOwner(ctx)
  const data = parse(startCheckoutInput, input)
  const plan = ctx.gateways.billing.plans().find((item) => item.id === data.planId && item.nameKey !== 'developer')
  if (plan === undefined) throw new UseCaseError('invalid_input', 'Choose one of the plans', ['planId'])
  try {
    const result = await ctx.gateways.billing.startCheckout({ orgId: ctx.orgId, planId: plan.id, returnUrl: `${ctx.baseUrl}/app/billing` })
    await emit(ctx, { subjectType: 'organisation', subjectId: ctx.orgId, kind: 'billing.checkout_started', summary: 'Checkout started', payload: { planId: plan.id } })
    return result
  } catch (error) {
    if (error instanceof NotConfiguredError) throw new UseCaseError('not_configured', 'Checkout opens once prices are set')
    throw error
  }
}

/** Open the Stripe customer portal. `not_configured` while billing is not set up. */
export async function openBillingPortal(ctx: Ctx): Promise<{ url: string }> {
  requireBillingOwner(ctx)
  try {
    return await ctx.gateways.billing.openPortal({ orgId: ctx.orgId, returnUrl: `${ctx.baseUrl}/app/billing` })
  } catch (error) {
    if (error instanceof NotConfiguredError) throw new UseCaseError('not_configured', 'The billing portal opens once billing is set up')
    throw error
  }
}
