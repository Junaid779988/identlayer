'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { changeRole, inviteMember } from '@/server/usecases'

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
