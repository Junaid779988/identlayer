'use server'

import { runAction } from '@/server/action'
import { reviewOfficerApproval, setOrganisationEmergencyState } from '@/server/usecases'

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
