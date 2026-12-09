/**
 * The engagement workspace (M13): what the screens of a corporate service
 * provider (ae.csp) and of an accountant or auditor (ae.auditors) need from
 * their packs, as pure functions. One workspace serves both: everything that
 * differs between the two sectors is read from the pack.
 *
 * Nothing here states a rule of its own. The covered services, the controls,
 * the red flags, the risk factors and the reporting path are read from the
 * packs (../sectors/ae-csp.ts and ../sectors/ae-auditors.ts), which cite their
 * rows of docs/regulatory/requirements.json. Where a pack gives no deadline,
 * the route says "not confirmed" with the numbers of its open questions, and
 * nothing is filled in.
 *
 * The officer's own entries on an engagement (red flags, controls confirmed)
 * are kept like the compliance programme (./programme-records.ts) and the
 * dealer's supplier files (./dealer.ts): as rows of the append-only
 * `riskAssessments` collection, here with `subjectType: 'engagement'` and a
 * subject id of `engagement:<dealId>`, so they never mix with a party's own
 * risk assessments. That collection has no update and no remove, and
 * maskOfficerMaterial already hides it from everyone outside compliance and
 * refuses their writes. A red flag is officer-only: the pack's guidance has
 * the officer weigh recorded flags to decide whether to report, so the fact
 * that one exists must not reach staff (brief, section 2 rule 3).
 */
import { AE_AUDITORS_REPORTING_CARVE_OUT, type AeAuditorsCarveOutStatement, AE_AUDITORS_ENGAGEMENT_EXPECTATIONS } from '../sectors/ae-auditors'
import { AE_CSP_SERVICE_CONTROLS, type AeCspServiceId } from '../sectors/ae-csp'
import type { DeadlineStart, PartyKind, RedFlag, RedFlagCategory, ReportTypeCode, RiskFactor, RuleSource, SectorPack, SectorPackId } from '../sectors/types'
import type { NewStoreRow, RiskAssessmentRow } from './store'

/* Which packs ---------------------------------------------------------------- */

/** The packs whose businesses work in engagements. */
export const ENGAGEMENT_PACK_IDS = ['ae.csp', 'ae.auditors'] as const satisfies readonly SectorPackId[]
export type EngagementPackId = (typeof ENGAGEMENT_PACK_IDS)[number]

export function isEngagementPackId(id: string | null | undefined): id is EngagementPackId {
  return (ENGAGEMENT_PACK_IDS as readonly string[]).includes(id ?? '')
}

/* Covered services ----------------------------------------------------------- */

/** One service or activity that brings an engagement under the rules, with the scope rule it comes from. */
export interface EngagementService {
  /** The activity id of the pack's scope rule, for example `formation_agent`. */
  id: string
  text: string
  /** The id of the scope rule, for example `scope.company_and_trust_services`. */
  scopeRuleId: string
  source: RuleSource
  supportingSources: RuleSource[]
}

/** The pack's covered services or activities, in the order the cited article lists them. */
export function engagementServices(pack: SectorPack): EngagementService[] {
  return pack.scope.flatMap((rule) =>
    rule.activities.map((activity) => ({
      id: activity.id,
      text: activity.text,
      scopeRuleId: rule.id,
      source: rule.source,
      supportingSources: rule.supportingSources ?? [],
    })),
  )
}

/** The service, when the id names one of the pack's covered services. Null otherwise. */
export function engagementService(pack: SectorPack, serviceId: string): EngagementService | null {
  return engagementServices(pack).find((service) => service.id === serviceId) ?? null
}

/* Controls per service --------------------------------------------------------- */

export type EngagementControlKind = 'before_acceptance' | 'monitoring' | 'governance' | 'own_duty'

/** What the sources expect on an engagement beyond the checks the engine runs. The officer confirms each one. */
export interface EngagementControl {
  id: string
  kind: EngagementControlKind
  /** How strongly the cited row puts it, where the pack records it. Null where the pack does not. */
  strength: 'must' | 'should' | 'example' | null
  text: string
  source: RuleSource
}

/**
 * The controls for one service. For a corporate service provider they are set
 * per service (AE_CSP_SERVICE_CONTROLS). For an accountant the guidance does
 * not tie them to the activities, so every engagement gets the same list
 * (AE_AUDITORS_ENGAGEMENT_EXPECTATIONS). An unknown service, or a pack that
 * has none, gets an empty list.
 */
export function engagementControls(pack: SectorPack, serviceId: string): EngagementControl[] {
  if (engagementService(pack, serviceId) === null) return []
  if (pack.id === 'ae.csp') {
    const controls = AE_CSP_SERVICE_CONTROLS[serviceId as AeCspServiceId] ?? []
    return controls.map((control) => ({ id: control.id, kind: control.kind, strength: null, text: control.text, source: control.source }))
  }
  if (pack.id === 'ae.auditors') {
    return AE_AUDITORS_ENGAGEMENT_EXPECTATIONS.map((item) => ({ id: item.id, kind: item.kind, strength: item.strength, text: item.text, source: item.source }))
  }
  return []
}

/* Risk ------------------------------------------------------------------------- */

/** A fact the officer records because data alone cannot show it, as the pack's risk factors read it. */
export interface EngagementObservation {
  code: string
  factorId: string
  /** The factor's own reason, from the pack. */
  reason: string
  source: RuleSource
}

/** The observation codes the pack's risk factors read, in the pack's order. A code read by more than one factor is listed once, under the first. */
export function engagementObservations(pack: SectorPack): EngagementObservation[] {
  const seen = new Set<string>()
  const out: EngagementObservation[] = []
  const visit = (factor: RiskFactor, condition: RiskFactor['condition']): void => {
    if (condition.kind === 'observation') {
      if (seen.has(condition.code)) return
      seen.add(condition.code)
      out.push({ code: condition.code, factorId: factor.id, reason: factor.reason, source: factor.source })
    } else if (condition.kind === 'any_of') {
      for (const inner of condition.conditions) visit(factor, inner)
    }
  }
  for (const factor of pack.riskFactors) visit(factor, factor.condition)
  return out
}

/* Red flags -------------------------------------------------------------------- */

export interface EngagementRedFlagGroup {
  category: RedFlagCategory
  /** The guidance's own sub-heading. */
  group: string
  flags: RedFlag[]
}

/** The pack's red flags, grouped under the guidance's own sub-headings, in the pack's order. */
export function engagementRedFlags(pack: SectorPack): EngagementRedFlagGroup[] {
  const groups: EngagementRedFlagGroup[] = []
  for (const flag of pack.redFlags) {
    const last = groups[groups.length - 1]
    if (last && last.group === flag.group && last.category === flag.category) last.flags.push(flag)
    else groups.push({ category: flag.category, group: flag.group, flags: [flag] })
  }
  return groups
}

export function packRedFlag(pack: SectorPack, flagId: string): RedFlag | null {
  return pack.redFlags.find((flag) => flag.id === flagId) ?? null
}

/* Reporting path ------------------------------------------------------------------ */

/**
 * A deadline as the pack states it. `not_confirmed` when no source read gives
 * one: the screen shows "Deadline not confirmed" with the open questions.
 */
export type RouteDeadline =
  | { kind: 'without_delay' }
  | { kind: 'business_days'; days: number; from: DeadlineStart }
  | { kind: 'not_confirmed'; openQuestions: number[] }

/** Another period a source states for the same report, kept beside the one the engine counts (the pack's otherStatedDeadlines). */
export interface OtherRouteDeadline {
  text: string
  source: RuleSource
}

/** One report the pack names, as the officer reads it on an engagement. */
export interface ReportingRoute {
  reportType: ReportTypeCode
  name: string
  description: string
  /** Who starts it: the officer's own recorded decision, or a check (a match, a country link). */
  raisedBy: 'officer_decision' | 'engine_trigger' | 'fiu_request'
  platform: { name: string; text: string; source: RuleSource } | null
  deadline: RouteDeadline
  /** Where the deadline is stated: the trigger's deadline source, or the trigger's own source. Null when there is no deadline. */
  deadlineSource: RuleSource | null
  /** Every other period the sources give for the same report, so the officer sees all of them. */
  otherDeadlines: OtherRouteDeadline[]
  /** The trigger that raises it, when the pack has one. */
  triggerId: string | null
  source: RuleSource
}

export interface ReportingPath {
  /** Reports the officer raises by recording a suspicion: the only ones an officer starts from an engagement. */
  officerRaised: ReportingRoute[]
  /** Reports raised by the checks themselves (a sanctions match, a high-risk country link). */
  fromChecks: ReportingRoute[]
  /** The professional secrecy exemption, for accountants and auditors only. The engine never applies it: the officer reads it. */
  carveOut: { openQuestion: number; reportTypes: readonly ReportTypeCode[]; statements: AeAuditorsCarveOutStatement[] } | null
}

function routeDeadline(pack: SectorPack, code: ReportTypeCode): { deadline: RouteDeadline; deadlineSource: RuleSource | null; otherDeadlines: OtherRouteDeadline[]; triggerId: string | null } {
  const trigger = pack.triggers.find((item) => item.reportType === code) ?? null
  if (trigger === null) {
    const gaps = pack.gaps.filter((gap) => gap.affects.includes(code)).map((gap) => gap.openQuestion)
    return { deadline: { kind: 'not_confirmed', openQuestions: [...new Set(gaps)] }, deadlineSource: null, otherDeadlines: [], triggerId: null }
  }
  const otherDeadlines = (trigger.otherStatedDeadlines ?? []).map((item) => ({ text: item.text, source: item.source }))
  if (trigger.deadline === null) {
    return { deadline: { kind: 'not_confirmed', openQuestions: trigger.openQuestions }, deadlineSource: null, otherDeadlines, triggerId: trigger.id }
  }
  const deadlineSource = trigger.deadlineSource ?? trigger.source
  if (trigger.deadline.kind === 'without_delay') return { deadline: { kind: 'without_delay' }, deadlineSource, otherDeadlines, triggerId: trigger.id }
  return { deadline: { kind: 'business_days', days: trigger.deadline.days, from: trigger.deadline.from }, deadlineSource, otherDeadlines, triggerId: trigger.id }
}

/**
 * The reporting path the pack defines, for officers only. Reports a request
 * from the FIU raises are left out: nothing on an engagement starts them.
 */
export function engagementReportingPath(pack: SectorPack): ReportingPath {
  const routes: ReportingRoute[] = pack.reportTypes
    .filter((report) => report.raisedBy !== 'fiu_request')
    .map((report) => ({
      reportType: report.code,
      name: report.name,
      description: report.description,
      raisedBy: report.raisedBy,
      platform: report.platform ? { name: report.platform.name, text: report.platform.text, source: report.platform.source } : null,
      ...routeDeadline(pack, report.code),
      source: report.source,
    }))
  return {
    officerRaised: routes.filter((route) => route.raisedBy === 'officer_decision' && (route.reportType === 'STR' || route.reportType === 'SAR')),
    fromChecks: routes.filter((route) => !(route.raisedBy === 'officer_decision' && (route.reportType === 'STR' || route.reportType === 'SAR'))),
    carveOut:
      pack.id === 'ae.auditors'
        ? {
            openQuestion: AE_AUDITORS_REPORTING_CARVE_OUT.openQuestion,
            reportTypes: AE_AUDITORS_REPORTING_CARVE_OUT.reportTypes,
            statements: AE_AUDITORS_REPORTING_CARVE_OUT.statements,
          }
        : null,
  }
}

/* What staff are told ------------------------------------------------------------- */

export type EngagementStep = 'done' | 'open' | 'try_again' | 'not_needed'

/** Facts staff may already know. Screening results, matches, ratings, flags and reports are not inputs. */
export interface ClientCheckFacts {
  kind: PartyKind
  identity: 'not_started' | 'pending' | 'passed' | 'failed'
  screened: boolean
  owners: ReadonlyArray<{ identity: 'not_started' | 'pending' | 'passed' | 'failed'; screened: boolean }>
}

export interface ClientChecks {
  identity: EngagementStep
  owners: EngagementStep
  screening: EngagementStep
  /** True when every step staff can take is done and the file waits on compliance. */
  readyForCompliance: boolean
}

/**
 * Where the client's checks stand, as staff see it. A company or arrangement
 * needs at least one owner recorded, and every owner's identity checked and
 * screened. Screening counts as done once it has run, whatever it found: the
 * answer is the same with and without a match.
 */
export function clientChecks(facts: ClientCheckFacts): ClientChecks {
  const step = (state: ClientCheckFacts['identity']): EngagementStep => (state === 'passed' ? 'done' : state === 'failed' ? 'try_again' : 'open')
  const identity = step(facts.identity)
  const owners: EngagementStep =
    facts.kind === 'individual'
      ? 'not_needed'
      : facts.owners.length === 0
        ? 'open'
        : facts.owners.some((owner) => owner.identity === 'failed')
          ? 'try_again'
          : facts.owners.every((owner) => owner.identity === 'passed')
            ? 'done'
            : 'open'
  const everyoneScreened = facts.screened && facts.owners.every((owner) => owner.screened)
  const screening: EngagementStep = everyoneScreened ? 'done' : 'open'
  const readyForCompliance = identity === 'done' && (owners === 'done' || owners === 'not_needed') && screening === 'done'
  return { identity, owners, screening, readyForCompliance }
}

/** The only three outcomes staff are told. A hold reads as "With compliance". */
export type EngagementOutcome = 'with_compliance' | 'cleared' | 'declined'

export function engagementOutcomeForStaff(status: string): EngagementOutcome {
  if (status === 'cleared') return 'cleared'
  if (status === 'declined') return 'declined'
  return 'with_compliance'
}

/* The officer's entries -------------------------------------------------------------- */

export const ENGAGEMENT_SUBJECT = 'engagement'
export const ENGAGEMENT_ENGINE_VERSION = 'engagement/1'

export type EngagementRecord =
  | { type: 'engagement.red_flag'; engagementId: string; flagId: string; note: string; recordedBy: string; at: string }
  | { type: 'engagement.control'; engagementId: string; controlId: string; note: string; recordedBy: string; at: string }

export type EngagementRecordType = EngagementRecord['type']
const RECORD_TYPES: readonly EngagementRecordType[] = ['engagement.red_flag', 'engagement.control']

export function engagementSubjectId(engagementId: string): string {
  return `engagement:${engagementId}`
}

/** The row to append for one officer entry on an engagement. */
export function engagementRecordRow(record: EngagementRecord, packVersion: string, evidenceEventId: string | null = null): NewStoreRow<RiskAssessmentRow> {
  return {
    subjectType: ENGAGEMENT_SUBJECT,
    subjectId: engagementSubjectId(record.engagementId),
    score: 0,
    rating: 'none',
    factors: [{ weight: 0, reason: record.type, evidenceEventId, record }],
    engineVersion: ENGAGEMENT_ENGINE_VERSION,
    packVersion,
  }
}

export interface StoredEngagementRecord {
  id: string
  record: EngagementRecord
}

/** The engagement entries among a list of rows, oldest first. Rows of any other subject, or of an unknown shape, are skipped. */
export function readEngagementRecords(rows: readonly RiskAssessmentRow[], engagementId?: string): StoredEngagementRecord[] {
  const out: StoredEngagementRecord[] = []
  for (const row of rows) {
    if (row.subjectType !== ENGAGEMENT_SUBJECT || row.engineVersion !== ENGAGEMENT_ENGINE_VERSION) continue
    const record = row.factors[0]?.['record'] as EngagementRecord | undefined
    if (record === undefined || record === null || typeof record !== 'object' || !RECORD_TYPES.includes(record.type)) continue
    if (row.subjectId !== engagementSubjectId(record.engagementId)) continue
    if (engagementId !== undefined && record.engagementId !== engagementId) continue
    out.push({ id: row.id, record })
  }
  return out.sort((a, b) => a.record.at.localeCompare(b.record.at))
}

/** The distinct red flags recorded on an engagement, each with every time it was recorded. */
export function recordedRedFlags(stored: readonly StoredEngagementRecord[]): { flagId: string; entries: { id: string; note: string; recordedBy: string; at: string }[] }[] {
  const byFlag = new Map<string, { id: string; note: string; recordedBy: string; at: string }[]>()
  for (const { id, record } of stored) {
    if (record.type !== 'engagement.red_flag') continue
    const list = byFlag.get(record.flagId) ?? []
    list.push({ id, note: record.note, recordedBy: record.recordedBy, at: record.at })
    byFlag.set(record.flagId, list)
  }
  return [...byFlag.entries()].map(([flagId, entries]) => ({ flagId, entries }))
}

/** The controls the officer has confirmed on an engagement, newest confirmation per control. */
export function confirmedControls(stored: readonly StoredEngagementRecord[]): Map<string, { id: string; note: string; recordedBy: string; at: string }> {
  const out = new Map<string, { id: string; note: string; recordedBy: string; at: string }>()
  for (const { id, record } of stored) {
    if (record.type !== 'engagement.control') continue
    out.set(record.controlId, { id, note: record.note, recordedBy: record.recordedBy, at: record.at })
  }
  return out
}
