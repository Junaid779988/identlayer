'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { cancelCheckout, inviteDeveloperMember, openDeveloperBillingPortal, resendInvitation, withdrawInvitation, startDeveloperCheckout, updateNotificationPreferences } from '@/server/usecases'

const options = { surface: 'developer' as const, revalidate: ['/developer/settings'] }
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** "Send invitation": a new admin or viewer of the developer organisation. */
export async function inviteDeveloperMemberAction(values: FormValues) {
  return runAction(options, (ctx) => inviteDeveloperMember(ctx, { email: text(values['email']), role: text(values['role']) as 'viewer' }))
}

/** "Withdraw": the invitation's link stops working and its seat is free again. */
export async function withdrawDeveloperInvitationAction(invitationId: string) {
  return runAction(options, (ctx) => withdrawInvitation(ctx, { invitationId }))
}

/** "Resend": a new link to the address typed again; the old link stops working. */
export async function resendDeveloperInvitationAction(invitationId: string, values: FormValues) {
  return runAction(options, (ctx) => resendInvitation(ctx, { invitationId, email: text(values['email']) }))
}

/** "Save email preferences": the note that a buyer file was shared. */
export async function updateDeveloperNotificationsAction(values: Record<string, boolean>) {
  return runAction(options, (ctx) => updateNotificationPreferences(ctx, typeof values['developerFileShared'] === 'boolean' ? { developerFileShared: values['developerFileShared'] } : {}))
}

export async function startDeveloperCheckoutAction() {
  return runAction(options, (ctx) => startDeveloperCheckout(ctx))
}

export async function openDeveloperPortalAction() {
  return runAction(options, (ctx) => openDeveloperBillingPortal(ctx))
}

/** "Cancel checkout": the open Stripe checkout is expired, so it can be started again. */
export async function cancelDeveloperCheckoutAction() {
  return runAction(options, (ctx) => cancelCheckout(ctx))
}
