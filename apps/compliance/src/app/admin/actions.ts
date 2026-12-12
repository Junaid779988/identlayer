'use server'

import { runAction } from '@/server/action'
import type { FormValues } from '@/components/console/OfficerForm'
import { addDeskOfficer, assignDeskOfficer, confirmDeveloper, openUnclaimedOfficerDocument, createOrganisationForPlatform, markOperatorTaskDone, requestEmergencyAccess, reviewOfficerApproval, setOrganisationEmergencyState } from '@/server/usecases'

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

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** "Confirm developer": a developer that signed itself up may be offered buyer files from now on. The platform person is taken from the session. */
export async function confirmDeveloperAction(orgId: string, values: FormValues) {
  return runAction({ surface: 'admin', revalidate: ['/admin/developers'] }, (ctx) => confirmDeveloper(ctx, { orgId, reason: text(values['reason']) }))
}

/** "Create organisation": a developer or managed service organisation with its first owner. The platform person is taken from the session. */
export async function createOrganisationAction(values: FormValues) {
  return runAction({ surface: 'admin', revalidate: ['/admin', '/admin/desks'] }, (ctx) =>
    createOrganisationForPlatform(ctx, {
      type: text(values['type']) as 'developer',
      name: text(values['name']),
      ownerName: text(values['ownerName']),
      ownerEmail: text(values['ownerEmail']),
    }),
  )
}

/** "Add desk officer": a person who works on a managed service desk, as officer or deputy. */
export async function addDeskOfficerAction(managedOrgId: string, values: FormValues) {
  return runAction({ surface: 'admin', revalidate: ['/admin/desks'] }, (ctx) =>
    addDeskOfficer(ctx, { managedOrgId, name: text(values['name']), email: text(values['email']), role: text(values['role']) as 'officer' }),
  )
}

/** "Record assignment": name a desk officer for a client, make them assisting, or end the assignment, with a written reason. */
export async function assignDeskOfficerAction(managedOrgId: string, values: FormValues) {
  return runAction({ surface: 'admin', revalidate: ['/admin/desks'] }, (ctx) =>
    assignDeskOfficer(ctx, {
      managedOrgId,
      clientOrgId: text(values['clientOrgId']),
      userId: text(values['userId']),
      assignment: text(values['assignment']) as 'named',
      reason: text(values['reason']),
    }),
  )
}

/** "Open, read only": a link of five minutes to one unclaimed officer approval document, the opening logged in the organisation's access log first (leftovers pass). The person is taken from the session. */
export async function openUnclaimedDocumentAction(orgId: string, fileName: string) {
  return runAction({ surface: 'admin' }, (ctx) => openUnclaimedOfficerDocument(ctx, { orgId, fileName }))
}
