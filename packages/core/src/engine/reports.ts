// requiredReports: the reports a deal calls for. Threshold reports come from
// the pack's triggers. Suspicion reports come only from an officer's recorded
// decision: this function never creates an STR or a SAR on its own, whatever
// the data looks like. Nothing here files anything.

import type { ReportTypeCode, SanctionsRule, SectorPack } from '../sectors/types'
import { addBusinessDays } from './businessDays'
import type { BusinessCalendar } from './businessDays'
import { assertBuilt } from './guard'
import { evaluateTriggers } from './triggers'
import type {
  DealInput,
  EngineGap,
  FiredTrigger,
  IsoDate,
  OfficerDecision,
  PaymentInput,
  TriggerContext,
} from './types'

/** A deal with its payments. */
export interface DealFile extends DealInput {
  payments: PaymentInput[]
}

export interface RequiredReport {
  reportType: ReportTypeCode
  /** The triggers behind the report. Several triggers of one type on one deal make one report. */
  triggers: FiredTrigger[]
  /** The earliest date due among the triggers. Null when no trigger has a day count. */
  dueOn: IsoDate | null
  /** True when the source says to file without delay. There is no countdown. */
  withoutDelay: boolean
  /** False when the deadline rests on an unconfirmed rule, or there is none. */
  deadlineConfirmed: boolean
  /** Only an officer may see suspicion and sanctions reports. Threshold reports are officer work too. */
  officerOnly: true
  gaps: EngineGap[]
}

export interface SanctionsAction {
  ruleId: string
  decisionId: string
  partyId: string
  action: SanctionsRule['action']
  text: string
  source: SanctionsRule['source']
}

export interface RequiredReports {
  reports: RequiredReport[]
  /** What the pack says must happen on a confirmed match, such as freezing without delay. */
  sanctionsActions: SanctionsAction[]
  gaps: EngineGap[]
  /**
   * The whole result is for the officer. Reports, sanctions actions and gaps
   * all show that a report or a freeze is in hand, so none of it may reach
   * agents, buyers, sellers or developers.
   */
  officerOnly: true
}

export interface ReportContext extends TriggerContext {
  /** Used to count business days for any deadline with a day count. */
  calendar?: BusinessCalendar
}

function gapsFor(pack: SectorPack, openQuestions: number[]): EngineGap[] {
  return openQuestions.map((number) => ({
    code: `open_question_${number}`,
    text: pack.gaps.find((gap) => gap.openQuestion === number)?.text ?? `See open question ${number}.`,
    openQuestion: number,
  }))
}

function hasOfficer(decision: OfficerDecision): boolean {
  return typeof decision.officerUserId === 'string' && decision.officerUserId.trim() !== ''
}

function dedupeGaps(gaps: EngineGap[]): EngineGap[] {
  const seen = new Set<string>()
  return gaps.filter((gap) => {
    const key = `${gap.code}|${gap.text}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function toReport(reportType: ReportTypeCode, triggers: FiredTrigger[]): RequiredReport {
  const dates = triggers.map((trigger) => trigger.dueOn).filter((date): date is IsoDate => date !== null).sort()
  return {
    reportType,
    triggers,
    dueOn: dates[0] ?? null,
    withoutDelay: triggers.some((trigger) => trigger.deadline?.kind === 'without_delay'),
    deadlineConfirmed: triggers.some((trigger) => trigger.deadlineConfirmed),
    officerOnly: true,
    gaps: dedupeGaps(triggers.flatMap((trigger) => trigger.gaps)),
  }
}

/**
 * Combines the deal's threshold triggers with the officer's recorded
 * decisions. A suspicion decision gives an STR or a SAR, as the officer chose.
 * A sanctions match decision gives the pack's sanctions reports and actions.
 * With no decisions, no suspicion report is ever returned.
 */
export function requiredReports(
  deal: DealFile,
  decisions: OfficerDecision[],
  pack: SectorPack,
  context: ReportContext = {},
): RequiredReports {
  assertBuilt(pack)
  const evaluation = evaluateTriggers(deal, deal.payments, pack, context)
  const reports: RequiredReport[] = []
  const sanctionsActions: SanctionsAction[] = []
  const gaps: EngineGap[] = [...evaluation.gaps]
  const seenDecisions = new Set<string>()

  // One report per type for the threshold triggers on this deal.
  const byType = new Map<ReportTypeCode, FiredTrigger[]>()
  for (const fired of evaluation.fired) {
    const list = byType.get(fired.reportType) ?? []
    list.push(fired)
    byType.set(fired.reportType, list)
  }
  for (const [reportType, triggers] of byType) reports.push(toReport(reportType, triggers))

  for (const decision of decisions) {
    // A decision passed twice gives one report, not two.
    const decisionKey = `${decision.kind}|${decision.id}`
    if (seenDecisions.has(decisionKey)) continue
    seenDecisions.add(decisionKey)

    // Nothing is raised on a decision that no named officer recorded.
    const actionable =
      decision.kind === 'suspicion' || decision.decision === 'confirmed' || decision.decision === 'partial'
    if (actionable && !hasOfficer(decision)) {
      gaps.push({
        code: 'decision_without_officer',
        text: `Decision ${decision.id} names no officer, so nothing was raised from it. A named officer must record the decision.`,
      })
      continue
    }

    if (decision.kind === 'suspicion') {
      const trigger = pack.triggers.find(
        (candidate) =>
          candidate.condition.kind === 'officer_flagged_suspicion' && candidate.reportType === decision.reportType,
      )
      if (!trigger) continue
      reports.push(
        toReport(trigger.reportType, [
          {
            triggerId: trigger.id,
            reportType: trigger.reportType,
            paymentIds: [],
            decisionIds: [decision.id],
            deadline: trigger.deadline,
            dueOn: null,
            deadlineConfirmed: (trigger.deadlineSource ?? trigger.source).kind === 'guidance',
            explanation: `An officer recorded a suspicion on ${decision.decidedOn}. File without delay. The sources give no number of days.`,
            gaps: gapsFor(pack, trigger.openQuestions),
            source: trigger.source,
          },
        ]),
      )
      continue
    }

    if (decision.decision !== 'confirmed' && decision.decision !== 'partial') continue
    const matchKind = decision.decision
    for (const rule of pack.sanctionsRules) {
      if (rule.onDecision !== matchKind) continue
      sanctionsActions.push({
        ruleId: rule.id,
        decisionId: decision.id,
        partyId: decision.partyId,
        action: rule.action,
        text: rule.text,
        source: rule.source,
      })
    }
    for (const trigger of pack.triggers) {
      if (trigger.condition.kind !== 'sanctions_match_decision' || trigger.condition.decision !== matchKind) continue
      const deadline = trigger.deadline
      const confirmed = trigger.source.kind === 'guidance' && (trigger.deadlineSource ?? trigger.source).kind === 'guidance'
      let dueOn: IsoDate | null = null
      let explanation = trigger.text
      if (deadline?.kind === 'business_days' && decision.decidedOn) {
        dueOn = addBusinessDays(decision.decidedOn, deadline.days, context.calendar)
        explanation = `${trigger.text} Counting ${deadline.days} business days from the decision on ${decision.decidedOn} gives ${dueOn}.`
      }
      if (trigger.source.kind === 'unconfirmed') {
        explanation = `${explanation} Not confirmed by any source read: ${trigger.source.note}`
      } else if (!confirmed) {
        explanation = `${explanation} The deadline is not confirmed by any source read.`
      }
      if (deadline?.kind === 'business_days' && !decision.decidedOn) {
        explanation = `${explanation} The date of the decision is not recorded, so no date due could be counted.`
      }
      reports.push(
        toReport(trigger.reportType, [
          {
            triggerId: trigger.id,
            reportType: trigger.reportType,
            paymentIds: [],
            decisionIds: [decision.id],
            deadline,
            dueOn,
            deadlineConfirmed: confirmed,
            explanation,
            gaps: gapsFor(pack, trigger.openQuestions),
            source: trigger.source,
          },
        ]),
      )
    }
  }

  return { reports, sanctionsActions, gaps: dedupeGaps(gaps), officerOnly: true }
}
