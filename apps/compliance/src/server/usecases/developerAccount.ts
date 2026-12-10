/**
 * A developer organisation's own account (brief, section 7.6: "Developer
 * portal ... settings"; section 5: developers manage "Billing and team: Own
 * org"): its team invitations and its billing hook.
 *
 * Team: an owner or admin invites a person by name and email as an admin or
 * a viewer. The account is made through the accounts gateway (local mode: an
 * account on this computer; supabase mode: Supabase Auth's invitation email,
 * landing on /auth/callback), and the membership and its event are one
 * write. If that write fails the account is taken back (_undo.ts). Seats are
 * checked against the live subscription, as for a brokerage.
 *
 * Billing: the developer plan in src/config/plans.ts through the same billing
 * gateway as a brokerage (Stripe checkout and the customer portal, from the
 * installed SDK; see gateways/billing-stripe.ts for the cited types). The
 * webhook records the subscription by organisation, whatever its type. No
 * amount is set in code: "Price not set" until Stripe holds one.
 */
import { currentSubscription, isLive, seatCheck, type Role } from '@identlayer/core'
import { z } from 'zod'
import billingWords from '../../messages/en/billing.json'
import { NotConfiguredError, type BillingInvoice } from '../gateways/types'
import { demoDisplayName } from '../personas'
import type { TeamInvitation } from '../system-account'
import { openCheckoutFor, pendingCheckoutOf, plansWithAmounts, seatsUsed, type PendingCheckoutView } from './billingAccount'
import { sendInvitation } from './invitations'
import { emit, notPermitted, organisation, parse, requireUser, UseCaseError, type Ctx, type UserActor } from './_ctx'

export const DEVELOPER_INVITE_ROLES = ['admin', 'viewer'] as const satisfies readonly Role[]
export type DeveloperInviteRole = (typeof DEVELOPER_INVITE_ROLES)[number]

function requireDeveloperMember(ctx: Ctx): UserActor {
  const user = requireUser(ctx)
  if (user.orgType !== 'developer' || user.orgId !== ctx.orgId) throw notPermitted()
  return user
}

function requireDeveloperManager(ctx: Ctx): UserActor {
  const user = requireDeveloperMember(ctx)
  if (user.role !== 'owner' && user.role !== 'admin') throw notPermitted()
  return user
}

function requireDeveloperOwner(ctx: Ctx): UserActor {
  const user = requireDeveloperMember(ctx)
  if (user.role !== 'owner') throw notPermitted()
  return user
}

async function nameOf(ctx: Ctx, userId: string): Promise<string | null> {
  const demo = demoDisplayName(userId)
  if (demo !== null) return demo
  try {
    const found = (await ctx.gateways.accounts.get(userId))?.displayName.trim() ?? ''
    return found.length > 0 ? found : null
  } catch {
    return null
  }
}

/* Team --------------------------------------------------------------------- */

export interface DeveloperTeamView {
  members: Array<{ membershipId: string; name: string | null; role: Role; isYou: boolean; joinedAt: string }>
  canInvite: boolean
  /** For the owner and admins only: every invitation with its state, newest first. */
  invitations: TeamInvitation[]
  /** Owner only: the billing section shows. */
  canBill: boolean
}

export async function developerTeam(ctx: Ctx): Promise<DeveloperTeamView> {
  const user = requireDeveloperMember(ctx)
  const rows = await ctx.store.memberships.list(ctx.orgId)
  const order: readonly Role[] = ['owner', 'admin', 'officer', 'deputy_officer', 'agent', 'viewer']
  const members = []
  for (const row of [...rows].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || (a.createdAt < b.createdAt ? -1 : 1))) {
    members.push({ membershipId: row.id, name: await nameOf(ctx, row.userId), role: row.role, isYou: row.userId === user.userId, joinedAt: row.createdAt })
  }
  const canInvite = user.role === 'owner' || user.role === 'admin'
  return { members, canInvite, invitations: canInvite ? await ctx.system.invitationsOf(ctx.orgId, ctx.now) : [], canBill: user.role === 'owner' }
}

export const inviteDeveloperMemberInput = z.object({
  email: z.email().max(254),
  role: z.enum(DEVELOPER_INVITE_ROLES),
})
export type InviteDeveloperMemberInput = z.input<typeof inviteDeveloperMemberInput>

/**
 * Invite a person to the developer organisation as an admin or a viewer: a
 * pending invitation and the email with its single-use link, as for a
 * brokerage (sendInvitation in ./invitations.ts). The membership is made when
 * they accept it after signing up or signing in with the same address.
 */
export async function inviteDeveloperMember(ctx: Ctx, input: InviteDeveloperMemberInput): Promise<{ invited: true; invitationId: string }> {
  requireDeveloperManager(ctx)
  const data = parse(inviteDeveloperMemberInput, input)
  const { invitationId } = await sendInvitation(ctx, { email: data.email, role: data.role })
  return { invited: true, invitationId }
}

/* Billing ------------------------------------------------------------------ */

export interface DeveloperBillingView {
  planId: string
  monthlyPriceAed: number | null
  checkoutReady: boolean
  subscription: { status: string; live: boolean; seatsTaken: number; seatsBought: number | null; periodEnd: string | null } | null
  invoices: BillingInvoice[]
  gateway: 'not_configured' | 'stripe'
  portalOpen: boolean
  /** A checkout started and not yet paid, closed or run out; the owner can cancel it. */
  pendingCheckout: PendingCheckoutView | null
}

const developerPlan = (ctx: Ctx) => ctx.gateways.billing.plans().find((plan) => plan.nameKey === 'developer') ?? null

export async function developerBilling(ctx: Ctx): Promise<DeveloperBillingView> {
  requireDeveloperOwner(ctx)
  const plan = developerPlan(ctx)
  if (plan === null) throw new UseCaseError('not_configured', 'No developer plan')
  const offer = (await plansWithAmounts(ctx.gateways.billing)).find((item) => item.id === plan.id)
  const records = await ctx.gateways.billingRecords.list(ctx.orgId)
  const subscription = currentSubscription(records)
  const taken = await seatsUsed(ctx)
  const seats = subscription === null ? null : seatCheck(subscription, taken)
  const gateway = ctx.gateways.billing.mode
  return {
    planId: plan.id,
    monthlyPriceAed: offer?.monthlyPriceAed ?? null,
    checkoutReady: offer?.checkoutReady ?? false,
    subscription:
      subscription === null
        ? null
        : { status: subscription.status, live: isLive(subscription.status), seatsTaken: taken, seatsBought: seats?.limit ?? null, periodEnd: subscription.periodEnd },
    invoices: await ctx.gateways.billing.invoices(subscription?.customerId ?? null),
    gateway,
    /* The portal needs billing connected and a Stripe customer on record; otherwise its button is not shown. */
    portalOpen: gateway === 'stripe' && subscription !== null,
    pendingCheckout: pendingCheckoutOf(records, ctx.now),
  }
}

/** Stripe checkout for the developer plan, for as many seats as the organisation has people. Closed until its price id is set. */
export async function startDeveloperCheckout(ctx: Ctx): Promise<{ url: string }> {
  requireDeveloperOwner(ctx)
  const plan = developerPlan(ctx)
  if (plan === null) throw new UseCaseError('not_configured', 'No developer plan')
  await organisation(ctx)
  return openCheckoutFor(ctx, plan.id, `${ctx.baseUrl}/developer/settings`)
}

export async function openDeveloperBillingPortal(ctx: Ctx): Promise<{ url: string }> {
  requireDeveloperOwner(ctx)
  if (ctx.gateways.billing.mode !== 'stripe') throw new UseCaseError('not_configured', 'The billing portal opens once billing is set up')
  const subscription = currentSubscription(await ctx.gateways.billingRecords.list(ctx.orgId))
  if (subscription === null) throw new UseCaseError('blocked', 'No payment details yet', [billingWords.errors.noCustomer])
  try {
    return await ctx.gateways.billing.openPortal({ customerId: subscription.customerId, returnUrl: `${ctx.baseUrl}/developer/settings` })
  } catch (error) {
    if (error instanceof NotConfiguredError) throw new UseCaseError('not_configured', 'The billing portal opens once billing is set up')
    throw error
  }
}
