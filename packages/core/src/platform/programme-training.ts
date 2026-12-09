/**
 * The training tracker: who must be trained, what a course covers, and where
 * each team member stands.
 *
 * Who: the Guidelines say training "must be delivered to all pertinent
 * personnel", naming frontline and customer-facing staff, compliance teams,
 * senior management and board members (DG-110). The regulations say the
 * compliance function and "other relevant employees" (ER-085). How often: no
 * source gives a frequency ("periodic", "regular", "ongoing": ER-085, RE-027,
 * ER-091), so the officer sets a due date and any repeat interval, and the
 * screen says the frequency is not confirmed.
 */
import type { GuidanceSource } from '../sectors/types'
import type { Role } from './roles'
import { programmeSource as s } from './programme-rows'
import { addMonths, daysBetween } from './programme-risk'

/** The groups DG-110 names, and which roles in the product fall in each. */
export type TrainingAudience = 'frontline' | 'compliance' | 'senior_management'

export const TRAINING_AUDIENCES: Record<TrainingAudience, { roles: readonly Role[]; source: GuidanceSource }> = {
  frontline: { roles: ['agent'], source: s('DG-110') },
  compliance: { roles: ['officer', 'deputy_officer'], source: s('DG-110') },
  senior_management: { roles: ['owner', 'admin'], source: s('DG-110') },
}

/**
 * Whether a role must be trained, from the sources. `not_confirmed` for a
 * read-only viewer: no source says whether someone who only reads the record
 * is "pertinent personnel". The officer decides per course.
 */
export function roleTrainingRequirement(role: Role): { required: 'yes'; audience: TrainingAudience } | { required: 'not_confirmed' } {
  for (const [audience, rule] of Object.entries(TRAINING_AUDIENCES) as [TrainingAudience, (typeof TRAINING_AUDIENCES)[TrainingAudience]][]) {
    if (rule.roles.includes(role)) return { required: 'yes', audience }
  }
  return { required: 'not_confirmed' }
}

/** The minimum content the sources list. A course says which of these it covers. */
export const TRAINING_CONTENT_IDS = [
  'laws_and_regulations',
  'internal_policies',
  'red_flags',
  'case_studies',
  'internal_reporting',
  'proliferation_financing',
  'sector_risks',
] as const
export type TrainingContentId = (typeof TRAINING_CONTENT_IDS)[number]

export const TRAINING_CONTENT: Record<TrainingContentId, GuidanceSource[]> = {
  laws_and_regulations: [s('DG-108')],
  internal_policies: [s('DG-108'), s('DG-098')],
  red_flags: [s('DG-108'), s('DG-284')],
  case_studies: [s('DG-108'), s('RE-086')],
  internal_reporting: [s('DG-108'), s('DG-284')],
  proliferation_financing: [s('DG-109')],
  sector_risks: [s('RE-028'), s('RE-027')],
}

export const TRAINING_RULES = {
  plans: [s('ER-091'), s('ER-085')],
  audience: [s('DG-110'), s('SR-024')],
  roleSpecific: [s('DG-107'), s('RE-027')],
  framework: [s('DG-111'), s('DG-098')],
} as const

export interface CourseRecord {
  id: string
  /** Stable across edits: an edit appends a new record with the same course id. */
  courseId: string
  title: string
  content: TrainingContentId[]
  /** Roles that must complete the course. */
  roles: Role[]
  /** `YYYY-MM-DD`: by when everyone in those roles must have completed it. Null when the officer set none. */
  dueBy: string | null
  /** The officer's repeat interval in months. Null for a one-off course. No source sets one. */
  repeatMonths: number | null
  savedBy: string
  savedAt: string
}

export interface CompletionRecord {
  id: string
  courseId: string
  userId: string
  /** `YYYY-MM-DD`. */
  completedOn: string
  /** What shows it happened: a certificate number, an attendance sheet, a test score. */
  evidence: string
  recordedBy: string
  recordedAt: string
}

/** The latest record of each course, by course id. */
export function currentCourses(records: readonly CourseRecord[]): CourseRecord[] {
  const latest = new Map<string, CourseRecord>()
  for (const record of [...records].sort((a, b) => a.savedAt.localeCompare(b.savedAt))) latest.set(record.courseId, record)
  return [...latest.values()].sort((a, b) => a.title.localeCompare(b.title))
}

/** Worst first. `outstanding`: required and not done, with no date passed yet. */
export type TrainingStatus = 'overdue' | 'outstanding' | 'complete' | 'not_required'

export interface MemberCourseState {
  courseId: string
  status: TrainingStatus
  /** The latest completion, if any. */
  completion: CompletionRecord | null
  /** When it is next due: the course's due date before a first completion, or the completion plus the repeat interval. */
  dueOn: string | null
}

const RANK: Record<TrainingStatus, number> = { overdue: 0, outstanding: 1, complete: 2, not_required: 3 }

export function trainingStatusRank(status: TrainingStatus): number {
  return RANK[status]
}

/** One member against one course. */
export function memberCourseState(course: CourseRecord, member: { userId: string; role: Role }, completions: readonly CompletionRecord[], today: string): MemberCourseState {
  const own = completions
    .filter((row) => row.courseId === course.courseId && row.userId === member.userId)
    .sort((a, b) => a.completedOn.localeCompare(b.completedOn) || a.recordedAt.localeCompare(b.recordedAt))
  const completion = own[own.length - 1] ?? null
  if (!course.roles.includes(member.role)) return { courseId: course.courseId, status: completion ? 'complete' : 'not_required', completion, dueOn: null }
  if (completion === null) {
    const late = course.dueBy !== null && daysBetween(today, course.dueBy) < 0
    return { courseId: course.courseId, status: late ? 'overdue' : 'outstanding', completion, dueOn: course.dueBy }
  }
  if (course.repeatMonths === null) return { courseId: course.courseId, status: 'complete', completion, dueOn: null }
  const next = addMonths(completion.completedOn, course.repeatMonths)
  return { courseId: course.courseId, status: daysBetween(today, next) < 0 ? 'overdue' : 'complete', completion, dueOn: next }
}

export interface MemberTrainingState {
  userId: string
  role: Role
  requirement: ReturnType<typeof roleTrainingRequirement>
  /** Worst state across the courses the member must take. */
  status: TrainingStatus
  courses: MemberCourseState[]
}

/**
 * A member's training overall. A member whose role must be trained and who
 * has no course that applies to them, or no completion at all, is
 * outstanding: the sources ask for training, and none is on record.
 */
export function memberTraining(member: { userId: string; role: Role }, courses: readonly CourseRecord[], completions: readonly CompletionRecord[], today: string): MemberTrainingState {
  const requirement = roleTrainingRequirement(member.role)
  const states = courses.map((course) => memberCourseState(course, member, completions, today))
  const required = states.filter((state) => state.status !== 'not_required' && courses.find((course) => course.courseId === state.courseId)?.roles.includes(member.role))
  let status: TrainingStatus
  if (required.length === 0) status = requirement.required === 'yes' ? 'outstanding' : 'not_required'
  else status = required.reduce<TrainingStatus>((worst, state) => (RANK[state.status] < RANK[worst] ? state.status : worst), 'complete')
  return { userId: member.userId, role: member.role, requirement, status, courses: states }
}

/** The roles a new course should cover by default: every role the sources say must be trained. */
export const DEFAULT_COURSE_ROLES: readonly Role[] = (['owner', 'admin', 'officer', 'deputy_officer', 'agent'] as const).filter((role) => roleTrainingRequirement(role).required === 'yes')
