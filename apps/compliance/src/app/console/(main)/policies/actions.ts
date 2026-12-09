'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { approvePolicy, type ApprovePolicyInput } from '@/server/usecases'

const text = (value: string | string[] | undefined): string => (typeof value === 'string' ? value.trim() : '')

/** "Approve policy": the named officer approves the newest version of a topic's policy. */
export async function approvePolicyAction(topicId: ApprovePolicyInput['topicId'], versionId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: ['/console/policies', `/console/policies/${topicId}`] }, (ctx) =>
    approvePolicy(ctx, {
      topicId,
      versionId,
      seniorManagement: { name: text(values['smName']), role: text(values['smRole']), approvedOn: text(values['smDate']) },
    }),
  )
}
