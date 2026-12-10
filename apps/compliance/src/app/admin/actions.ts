'use server'

import { runAction } from '@/server/action'
import { markOperatorTaskDone, requestEmergencyAccess, reviewOfficerApproval, setOrganisationEmergencyState } from '@/server/usecases'

const options = { surface: 'admin' as const, revalidate: ['/admin'] }

/** Accept an uploaded officer approval. A check of the document, not a compliance decision. */
export async function acceptApprovalAction(orgId: string, submissionId: string) {
  return runAction(options, (ctx) => reviewOfficerApproval(ctx, { orgId, submissionId, outcome: 'approved' }))
}

/** Return an upload with one of the fixed reasons. */
export async function returnApprovalAction(orgId: string, submissionId: string, reason: string) {
  return runAction(options, (ctx) => reviewOfficerApproval(ctx, { orgId, submissionId, outcome: 'returned', reason: reason as never }))
}

/** Suspend, set read only, or reinstate, with a written reason. */
export async function setEmergencyAction(orgId: string, state: 'active' | 'read_only' | 'suspended', reason: string) {
  return runAction(options, (ctx) => setOrganisationEmergencyState(ctx, { orgId, state, reason }))
}

/** Open emergency access to one organisation's records, read only, for a few hours, with a written reason. The person is taken from the session, never from the form. */
export async function requestEmergencyAccessAction(values: Record<string, string>) {
  return runAction({ surface: 'admin', revalidate: ['/admin/emergency'] }, (ctx) =>
    requestEmergencyAccess(ctx, { orgId: values['orgId'] ?? '', reason: values['reason'] ?? '', hours: values['hours'] ?? '' }),
  )
}

/** Record an operator task as done: a new event on the platform's record, never a change to the task. The operator is taken from the session. */
export async function markOperatorTaskDoneAction(taskId: string) {
  return runAction({ surface: 'admin', revalidate: ['/admin/operator'] }, (ctx) => markOperatorTaskDone(ctx, { taskId }))
}
