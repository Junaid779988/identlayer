/**
 * Pure rules for the account side of the platform: the approval of the named
 * compliance officer, onboarding progress, an organisation's emergency state,
 * and usage costs. No store, no clock: callers pass rows and times in.
 *
 * The officer rule is the sector pack's: the supervisor must approve the
 * compliance officer before the appointment (ER-093, DG-083 in
 * `ae.real_estate`). The platform cannot see the supervisor's register, so it
 * asks for the supervisor's written approval as an upload and a person on the
 * platform team checks that the upload is what it says it is. That check is
 * about the document, never a compliance decision about a party.
 */
import { sha256Hex } from './hash'
import type { OfficerApprovalRow } from './store'

/* Officer approval ---------------------------------------------------------- */

/** Why a platform check sends the upload back. Fixed codes, so no free text about a person travels in the record. */
export const OFFICER_APPROVAL_RETURN_REASONS = ['unreadable', 'not_signed', 'wrong_person', 'not_from_supervisor', 'incomplete'] as const
export type OfficerApprovalReturnReason = (typeof OFFICER_APPROVAL_RETURN_REASONS)[number]

/** Event kinds for the platform check. A return carries its reason in the kind, which is stable and has no personal data. */
export const OFFICER_APPROVAL_EVENT = {
  submitted: 'officer_approval.submitted',
  approved: 'officer_approval.approved',
  returnedPrefix: 'officer_approval.returned.',
} as const

export function returnEventKind(reason: OfficerApprovalReturnReason): string {
  return `${OFFICER_APPROVAL_EVENT.returnedPrefix}${reason}`
}

/** The reason in a return event's kind, or null for any other kind. */
export function parseReturnEventKind(kind: string): OfficerApprovalReturnReason | null {
  if (!kind.startsWith(OFFICER_APPROVAL_EVENT.returnedPrefix)) return null
  const reason = kind.slice(OFFICER_APPROVAL_EVENT.returnedPrefix.length)
  return (OFFICER_APPROVAL_RETURN_REASONS as readonly string[]).includes(reason) ? (reason as OfficerApprovalReturnReason) : null
}

/**
 * The id of the row that records the platform's approval of a submission.
 * One per submission, so approving twice is idempotent. A uuid derived from
 * the submission's id (name-based, from its SHA-256), because the Postgres
 * store keys every row by uuid.
 */
export function approvedRowId(submissionId: string): string {
  const hex = sha256Hex(`officer-approval:${submissionId}:approved`)
  const variant = ((parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

/**
 * Officer uploads that still wait for the platform's check: no acceptance
 * row (approvedRowId) and no return recorded for them. `returnedIds` are the
 * subjects of `officer_approval.returned.*` events. At most one may exist per
 * organisation (the local store and the database both refuse a second).
 */
export function waitingOfficerUploads(rows: readonly OfficerApprovalRow[], returnedIds: ReadonlySet<string>): OfficerApprovalRow[] {
  const ids = new Set(rows.map((row) => row.id))
  return rows.filter((row) => row.kind === 'officer' && row.approvedAt === null && !ids.has(approvedRowId(row.id)) && !returnedIds.has(row.id))
}

export interface OfficerApprovalReturn {
  submissionId: string
  reason: OfficerApprovalReturnReason
  at: string
}

export type OfficerApprovalStatus = 'none' | 'submitted' | 'returned' | 'approved'

export interface OfficerApprovalState {
  status: OfficerApprovalStatus
  /** The user named as officer in the latest row, or null when there is none. */
  officerUserId: string | null
  /** The row the platform reviews: the latest upload. Null when nothing was uploaded. */
  submissionId: string | null
  documentPath: string | null
  supervisorReference: string | null
  outsourced: boolean
  submittedAt: string | null
  approvedAt: string | null
  /** Set when the status is `returned`. */
  returnReason: OfficerApprovalReturnReason | null
  returnedAt: string | null
}

const NONE: OfficerApprovalState = {
  status: 'none',
  officerUserId: null,
  submissionId: null,
  documentPath: null,
  supervisorReference: null,
  outsourced: false,
  submittedAt: null,
  approvedAt: null,
  returnReason: null,
  returnedAt: null,
}

/**
 * Where the organisation stands with its compliance officer. Only rows of
 * kind `officer` count; a deputy does not replace the officer (DG-085).
 *
 *  - The latest row decides. Rows are append-only, so a new upload after an
 *    approval puts the organisation back to `submitted` until it is checked.
 *  - A row with `approvedAt` set is an approval.
 *  - A row without it is an upload waiting for the check, or `returned` when
 *    a return was recorded for it.
 */
/**
 * Officer rows in the order they were written. Two rows can carry the same
 * time (a database clock that counts in milliseconds, or one transaction), and
 * a store may then list them in any order (the Postgres store breaks the tie by
 * the random id). An approval always follows the submission it approves, so on
 * a tie the approval row (`approvedRowId` of the submission) goes after it.
 */
function officerRowsInOrder(rows: readonly OfficerApprovalRow[]): OfficerApprovalRow[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      if (a.row.createdAt !== b.row.createdAt) return a.row.createdAt < b.row.createdAt ? -1 : 1
      if (b.row.approvedAt !== null && a.row.approvedAt === null && approvedRowId(a.row.id) === b.row.id) return -1
      if (a.row.approvedAt !== null && b.row.approvedAt === null && approvedRowId(b.row.id) === a.row.id) return 1
      return a.index - b.index
    })
    .map((item) => item.row)
}

export function officerApprovalState(rows: readonly OfficerApprovalRow[], returns: readonly OfficerApprovalReturn[] = []): OfficerApprovalState {
  const officerRows = officerRowsInOrder(rows.filter((row) => row.kind === 'officer'))
  const latest = officerRows[officerRows.length - 1]
  if (latest === undefined) return NONE
  if (latest.approvedAt !== null) {
    const submission = officerRows.find((row) => row.approvedAt === null && approvedRowId(row.id) === latest.id)
    return {
      status: 'approved',
      officerUserId: latest.userId,
      submissionId: submission?.id ?? latest.id,
      documentPath: latest.documentPath,
      supervisorReference: latest.moetApprovalReference,
      outsourced: latest.outsourced,
      submittedAt: submission?.createdAt ?? latest.createdAt,
      approvedAt: latest.approvedAt,
      returnReason: null,
      returnedAt: null,
    }
  }
  const returned = [...returns].filter((item) => item.submissionId === latest.id).sort((a, b) => (a.at < b.at ? -1 : 1)).pop()
  return {
    status: returned ? 'returned' : 'submitted',
    officerUserId: latest.userId,
    submissionId: latest.id,
    documentPath: latest.documentPath,
    supervisorReference: latest.moetApprovalReference,
    outsourced: latest.outsourced,
    submittedAt: latest.createdAt,
    approvedAt: null,
    returnReason: returned?.reason ?? null,
    returnedAt: returned?.at ?? null,
  }
}

/**
 * Who holds each approval now, one per kind (the officer, then the deputy),
 * for the team page. Rows are append-only: an upload and the platform's
 * acceptance of it are two rows about one person, and a later upload replaces
 * both. So each kind is read as officerApprovalState reads the officer: the
 * latest row decides. `approvedAt` is null while the latest upload waits for
 * the check or was returned.
 */
export function currentOfficerApprovals(rows: readonly OfficerApprovalRow[]): Array<Pick<OfficerApprovalRow, 'userId' | 'kind' | 'outsourced' | 'approvedAt'>> {
  const kinds: Array<OfficerApprovalRow['kind']> = ['officer', 'deputy']
  return kinds.flatMap((kind) => {
    const state = officerApprovalState(rows.filter((row) => row.kind === kind).map((row) => ({ ...row, kind: 'officer' as const })))
    return state.officerUserId === null ? [] : [{ userId: state.officerUserId, kind, outsourced: state.outsourced, approvedAt: state.approvedAt }]
  })
}

/**
 * The approval an upload waiting for the platform's check (or returned)
 * would replace: the officer approval in force before the latest upload, or
 * null when there was none or the latest row is itself the approval
 * (leftovers pass, 11 December 2026). The platform's check on /admin shows
 * it, since accepting the upload moves decisions to the person it names, and
 * while it waits nobody decides (the latest row decides, officerApprovalState;
 * question 283).
 */
export function approvalReplacedByUpload(rows: readonly OfficerApprovalRow[]): { officerUserId: string; approvedAt: string } | null {
  const officerRows = officerRowsInOrder(rows.filter((row) => row.kind === 'officer'))
  const latest = officerRows[officerRows.length - 1]
  if (latest === undefined || latest.approvedAt !== null) return null
  const before = officerApprovalState(officerRows.slice(0, -1))
  return before.status === 'approved' && before.officerUserId !== null && before.approvedAt !== null ? { officerUserId: before.officerUserId, approvedAt: before.approvedAt } : null
}

/** Decisions, reports and filings are recorded only once the officer's approval is on record and checked. */
export function officerMayDecide(state: Pick<OfficerApprovalState, 'status'>): boolean {
  return state.status === 'approved'
}

/** A submission the platform may still act on: the latest upload, not yet approved or returned. */
export function awaitingPlatformCheck(state: Pick<OfficerApprovalState, 'status'>): boolean {
  return state.status === 'submitted'
}

/* Onboarding ------------------------------------------------------------- */

export const ONBOARDING_STEPS = ['organisation', 'sector', 'officer', 'team', 'plan', 'done'] as const
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number]

export interface OnboardingFacts {
  /** Licence number, licensing authority and jurisdiction are all recorded. */
  organisationDetails: boolean
  sectorChosen: boolean
  /** An officer is named and the supervisor's approval is uploaded (checked or not). */
  officerSubmitted: boolean
  /** Invitations sent, or the step was skipped on purpose. */
  teamDone: boolean
  planChosen: boolean
  completed: boolean
}

export interface OnboardingProgress {
  steps: { id: OnboardingStep; done: boolean }[]
  /** The first step not done, or `done` when every step before it is. */
  next: OnboardingStep
  /** Steps done out of the five that have work in them. */
  doneCount: number
  total: number
  completed: boolean
}

const FACT_FOR: Record<Exclude<OnboardingStep, 'done'>, keyof OnboardingFacts> = {
  organisation: 'organisationDetails',
  sector: 'sectorChosen',
  officer: 'officerSubmitted',
  team: 'teamDone',
  plan: 'planChosen',
}

/**
 * Onboarding is resumable: progress is read from what is on record, never
 * from a counter. The next step is the first one not done.
 */
export function onboardingProgress(facts: OnboardingFacts): OnboardingProgress {
  const work = ONBOARDING_STEPS.filter((step): step is Exclude<OnboardingStep, 'done'> => step !== 'done')
  const steps = work.map((id) => ({ id: id as OnboardingStep, done: facts[FACT_FOR[id]] }))
  const allDone = steps.every((step) => step.done)
  steps.push({ id: 'done', done: allDone && facts.completed })
  const next = steps.find((step) => !step.done)?.id ?? 'done'
  const doneCount = steps.filter((step) => step.id !== 'done' && step.done).length
  return { steps, next, doneCount, total: work.length, completed: allDone && facts.completed }
}

/** Whether a step may be opened: any step up to the next one not done. Later steps wait. */
export function onboardingStepOpen(progress: OnboardingProgress, step: OnboardingStep): boolean {
  return ONBOARDING_STEPS.indexOf(step) <= ONBOARDING_STEPS.indexOf(progress.next)
}

/* Emergency state ------------------------------------------------------- */

export type OrganisationEmergencyState = 'active' | 'read_only' | 'suspended'

export const EMERGENCY_EVENT: Record<OrganisationEmergencyState, string> = {
  active: 'organisation.reinstated',
  read_only: 'organisation.read_only',
  suspended: 'organisation.suspended',
}

/** The state after a run of events, oldest first. Only the platform writes these events. */
export function emergencyStateFrom(kinds: readonly string[]): OrganisationEmergencyState {
  let state: OrganisationEmergencyState = 'active'
  for (const kind of kinds) {
    const found = (Object.entries(EMERGENCY_EVENT) as [OrganisationEmergencyState, string][]).find(([, event]) => event === kind)
    if (found) state = found[0]
  }
  return state
}

/** Reading is closed only when suspended. Writing is closed when suspended or read only. */
export function emergencyAllows(state: OrganisationEmergencyState, access: 'read' | 'write'): boolean {
  if (state === 'suspended') return false
  if (state === 'read_only') return access === 'read'
  return true
}

/* Usage and cost ------------------------------------------------------- */

/** Rows created in [from, to). Times are ISO strings in UTC, so they compare as text. */
export function countInPeriod(rows: readonly { createdAt: string }[], from: string, to: string): number {
  return rows.filter((row) => row.createdAt >= from && row.createdAt < to).length
}

/** The calendar month in UTC that holds `at`, as [from, to). */
export function monthPeriod(at: Date): { from: string; to: string } {
  const from = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1))
  const to = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1))
  return { from: from.toISOString(), to: to.toISOString() }
}

/**
 * The calendar months (UTC) ending with the one `at` falls in, oldest first:
 * the periods of the admin usage chart. `count` is clamped to 1 to 24.
 */
export function recentMonthPeriods(at: Date, count: number): Array<{ from: string; to: string; month: string }> {
  const months = Math.min(24, Math.max(1, Math.floor(count)))
  const periods: Array<{ from: string; to: string; month: string }> = []
  for (let back = months - 1; back >= 0; back -= 1) {
    const from = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() - back, 1))
    const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1))
    periods.push({ from: from.toISOString(), to: to.toISOString(), month: from.toISOString().slice(0, 7) })
  }
  return periods
}

/**
 * Cost of a count at a unit cost. Null when the unit cost is not set: a
 * figure is never made up from a missing price.
 */
export function costFor(count: number, unitCost: number | null): number | null {
  if (unitCost === null) return null
  return Math.round(count * unitCost * 100) / 100
}
