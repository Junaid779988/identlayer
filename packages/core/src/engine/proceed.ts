// canProceed: what stands in the way of a decision to proceed, and which
// decisions an officer may choose from. It never decides. The return value
// has no "approved" field on purpose: a named officer records the decision.

import type { ProceedRule, RiskRating, RuleSource, SectorPack } from '../sectors/types'
import { addBusinessDays, parseIsoDate } from './businessDays'
import type { BusinessCalendar } from './businessDays'
import type { CddCompleteness } from './cdd'
import { assertBuilt } from './guard'
import type { IsoDate, PaymentInput, SanctionsMatchDecision } from './types'

export type OfficerChoice = 'proceed' | 'proceed_after_enhanced_checks' | 'decline' | 'exit_relationship'

export interface ReportHold {
  reportType: 'HRC' | 'HRCA'
  /** The date the report was made to the FIU. */
  reportedOn: IsoDate
  /** True when the FIU objected within the period. */
  fiuObjected?: boolean
}

export interface ProceedSubject {
  /** The current risk rating, from assessRisk(). */
  rating: RiskRating
  /** How many enhanced checks are recorded for the subject. */
  enhancedChecksRecorded: number
  /** One result per party whose checks must be complete, from cddCompleteness(). */
  cdd: CddCompleteness[]
  payments: PaymentInput[]
  sanctionsDecisions?: SanctionsMatchDecision[]
  /** High-risk country reports already made on this subject. */
  holds?: ReportHold[]
  /**
   * High-risk country reports the subject calls for that have not been made
   * to the FIU yet, for example an HRC that requiredReports() returned. The
   * hold cannot start before the report, so each one blocks.
   */
  reportsNotYetMade?: ReportHold['reportType'][]
  /** Today's date. Needed only when `holds` is not empty. */
  asOf?: IsoDate
  calendar?: BusinessCalendar
}

export interface Blocker {
  ruleId: string
  kind: ProceedRule['kind']
  /** Plain English, ready to show to the officer. */
  text: string
  /** True when nothing the officer records can lift the block. */
  absolute: boolean
  /**
   * 'officer_only' blockers show that a sanctions match or a report to the
   * FIU exists. They must never reach agents, buyers, sellers or developers.
   */
  visibility: 'all' | 'officer_only'
  source: RuleSource
}

export interface ProceedOptions {
  blockers: Blocker[]
  /** The decisions the officer may record now. The engine never records one. */
  officerMayChoose: OfficerChoice[]
}

/**
 * The blockers safe to show outside the officer's view. Drops every blocker
 * that would reveal a sanctions match or a report to the FIU.
 *
 * `ratingShown` is the rating the viewer is shown, from
 * assessmentVisibleToAll(). The high-rating blocker is dropped unless that
 * rating is itself high: otherwise it would tell the viewer that the real
 * rating is higher than the one they see, which gives a hidden reason away.
 */
export function blockersVisibleToAll(options: ProceedOptions, ratingShown: RiskRating): Blocker[] {
  return options.blockers.filter(
    (blocker) =>
      blocker.visibility === 'all' && (blocker.kind !== 'high_rating_needs_enhanced_checks' || ratingShown === 'high'),
  )
}

/**
 * The first date a reported high-risk country transaction may go ahead:
 * the given number of working days after the report. Counting starts on the
 * working day after the report. The FIU must also not have objected.
 */
export function holdUntil(reportedOn: IsoDate, workingDays: number, calendar: BusinessCalendar = {}): IsoDate {
  return addBusinessDays(reportedOn, workingDays, calendar)
}

export function canProceed(subject: ProceedSubject, pack: SectorPack): ProceedOptions {
  assertBuilt(pack)
  const blockers: Blocker[] = []
  const block = (rule: ProceedRule, detail?: string): void => {
    blockers.push({
      ruleId: rule.id,
      kind: rule.kind,
      text: detail ? `${rule.text} ${detail}` : rule.text,
      absolute: rule.absolute,
      visibility: rule.visibility,
      source: rule.source,
    })
  }

  for (const rule of pack.proceedRules) {
    switch (rule.kind) {
      case 'high_rating_needs_enhanced_checks': {
        if (subject.rating === 'high' && subject.enhancedChecksRecorded < 1) block(rule)
        break
      }
      case 'cdd_incomplete': {
        if (subject.cdd.length === 0) {
          // No results is not the same as nothing missing.
          block(rule, 'No results of customer checks were given for any party.')
          break
        }
        const open = subject.cdd.filter((result) => !result.complete)
        if (open.length === 0) break
        const count = open.reduce((sum, result) => sum + result.missing.length, 0)
        block(rule, `${count === 1 ? 'One item is' : `${count} items are`} missing.`)
        break
      }
      case 'anonymity_enhanced_payment': {
        const flagged = subject.payments.filter((payment) => payment.anonymityEnhanced === true)
        if (flagged.length > 0) block(rule)
        break
      }
      case 'confirmed_sanctions_match': {
        if ((subject.sanctionsDecisions ?? []).some((decision) => decision.decision === 'confirmed')) block(rule)
        break
      }
      case 'sanctions_match_unresolved': {
        const open = (subject.sanctionsDecisions ?? []).filter((decision) => decision.decision === 'undecided')
        if (open.length > 0) {
          block(rule, `${open.length === 1 ? 'One possible match is' : `${open.length} possible matches are`} waiting for a decision.`)
        }
        break
      }
      case 'partial_match_suspended': {
        // A partial match stays suspended until the Executive Office says to
        // cancel the suspension. An instruction to freeze keeps it blocked.
        const partial = (subject.sanctionsDecisions ?? []).filter(
          (decision) => decision.decision === 'partial' && decision.executiveOfficeInstruction !== 'cancel_suspension',
        )
        if (partial.length === 0) break
        const freeze = partial.filter((decision) => decision.executiveOfficeInstruction === 'implement_freeze').length
        block(
          rule,
          freeze > 0
            ? 'The Executive Office has said to freeze.'
            : 'No reply from the Executive Office is recorded yet.',
        )
        break
      }
      case 'high_risk_country_hold': {
        for (const reportType of [...new Set(subject.reportsNotYetMade ?? [])]) {
          const report = pack.reportTypes.find((candidate) => candidate.code === reportType)
          if (!report?.holdAfterReporting) continue
          block(rule, `The ${reportType} report has not been made yet, so the hold has not started.`)
        }
        for (const hold of subject.holds ?? []) {
          const report = pack.reportTypes.find((candidate) => candidate.code === hold.reportType)
          const days = report?.holdAfterReporting?.workingDays
          if (days === undefined) continue
          if (hold.fiuObjected) {
            block(rule, 'The FIU has objected.')
            continue
          }
          if (subject.asOf === undefined) throw new Error('canProceed needs asOf when a report hold is given')
          const until = holdUntil(hold.reportedOn, days, subject.calendar)
          if (parseIsoDate(subject.asOf).getTime() < parseIsoDate(until).getTime()) {
            const holidays = (subject.calendar?.holidays ?? []).length > 0
            block(
              rule,
              `Reported on ${hold.reportedOn}. The hold runs until ${until}.${holidays ? '' : ' No public holidays were given, so check the date against the holiday calendar.'}`,
            )
          }
        }
        break
      }
    }
  }

  const officerMayChoose: OfficerChoice[] = []
  if (blockers.length === 0) {
    officerMayChoose.push(subject.rating === 'high' ? 'proceed_after_enhanced_checks' : 'proceed')
  }
  officerMayChoose.push('decline', 'exit_relationship')
  return { blockers, officerMayChoose }
}
