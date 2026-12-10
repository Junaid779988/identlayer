'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { flagSuspicion, markReportFiled, markReportReady } from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const PATHS = ['/console', '/console/queue', '/console/reports']

/**
 * "Raise a report": an officer flags a suspicion and a draft is created. The
 * subject is one choice in the form, `deal:<id>` or `party:<id>`.
 */
export async function raiseReportAction(values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    const subject = text(values['subject'])
    const cut = subject.indexOf(':')
    const kind = subject.slice(0, cut)
    const id = subject.slice(cut + 1)
    const created = await flagSuspicion(ctx, {
      reportType: text(values['reportType']) as never,
      dealId: kind === 'deal' && id !== '' ? id : null,
      partyId: kind === 'party' && id !== '' ? id : null,
      reason: text(values['reason']),
    })
    return { reportId: created.report.id }
  })
}

/**
 * "Raise a report" on a decision or party page. The subject is the page's
 * own record, bound in by the screen; flagSuspicion looks it up in the
 * brokerage's own records and refuses anyone but the named officer.
 */
export async function raiseReportAboutAction(subjectType: 'deal' | 'party', subjectId: string, values: FormValues) {
  const record = subjectType === 'deal' ? `/console/decisions/${encodeURIComponent(subjectId)}` : `/console/parties/${encodeURIComponent(subjectId)}`
  return runAction({ surface: 'console', revalidate: [...PATHS, record] }, async (ctx) => {
    const created = await flagSuspicion(ctx, {
      reportType: text(values['reportType']) as never,
      dealId: subjectType === 'deal' ? text(subjectId) || null : null,
      partyId: subjectType === 'party' ? text(subjectId) || null : null,
      reason: text(values['reason']),
    })
    return { reportId: created.report.id }
  })
}

/** "Mark ready to file". */
export async function markReportReadyAction(reportId: string, _values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    await markReportReady(ctx, { reportId })
    return { ready: true as const }
  })
}

/** "Mark as filed in goAML": the officer filed in goAML themselves and records the reference they were given. */
export async function markReportFiledAction(reportId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    await markReportFiled(ctx, { reportId, goamlReference: text(values['goamlReference']), filedOn: text(values['filedOn']) })
    return { filed: true as const }
  })
}
