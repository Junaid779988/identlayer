'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { inviteDeveloperMember, openDeveloperBillingPortal, startDeveloperCheckout, updateNotificationPreferences } from '@/server/usecases'

const options = { surface: 'developer' as const, revalidate: ['/developer/settings'] }
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** "Send invitation": a new admin or viewer of the developer organisation. */
export async function inviteDeveloperMemberAction(values: FormValues) {
  return runAction(options, (ctx) => inviteDeveloperMember(ctx, { name: text(values['name']), email: text(values['email']), role: text(values['role']) as 'viewer' }))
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
