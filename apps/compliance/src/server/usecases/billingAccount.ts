/**
 * Billing for a brokerage owner: the plans from config with the amounts
 * Stripe holds for their prices, the subscription on record (plan, status,
 * seats bought and used, the managed service flag), this period's usage and
 * overage, invoices from Stripe, and the two doors to Stripe (checkout and
 * the customer portal).
 *
 * What is on record comes from our billing records (packages/core billing.ts,
 * ctx.gateways.billingRecords), written by the Stripe webhook
 * (../webhooks/stripe.ts, recordBillingEvent below) and the usage job
 * (reportBillingUsage below). Nothing here invents a price: a plan with no
 * Stripe price id keeps checkout closed, and an amount Stripe does not hold
 * in AED shows as "Price not set" (open question 130).
 */
import {
  countInPeriod,
  currentSubscription,
  isLive,
  monthPeriod,
  overageToReport,
  reportedOverage,
  seatCheck,
  usageIdentifier,
  type BillingRecord,
  type BillingSubscriptionRecord,
  type BillingUsageRecord,
  type SeatCheck,
} from '@identlayer/core'
import { z } from 'zod'
import billingWords from '../../messages/en/billing.json'
import type { BillingInvoice, BillingPlan, BillingSubscriptionSnapshot, BillingWebhookEvent } from '../gateways/types'
import { NotConfiguredError } from '../gateways/types'
import { emit, notPermitted, organisation, parse, requireUser, UseCaseError, type Ctx } from './_ctx'

function requireBillingOwner(ctx: Ctx) {
  const user = requireUser(ctx)
  if (user.orgType !== 'brokerage' || user.orgId !== ctx.orgId || user.role !== 'owner') throw notPermitted()
  return user
}

function requireSystem(ctx: Ctx) {
  if (ctx.caller.kind !== 'system') throw notPermitted()
}

/** The plans a brokerage can be on. */
const brokeragePlans = (ctx: Ctx): BillingPlan[] => ctx.gateways.billing.plans().filter((plan) => plan.nameKey !== 'developer')

async function recordsOf(ctx: Ctx): Promise<{ records: BillingRecord[]; subscription: BillingSubscriptionRecord | null }> {
  const records = await ctx.gateways.billingRecords.list(ctx.orgId)
  return { records, subscription: currentSubscription(records) }
}

/** People who hold a seat: every membership of the organisation. Pending invitations are not counted (open question 131). */
async function seatsUsed(ctx: Ctx): Promise<number> {
  return (await ctx.store.memberships.list(ctx.orgId)).length
}

export interface BillingPlanView extends BillingPlan {
  /** True when checkout is open for this plan: billing is connected and the plan has a Stripe price id. */
  checkoutReady: boolean
}

export interface BillingOverview {
  /** Plans a brokerage can be on, with the amounts Stripe holds. Every amount may be null: "Price not set". */
  plans: BillingPlanView[]
  /** The plan of the live subscription, otherwise the plan chosen at setup. */
  currentPlanId: string | null
  subscription: {
    status: string
    live: boolean
    seats: SeatCheck
    managedService: boolean
    /** ISO time the current period ends, when Stripe gave one. */
    periodEnd: string | null
  } | null
  usage: {
    period: { from: string; to: string }
    verifications: number
    screenings: number
    /** From the plan. Null when the plan has no number set. */
    verificationsIncluded: number | null
    /** Verifications over the included number reported to Stripe this period. */
    overageReported: number
  }
  invoices: BillingInvoice[]
  /** `not_configured` until Stripe keys are set. */
  gateway: 'not_configured' | 'stripe'
  /** True when checkout is open for at least one plan. */
  checkoutOpen: boolean
  /** True when there is a Stripe customer on record to open the portal for. */
  portalOpen: boolean
}

export async function billingOverview(ctx: Ctx): Promise<BillingOverview> {
  requireBillingOwner(ctx)
  const org = await organisation(ctx)
  const offers = await ctx.gateways.billing.offers()
  const plans = brokeragePlans(ctx).map((plan): BillingPlanView => {
    const offer = offers.find((item) => item.planId === plan.id)
    return {
      ...plan,
      monthlyPriceAed: offer?.monthlyPriceAed ?? null,
      overagePerVerificationAed: offer?.overagePerVerificationAed ?? null,
      checkoutReady: offer?.checkoutReady ?? false,
    }
  })
  const { records, subscription } = await recordsOf(ctx)
  const live = subscription !== null && isLive(subscription.status)
  const currentPlanId = live && subscription.planId !== null ? subscription.planId : org.plan
  const current = plans.find((plan) => plan.id === currentPlanId) ?? null
  /* The subscription's own period while one is live, otherwise the calendar month. */
  const period = live && subscription.periodStart !== null && subscription.periodEnd !== null ? { from: subscription.periodStart, to: subscription.periodEnd } : monthPeriod(ctx.now)
  const verifications = countInPeriod(await ctx.store.verifications.list(ctx.orgId), period.from, period.to)
  const screenings = countInPeriod(await ctx.store.screenings.list(ctx.orgId), period.from, period.to)
  const gateway = ctx.gateways.billing.mode
  const customerId = subscription?.customerId ?? null
  return {
    plans,
    currentPlanId,
    subscription:
      subscription === null
        ? null
        : { status: subscription.status, live, seats: seatCheck(subscription, await seatsUsed(ctx)), managedService: subscription.managedService, periodEnd: subscription.periodEnd },
    usage: {
      period,
      verifications,
      screenings,
      verificationsIncluded: current?.verificationsIncluded ?? null,
      overageReported: subscription === null ? 0 : reportedOverage(records, subscription.subscriptionId, period.from),
    },
    invoices: await ctx.gateways.billing.invoices(customerId),
    gateway,
    checkoutOpen: plans.some((plan) => plan.checkoutReady),
    portalOpen: gateway === 'stripe' && customerId !== null,
  }
}

export const startCheckoutInput = z.object({ planId: z.string().min(1) })
export type StartCheckoutInput = z.input<typeof startCheckoutInput>

/**
 * Open Stripe checkout for a plan, for as many seats as the organisation has
 * people. `not_configured` while billing is not connected or the plan has no
 * price id. A live subscription is changed in the portal, not by a second
 * checkout, which would start a second subscription.
 */
export async function startCheckout(ctx: Ctx, input: StartCheckoutInput): Promise<{ url: string }> {
  requireBillingOwner(ctx)
  const data = parse(startCheckoutInput, input)
  const plan = brokeragePlans(ctx).find((item) => item.id === data.planId)
  if (plan === undefined) throw new UseCaseError('invalid_input', 'Choose one of the plans', ['planId'])
  const { subscription } = await recordsOf(ctx)
  if (subscription !== null && isLive(subscription.status)) throw new UseCaseError('blocked', 'A plan is already active', [billingWords.errors.alreadySubscribed])
  try {
    const result = await ctx.gateways.billing.startCheckout({
      orgId: ctx.orgId,
      planId: plan.id,
      seats: await seatsUsed(ctx),
      customerId: subscription?.customerId ?? null,
      returnUrl: `${ctx.baseUrl}/app/billing`,
    })
    await emit(ctx, { subjectType: 'organisation', subjectId: ctx.orgId, kind: 'billing.checkout_started', summary: 'Checkout started', payload: { planId: plan.id } })
    return result
  } catch (error) {
    if (error instanceof NotConfiguredError) throw new UseCaseError('not_configured', 'Checkout opens once prices are set')
    throw error
  }
}

/** Open the Stripe customer portal for the customer on record. `not_configured` while billing is not set up. */
export async function openBillingPortal(ctx: Ctx): Promise<{ url: string }> {
  requireBillingOwner(ctx)
  if (ctx.gateways.billing.mode !== 'stripe') throw new UseCaseError('not_configured', 'The billing portal opens once billing is set up')
  const { subscription } = await recordsOf(ctx)
  if (subscription === null) throw new UseCaseError('blocked', 'No payment details yet', [billingWords.errors.noCustomer])
  try {
    return await ctx.gateways.billing.openPortal({ customerId: subscription.customerId, returnUrl: `${ctx.baseUrl}/app/billing` })
  } catch (error) {
    if (error instanceof NotConfiguredError) throw new UseCaseError('not_configured', 'The billing portal opens once billing is set up')
    throw error
  }
}

/**
 * Called before an invitation is sent: refuses when every seat the live
 * subscription bought is taken, or the subscription has ended. With no
 * subscription on record nothing is enforced (open question 129), so local
 * mode and organisations before checkout invite as before.
 */
export async function requireSeatForInvite(ctx: Ctx): Promise<void> {
  const { subscription } = await recordsOf(ctx)
  if (subscription === null) return
  const check = seatCheck(subscription, await seatsUsed(ctx))
  if (!check.available) throw new UseCaseError('blocked', 'Every seat on the plan is taken', [check.limit === 0 ? billingWords.errors.planEnded : billingWords.errors.seatsFull])
}

/* Webhook ------------------------------------------------------------------ */

const plainStatus = (status: string): string => status.replace(/_/g, ' ')

/**
 * Record a subscription as Stripe holds it now, after a verified webhook
 * event about it. System context of the organisation only. The record and
 * its event are one write; the same Stripe event recorded twice writes
 * nothing the second time.
 */
export async function recordBillingEvent(ctx: Ctx, input: { event: BillingWebhookEvent; subscription: BillingSubscriptionSnapshot; observedAt: string }): Promise<'recorded' | 'duplicate'> {
  requireSystem(ctx)
  const { event, subscription } = input
  return ctx.system.atomically(async () => {
    const outcome = await ctx.gateways.billingRecords.append({
      kind: 'subscription',
      orgId: ctx.orgId,
      sourceId: event.id,
      customerId: subscription.customerId,
      subscriptionId: subscription.id,
      status: subscription.status,
      planId: subscription.planId,
      quantity: subscription.quantity,
      managedService: subscription.managedService,
      periodStart: subscription.periodStart,
      periodEnd: subscription.periodEnd,
      observedAt: input.observedAt,
    })
    if (outcome === 'recorded') {
      const seats = subscription.quantity === null ? '' : `, seats ${String(subscription.quantity)}`
      await emit(ctx, {
        subjectType: 'organisation',
        subjectId: ctx.orgId,
        kind: 'billing.subscription_recorded',
        summary: `Subscription ${plainStatus(subscription.status)}${seats}`,
        payload: { eventId: event.id, eventType: event.type, subscriptionId: subscription.id, status: subscription.status, planId: subscription.planId, quantity: subscription.quantity, managedService: subscription.managedService },
      })
    }
    return outcome
  })
}

/* Usage --------------------------------------------------------------------- */

export type BillingUsageOutcome =
  | { outcome: 'reported'; value: number }
  | { outcome: 'nothing_to_report' | 'no_live_subscription' | 'included_not_set' | 'not_configured' | 'period_closed' | 'duplicate' }

/**
 * Stripe keeps an identifier unique "within a rolling period of at least 24
 * hours" (`Billing.MeterEventCreateParams.identifier`,
 * node_modules/stripe/esm/resources/Billing/MeterEvents.d.ts). A report is
 * sent again only inside a window short of that, so a repeat is always
 * dropped by Stripe and never counted twice.
 */
export const USAGE_RESEND_WINDOW_MS = 23 * 60 * 60 * 1000

/**
 * Report this period's verifications over the plan's included number to
 * Stripe as a meter event. System context of the organisation only.
 *
 * The report is written down first (record and event in one write), then
 * sent. Its identifier is the overage already on record before it, so two
 * runs at once compute the same identifier and only one is written; a report
 * written but not sent (Stripe failed, or the run stopped) is sent again with
 * the same identifier by the next run, inside USAGE_RESEND_WINDOW_MS. Stripe
 * is therefore never told about more overage than is on record here. A report
 * that could not be sent for longer than the window is not sent again: that
 * under-reports, never over-reports (open question 131).
 */
export async function reportBillingUsage(ctx: Ctx): Promise<BillingUsageOutcome> {
  requireSystem(ctx)
  const { records, subscription } = await recordsOf(ctx)
  if (subscription === null || !isLive(subscription.status) || subscription.periodStart === null || subscription.periodEnd === null) return { outcome: 'no_live_subscription' }
  const { periodStart, periodEnd } = subscription
  const billing = ctx.gateways.billing
  /* The last report of this period may never have reached Stripe: send it again, with its own identifier and time. */
  const last = records.filter((record): record is BillingUsageRecord => record.kind === 'usage_reported' && record.subscriptionId === subscription.subscriptionId && record.periodStart === periodStart).at(-1)
  if (last !== undefined && billing.usageReporting() && ctx.now.getTime() - Date.parse(last.recordedAt) < USAGE_RESEND_WINDOW_MS) {
    await billing.reportUsage({ customerId: last.customerId, value: last.value, identifier: last.sourceId, at: new Date(last.recordedAt) })
  }
  /* A meter event is counted in the period of its timestamp; usage from a period that has ended is not reported into the next (open question 131). */
  if (ctx.now.toISOString() >= periodEnd) return { outcome: 'period_closed' }
  const plan = billing.plans().find((item) => item.id === subscription.planId)
  const alreadyReported = reportedOverage(records, subscription.subscriptionId, periodStart)
  const verifications = countInPeriod(await ctx.store.verifications.list(ctx.orgId), periodStart, periodEnd)
  const value = overageToReport({ verifications, included: plan?.verificationsIncluded ?? null, alreadyReported })
  if (value === null) return { outcome: 'included_not_set' }
  if (value === 0) return { outcome: 'nothing_to_report' }
  if (!billing.usageReporting()) return { outcome: 'not_configured' }
  const identifier = usageIdentifier(ctx.orgId, subscription.subscriptionId, periodStart, alreadyReported)
  const written = await ctx.system.atomically(async () => {
    const outcome = await ctx.gateways.billingRecords.append({
      kind: 'usage_reported',
      orgId: ctx.orgId,
      sourceId: identifier,
      customerId: subscription.customerId,
      subscriptionId: subscription.subscriptionId,
      periodStart,
      periodEnd,
      value,
    })
    if (outcome === 'recorded') {
      await emit(ctx, { subjectType: 'organisation', subjectId: ctx.orgId, kind: 'billing.usage_reported', summary: `Extra verifications reported: ${String(value)}`, payload: { identifier, value, periodStart, periodEnd } })
    }
    return outcome
  })
  /* Another run wrote this report first; that run sends it. */
  if (written === 'duplicate') return { outcome: 'duplicate' }
  await billing.reportUsage({ customerId: subscription.customerId, value, identifier, at: ctx.now })
  return { outcome: 'reported', value }
}
