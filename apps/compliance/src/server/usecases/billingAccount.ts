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
  CHECKOUT_OPEN_MS,
  checkoutKey,
  closedPeriods,
  countInPeriod,
  currentSubscription,
  lateReportTime,
  openCheckout,
  seatsTaken,
  paymentPending,
  checkoutClosedSourceId,
  unmatchedSourceId,
  unmatchedEvents,
  isLive,
  monthPeriod,
  overageToReport,
  reportedOverage,
  seatCheck,
  usageIdentifier,
  type BillingCheckoutRecord,
  type BillingRecord,
  type BillingSubscriptionRecord,
  type BillingUsageRecord,
  type SeatCheck,
} from '@identlayer/core'
import { z } from 'zod'
import billingWords from '../../messages/en/billing.json'
import type { BillingGateway, BillingInvoice, BillingPlan, BillingSubscriptionSnapshot, BillingWebhookEvent } from '../gateways/types'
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

/**
 * Seats taken: every membership of the organisation, and every invitation
 * still pending (core seatsTaken: not accepted, withdrawn or run out; open
 * questions 129 and 153). The same count the invitation's seat lock makes.
 */
export async function seatsUsed(ctx: Ctx): Promise<number> {
  const memberships = await ctx.store.memberships.list(ctx.orgId)
  const invitations = await ctx.system.invitationsOf(ctx.orgId, ctx.now)
  return seatsTaken(memberships.length, invitations.map((row) => ({ status: row.state, expiresAt: row.expiresAt })), ctx.now)
}

/**
 * Plans with their amounts: Stripe's for each price when billing is
 * connected, the amounts in src/config/plans.ts only where Stripe holds no
 * price or cannot be read. A Stripe price not in AED shows as "Price not
 * set", never as the config's amount (open question 130). Nothing is invented: both may be null ("Price not set").
 */
export async function plansWithAmounts(billing: BillingGateway): Promise<Array<BillingPlan & { checkoutReady: boolean }>> {
  let offers: Awaited<ReturnType<BillingGateway['offers']>> = []
  try {
    offers = await billing.offers()
  } catch (error) {
    /* Stripe could not be read: the configured amounts stand in. The error name only. */
    console.error('[billing] plan amounts not read:', error instanceof Error ? error.name : 'unknown')
  }
  return billing.plans().map((plan) => {
    const offer = offers.find((item) => item.planId === plan.id)
    return {
      ...plan,
      /* Stripe's amount wherever Stripe holds a price, even null; the config's only where it holds none or could not be read. */
      monthlyPriceAed: offer?.fromStripe?.monthly === true ? offer.monthlyPriceAed : (offer?.monthlyPriceAed ?? plan.monthlyPriceAed),
      overagePerVerificationAed: offer?.fromStripe?.overage === true ? offer.overagePerVerificationAed : (offer?.overagePerVerificationAed ?? plan.overagePerVerificationAed),
      checkoutReady: offer?.checkoutReady ?? false,
    }
  })
}

/**
 * plansWithAmounts kept for `ttlMs` (visits at once share one read), for the
 * public pricing page: anyone can load it, so a visit must not be a Stripe
 * call each time or visitors could use up the account's request limit. An
 * amount changed in Stripe shows within `ttlMs`. Our number, not Stripe's.
 */
export function cachedPlanAmounts(options: { ttlMs: number; now?: () => number }): (billing: BillingGateway) => Promise<Array<BillingPlan & { checkoutReady: boolean }>> {
  const now = options.now ?? Date.now
  let held: { billing: BillingGateway; at: number; plans: Promise<Array<BillingPlan & { checkoutReady: boolean }>> } | null = null
  return (billing) => {
    if (held === null || held.billing !== billing || now() - held.at >= options.ttlMs) held = { billing, at: now(), plans: plansWithAmounts(billing) }
    return held.plans
  }
}

/** The brokerage plans with their amounts, for onboarding's plan step. Any member of the organisation. */
export async function planChoices(ctx: Ctx): Promise<Array<BillingPlan & { checkoutReady: boolean }>> {
  requireUser(ctx)
  return (await plansWithAmounts(ctx.gateways.billing)).filter((plan) => plan.nameKey !== 'developer')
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
  /** A checkout started and not yet paid, closed or run out: it holds the lock until then, and the owner can cancel it. */
  pendingCheckout: PendingCheckoutView | null
}

export interface PendingCheckoutView {
  planId: string
  openedAt: string
}

/** The open checkout, if any, as the billing screens show it. */
export function pendingCheckoutOf(records: Parameters<typeof openCheckout>[0], now: Date): PendingCheckoutView | null {
  const open = openCheckout(records, now)
  return open === null ? null : { planId: open.planId, openedAt: open.recordedAt }
}

export async function billingOverview(ctx: Ctx): Promise<BillingOverview> {
  requireBillingOwner(ctx)
  const org = await organisation(ctx)
  const plans: BillingPlanView[] = (await plansWithAmounts(ctx.gateways.billing)).filter((plan) => plan.nameKey !== 'developer')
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
    pendingCheckout: pendingCheckoutOf(records, ctx.now),
  }
}

export const startCheckoutInput = z.object({ planId: z.string().min(1) })
export type StartCheckoutInput = z.input<typeof startCheckoutInput>

/**
 * Open Stripe checkout for a plan, for as many seats as are taken (members
 * and waiting invitations). `not_configured` while billing is not connected
 * or the plan has no price id. A live subscription is changed in the portal,
 * not by a second checkout, which would start a second subscription.
 */
export async function startCheckout(ctx: Ctx, input: StartCheckoutInput): Promise<{ url: string }> {
  requireBillingOwner(ctx)
  const data = parse(startCheckoutInput, input)
  const plan = brokeragePlans(ctx).find((item) => item.id === data.planId)
  if (plan === undefined) throw new UseCaseError('invalid_input', 'Choose one of the plans', ['planId'])
  return openCheckoutFor(ctx, plan.id, `${ctx.baseUrl}/app/billing`)
}

/**
 * The checkout lock, for brokerages and developers alike. A checkout is
 * written down (record and event in one write) before Stripe is asked, keyed
 * by the idempotency key sent with the request (checkoutKey in core). While
 * it is open (CHECKOUT_OPEN_MS, 40 minutes, the Stripe session's own life) the same
 * request is sent again, so Stripe answers with the same session, and a
 * checkout for another plan is refused. Two clicks at once compute the same
 * key: one record is written and both send one request.
 */
export async function openCheckoutFor(ctx: Ctx, planId: string, returnUrl: string): Promise<{ url: string }> {
  const billing = ctx.gateways.billing
  if (!billing.checkoutReady(planId)) throw new UseCaseError('not_configured', 'Checkout opens once prices are set')
  let held: BillingCheckoutRecord | null = null
  for (let attempt = 0; attempt < 3 && held === null; attempt += 1) {
    const records = await ctx.gateways.billingRecords.list(ctx.orgId)
    const subscription = currentSubscription(records)
    if (subscription !== null && isLive(subscription.status)) throw new UseCaseError('blocked', 'A plan is already active', [billingWords.errors.alreadySubscribed])
    /* An incomplete subscription is a payment still being made: a second checkout would start a second subscription (paymentPending in core). */
    if (paymentPending(subscription)) throw new UseCaseError('blocked', 'A payment is being completed', [billingWords.errors.paymentPending])
    const open = openCheckout(records, ctx.now)
    if (open !== null) {
      if (open.planId !== planId) throw new UseCaseError('blocked', 'A checkout is already open', [billingWords.errors.checkoutOpen])
      held = open
      break
    }
    const row = {
      kind: 'checkout_started' as const,
      orgId: ctx.orgId,
      sourceId: checkoutKey(ctx.orgId, records),
      customerId: subscription?.customerId ?? null,
      planId,
      quantity: Math.max(1, await seatsUsed(ctx)),
      expiresAt: new Date(ctx.now.getTime() + CHECKOUT_OPEN_MS).toISOString(),
    }
    const outcome = await ctx.system.atomically(async () => {
      const written = await ctx.gateways.billingRecords.append(row)
      if (written === 'recorded') {
        await emit(ctx, { subjectType: 'organisation', subjectId: ctx.orgId, kind: 'billing.checkout_started', summary: 'Checkout started', payload: { planId, seats: row.quantity, expiresAt: row.expiresAt } })
      }
      return written
    })
    /* Another click wrote this checkout first: read it back and send the same request. */
    if (outcome === 'recorded') held = { ...row, id: '', recordedAt: ctx.now.toISOString() }
  }
  if (held === null) throw new UseCaseError('conflict', 'Checkout is busy. Try again.')
  try {
    return await billing.startCheckout({
      orgId: ctx.orgId,
      planId: held.planId,
      seats: held.quantity,
      customerId: held.customerId,
      returnUrl,
      idempotencyKey: held.sourceId,
      expiresAt: new Date(held.expiresAt),
    })
  } catch (error) {
    if (error instanceof NotConfiguredError) throw new UseCaseError('not_configured', 'Checkout opens once prices are set')
    throw error
  }
}

/**
 * "Cancel checkout": the owner closes the checkout they opened, so another
 * plan can be chosen at once. The Stripe session is expired first
 * (`checkout.sessions.expire`, which works only on an open session,
 * stripe 23.3.0 esm/resources/Checkout/Sessions.d.ts), then the close is
 * recorded with its event. When its session is already complete (paid, the
 * subscription's webhook still on its way) the cancel is refused and the lock
 * stays. When Stripe holds no open or complete session for it (expired, or
 * never made) the lock is closed all the same: there is nothing left to pay.
 * `not_found` when no checkout is open.
 */
export async function cancelCheckout(ctx: Ctx): Promise<{ cancelled: true }> {
  const user = requireUser(ctx)
  if ((user.orgType !== 'brokerage' && user.orgType !== 'developer') || user.orgId !== ctx.orgId || user.role !== 'owner') throw notPermitted()
  const open = openCheckout(await ctx.gateways.billingRecords.list(ctx.orgId), ctx.now)
  if (open === null) throw new UseCaseError('not_found', 'No checkout is open')
  let outcome: 'expired' | 'completed' | 'none_open'
  try {
    outcome = await ctx.gateways.billing.expireCheckout({ orgId: ctx.orgId, checkoutKey: open.sourceId, openedAt: new Date(open.recordedAt) })
  } catch (error) {
    if (error instanceof NotConfiguredError) throw new UseCaseError('not_configured', 'Checkout opens once prices are set')
    throw error
  }
  /* Already paid: the subscription is on its way, and closing the lock now would let a second checkout start a second subscription. */
  if (outcome === 'completed') throw new UseCaseError('blocked', 'A payment is being completed', [billingWords.errors.paymentPending])
  await recordCheckoutClosed(ctx, { checkoutKey: open.sourceId, reason: 'cancelled' })
  return { cancelled: true }
}

/**
 * Record that a checkout closed unpaid: the owner cancelled it, or Stripe
 * expired it (`checkout.session.expired`). The record (source id
 * `closed:<key>`, so it is written once) and its event are one write.
 */
export async function recordCheckoutClosed(ctx: Ctx, input: { checkoutKey: string; reason: 'expired' | 'cancelled' }): Promise<'recorded' | 'duplicate'> {
  return ctx.system.atomically(async () => {
    const outcome = await ctx.gateways.billingRecords.append({ kind: 'checkout_closed', orgId: ctx.orgId, sourceId: checkoutClosedSourceId(input.checkoutKey), checkoutKey: input.checkoutKey, reason: input.reason })
    if (outcome === 'recorded') {
      await emit(ctx, { subjectType: 'organisation', subjectId: ctx.orgId, kind: 'billing.checkout_closed', summary: input.reason === 'cancelled' ? 'Checkout cancelled' : 'Checkout expired', payload: { checkoutKey: input.checkoutKey, reason: input.reason } })
    }
    return outcome
  })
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

/**
 * A verified Stripe event that names no organisation of ours: recorded on the
 * platform's own chain (event id, type and why; nothing from the body), so
 * the platform team can follow it up, and acknowledged so Stripe stops
 * retrying. System context of the platform organisation only.
 */
export async function recordUnmatchedBillingEvent(ctx: Ctx, input: { event: BillingWebhookEvent; reason: 'no_organisation' | 'unknown_organisation' | 'malformed_organisation_id' }): Promise<'recorded' | 'duplicate'> {
  requireSystem(ctx)
  if ((await ctx.system.organisationType(ctx.orgId)) !== 'platform') throw notPermitted()
  /* Kept once per Stripe event id: a delivery seen twice writes nothing the second time. */
  return ctx.system.atomically(async () => {
    const outcome = await ctx.gateways.billingRecords.append({
      kind: 'webhook_unmatched',
      orgId: ctx.orgId,
      sourceId: unmatchedSourceId(input.event.id),
      eventId: input.event.id,
      eventType: input.event.type,
      livemode: input.event.livemode,
      reason: input.reason,
    })
    if (outcome === 'recorded') {
      await emit(ctx, {
        subjectType: 'organisation',
        subjectId: ctx.orgId,
        kind: 'billing.webhook_unmatched',
        summary: `Payment event with no organisation of ours (${input.reason.replace(/_/g, ' ')})`,
        payload: { eventId: input.event.id, eventType: input.event.type, livemode: input.event.livemode, reason: input.reason },
      })
    }
    return outcome
  })
}

export interface UnmatchedBillingEventView {
  eventId: string
  eventType: string
  livemode: boolean
  reason: 'no_organisation' | 'unknown_organisation' | 'malformed_organisation_id'
  recordedAt: string
}

/** For the platform team (/admin/billing-events): Stripe events that named no organisation of ours, newest first. */
export async function unmatchedBillingEventsForPlatform(ctx: Ctx): Promise<UnmatchedBillingEventView[]> {
  const user = requireUser(ctx)
  if (user.orgType !== 'platform' || (user.role !== 'owner' && user.role !== 'admin')) throw notPermitted()
  return unmatchedEvents(await ctx.gateways.billingRecords.list(user.orgId)).map((row) => ({ eventId: row.eventId, eventType: row.eventType, livemode: row.livemode, reason: row.reason, recordedAt: row.recordedAt }))
}

/* Usage --------------------------------------------------------------------- */

export type BillingUsageOutcome = (
  | { outcome: 'reported'; value: number }
  | { outcome: 'nothing_to_report' | 'no_live_subscription' | 'included_not_set' | 'not_configured' | 'period_closed' | 'duplicate' }
) & {
  /** Overage reported for periods that had ended since the last run (the tail between that run and the period end). */
  late?: number
}

/**
 * Stripe keeps an identifier unique "within a rolling period of at least 24
 * hours" (`Billing.MeterEventCreateParams.identifier`,
 * node_modules/stripe/esm/resources/Billing/MeterEvents.d.ts). A report is
 * sent again only inside a window short of that, so a repeat is always
 * dropped by Stripe and never counted twice.
 */
export const USAGE_RESEND_WINDOW_MS = 23 * 60 * 60 * 1000

interface PeriodToReport {
  subscriptionId: string
  customerId: string
  planId: string | null
  periodStart: string
  periodEnd: string
}

/** The time a report is dated: now, or one second before the period ends for a report made after it ended. */
const reportTime = (now: Date, periodEnd: string): Date => (now.toISOString() >= periodEnd ? lateReportTime(periodEnd) : now)

/** Write down, then send, the overage of one period not yet reported. */
async function reportPeriod(ctx: Ctx, records: readonly BillingRecord[], period: PeriodToReport): Promise<BillingUsageOutcome> {
  const billing = ctx.gateways.billing
  const plan = billing.plans().find((item) => item.id === period.planId)
  const alreadyReported = reportedOverage(records, period.subscriptionId, period.periodStart)
  const verifications = countInPeriod(await ctx.store.verifications.list(ctx.orgId), period.periodStart, period.periodEnd)
  const value = overageToReport({ verifications, included: plan?.verificationsIncluded ?? null, alreadyReported })
  if (value === null) return { outcome: 'included_not_set' }
  if (value === 0) return { outcome: 'nothing_to_report' }
  if (!billing.usageReporting()) return { outcome: 'not_configured' }
  const identifier = usageIdentifier(ctx.orgId, period.subscriptionId, period.periodStart, alreadyReported)
  const { periodStart, periodEnd } = period
  const late = ctx.now.toISOString() >= periodEnd
  const written = await ctx.system.atomically(async () => {
    const outcome = await ctx.gateways.billingRecords.append({
      kind: 'usage_reported',
      orgId: ctx.orgId,
      sourceId: identifier,
      customerId: period.customerId,
      subscriptionId: period.subscriptionId,
      periodStart,
      periodEnd,
      value,
    })
    if (outcome === 'recorded') {
      await emit(ctx, {
        subjectType: 'organisation',
        subjectId: ctx.orgId,
        kind: 'billing.usage_reported',
        summary: late ? `Extra verifications reported after the period ended: ${String(value)}` : `Extra verifications reported: ${String(value)}`,
        payload: { identifier, value, periodStart, periodEnd, late },
      })
    }
    return outcome
  })
  /* Another run wrote this report first; that run sends it. */
  if (written === 'duplicate') return { outcome: 'duplicate' }
  await billing.reportUsage({ customerId: period.customerId, value, identifier, at: reportTime(ctx.now, periodEnd) })
  return { outcome: 'reported', value }
}

/**
 * Report verifications over the plan's included number to Stripe as meter
 * events. System context of the organisation only.
 *
 * Each report is written down first (record and event in one write), then
 * sent. Its identifier is the overage already on record before it, so two
 * runs at once compute the same identifier and only one is written; a report
 * written but not sent (Stripe failed, or the run stopped) is sent again with
 * the same identifier and time by the next run, inside
 * USAGE_RESEND_WINDOW_MS. Stripe is therefore never told about more overage
 * than is on record here. A report that could not be sent for longer than the
 * window is not sent again: that under-reports, never over-reports.
 *
 * The tail of a period: verifications between the last run and the period's
 * end would otherwise never be reported, because the next run already sees
 * the next period. So every period that has ended, while a meter event can
 * still be dated inside it (35 days, `MeterEventCreateParams.timestamp`), is
 * reported once more, dated one second before it ended. Whether Stripe puts
 * such usage on the period's invoice, or on the next one when that invoice
 * is already final, is not said in the SDK (open question 151).
 */
export async function reportBillingUsage(ctx: Ctx): Promise<BillingUsageOutcome> {
  requireSystem(ctx)
  const { records, subscription } = await recordsOf(ctx)
  const billing = ctx.gateways.billing
  /* The last report of each subscription may never have reached Stripe: send it again, with its own identifier and time. */
  if (billing.usageReporting()) {
    const lastBySubscription = new Map<string, BillingUsageRecord>()
    for (const record of records) if (record.kind === 'usage_reported') lastBySubscription.set(record.subscriptionId, record)
    for (const last of lastBySubscription.values()) {
      if (ctx.now.getTime() - Date.parse(last.recordedAt) >= USAGE_RESEND_WINDOW_MS) continue
      const at = new Date(Math.min(Date.parse(last.recordedAt), lateReportTime(last.periodEnd).getTime()))
      await billing.reportUsage({ customerId: last.customerId, value: last.value, identifier: last.sourceId, at })
    }
  }
  /* Periods that have ended: their tail. */
  let late = 0
  for (const period of closedPeriods(records, ctx.now)) {
    const result = await reportPeriod(ctx, records, period)
    if (result.outcome === 'reported') late += result.value
  }
  const extra = late > 0 ? { late } : {}
  if (subscription === null || !isLive(subscription.status) || subscription.periodStart === null || subscription.periodEnd === null) return { outcome: 'no_live_subscription', ...extra }
  if (ctx.now.toISOString() >= subscription.periodEnd) return { outcome: 'period_closed', ...extra }
  const fresh = late > 0 ? await ctx.gateways.billingRecords.list(ctx.orgId) : records
  const current = await reportPeriod(ctx, fresh, { subscriptionId: subscription.subscriptionId, customerId: subscription.customerId, planId: subscription.planId, periodStart: subscription.periodStart, periodEnd: subscription.periodEnd })
  return { ...current, ...extra }
}
