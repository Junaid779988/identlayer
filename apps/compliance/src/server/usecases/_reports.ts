/** Shared by the use-cases that turn the engine's required reports into drafts. */
import type { RequiredReport } from '@identlayer/core'
import type { ReportDraftSpec } from '../system'

/**
 * A draft for one required report. Deadlines and gaps are copied from the
 * engine's answer, which takes them from the sector pack. `dueAt` stays null
 * when the pack gives no day count: the console then shows "Deadline not
 * confirmed" or "File without delay", never a made-up date.
 */
export function draftSpec(report: RequiredReport, subject: { dealId: string | null; partyId: string | null }, extra: Record<string, unknown> = {}): ReportDraftSpec {
  const paymentIds = [...new Set(report.triggers.flatMap((trigger) => trigger.paymentIds))].sort()
  return {
    type: report.reportType,
    dealId: subject.dealId,
    partyId: subject.partyId,
    triggerRuleId: report.triggers[0]?.triggerId ?? null,
    dueAt: report.dueOn,
    paymentIds,
    payload: {
      ...extra,
      withoutDelay: report.withoutDelay,
      deadlineConfirmed: report.deadlineConfirmed,
      triggers: report.triggers.map((trigger) => ({
        triggerId: trigger.triggerId,
        explanation: trigger.explanation,
        paymentIds: trigger.paymentIds,
        decisionIds: trigger.decisionIds,
        source: trigger.source,
      })),
      gaps: report.gaps,
      /* The goAML form fields are not known from public sources (open question 10). */
      fields: null,
    },
  }
}
