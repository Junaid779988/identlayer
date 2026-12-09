'use server'

import { redirect } from 'next/navigation'
import type { FormValues } from '@/components/console/OfficerForm'
import { runAction, type ActionResult } from '@/server/action'
import { clearDeskClientInSession, deskClientInSession } from '@/server/desk-session'
import { deskMarkReportFiled, deskMarkReportReady, deskRecordDecision, deskRecordMatchDecision, type Ctx } from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const PATHS = ['/desk', '/desk/queue', '/desk/console']

/**
 * Runs work in the client in the session, through the desk's own context.
 * The organisation never comes from the browser: it is the one the officer
 * opened, and the use-case checks the assignment again.
 */
async function inClient<T>(revalidate: readonly string[], work: (ctx: Ctx) => Promise<T>): Promise<ActionResult<T>> {
  const session = await deskClientInSession()
  if (session.orgId === undefined) return { ok: false, code: 'not_found', message: 'No client is open', details: [] }
  return runAction({ surface: 'desk', orgId: session.orgId, revalidate: [...PATHS, ...revalidate] }, work)
}

/** "Record decision" on a deal in the client console. */
export async function deskRecordDecisionAction(dealId: string, values: FormValues) {
  return inClient([`/desk/console/decisions/${encodeURIComponent(dealId)}`], (ctx) =>
    deskRecordDecision(ctx, { subjectType: 'deal', subjectId: dealId, decision: text(values['decision']) as never, reason: text(values['reason']) }),
  )
}

/** "Record decision" on a possible match in the client console. */
export async function deskRecordMatchDecisionAction(partyId: string, listEntryReference: string, dealId: string | null, values: FormValues) {
  return inClient([], (ctx) => deskRecordMatchDecision(ctx, { partyId, listEntryReference, dealId, decision: text(values['decision']) as never, reason: text(values['reason']) }))
}

/** "Mark ready to file" in the client console. */
export async function deskMarkReportReadyAction(reportId: string, _values: FormValues) {
  return inClient([`/desk/console/reports/${encodeURIComponent(reportId)}`], (ctx) => deskMarkReportReady(ctx, { reportId }))
}

/** "Record filing" in the client console. */
export async function deskMarkReportFiledAction(reportId: string, values: FormValues) {
  return inClient([`/desk/console/reports/${encodeURIComponent(reportId)}`], (ctx) => deskMarkReportFiled(ctx, { reportId, goamlReference: text(values['goamlReference']), filedOn: text(values['filedOn']) }))
}

/** "Back to the desk": the client leaves the session. */
export async function closeDeskClientAction(): Promise<void> {
  await clearDeskClientInSession()
  redirect('/desk/queue')
}
