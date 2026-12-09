'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { getCaller } from '@/server/session'
import { approveSecondFactorReset, changeRole, inviteMember } from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** "Send invitation". */
export async function inviteMemberAction(values: FormValues) {
  return runAction({ surface: 'workspace', revalidate: ['/app/team'] }, async (ctx) =>
    inviteMember(ctx, { email: text(values['email']), role: text(values['role']) as 'agent' }),
  )
}

/** "Change role". */
export async function changeRoleAction(membershipId: string, values: FormValues) {
  return runAction({ surface: 'workspace', revalidate: ['/app/team'] }, async (ctx) => changeRole(ctx, { membershipId, role: text(values['role']) as 'agent' }))
}

/**
 * "Approve reset": another owner, past their own second factor, approves a
 * person's request to reset a lost authenticator app. The assurance level
 * comes from the session, never from the browser.
 */
export async function approveSecondFactorResetAction(membershipId: string) {
  return runAction({ surface: 'workspace', revalidate: ['/app/team'] }, async (ctx) => {
    const caller = await getCaller()
    return approveSecondFactorReset(ctx, { membershipId }, { aal: caller?.aal ?? 'aal1' })
  })
}
