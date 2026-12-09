/**
 * The training tracker (console, /console/training).
 *
 * The compliance officer must develop, carry out and document training plans
 * (ER-091), for the compliance function and other relevant staff (ER-085):
 * frontline staff, compliance teams, senior management and the board
 * (DG-110). No source sets how often, so each course carries the officer's
 * own due date and repeat interval, and the screen says the frequency is not
 * confirmed. Courses and completions are new records each time; nothing is
 * changed in place.
 */
import {
  completionRecords,
  courseRecords,
  currentCourses,
  DEFAULT_COURSE_ROLES,
  memberCourseState,
  memberTraining,
  ROLES,
  sha256Hex,
  TRAINING_CONTENT,
  TRAINING_CONTENT_IDS,
  TRAINING_RULES,
  type CompletionRecord,
  type CourseRecord,
  type Role,
  type TrainingAudience,
  type TrainingContentId,
  type TrainingStatus,
} from '@identlayer/core'
import { z } from 'zod'
import { actorView, type ActorView, type SourceView } from './_console'
import { notFound, parse, today, UseCaseError, type Ctx } from './_ctx'
import { appendProgramme, isoDay, membersHere, programmeAbilities, readProgramme, requireProgrammeReader, requireProgrammeWriter, sourceViews, type MemberView } from './_programme'

/* Input ------------------------------------------------------------------- */

export const saveCourseInput = z.object({
  /** Null for a new course. */
  courseId: z.string().min(1).nullable(),
  title: z.string().trim().min(1, 'Give the course a title').max(160),
  content: z.array(z.enum(TRAINING_CONTENT_IDS)).max(TRAINING_CONTENT_IDS.length),
  roles: z.array(z.enum(ROLES)).min(1, 'Choose who must take the course'),
  dueBy: isoDay.nullable(),
  repeatMonths: z.number().int().min(1).max(60).nullable(),
})
export type SaveCourseInput = z.input<typeof saveCourseInput>

export const courseForOfficerInput = z.object({ courseId: z.string().min(1) })
export type CourseForOfficerInput = z.input<typeof courseForOfficerInput>

export const recordTrainingCompletionInput = z.object({
  courseId: z.string().min(1),
  userIds: z.array(z.string().min(1)).min(1, 'Choose who completed the course'),
  completedOn: isoDay,
  evidence: z.string().trim().min(1, 'Say what shows the training happened').max(1000),
})
export type RecordTrainingCompletionInput = z.input<typeof recordTrainingCompletionInput>

/* Views ------------------------------------------------------------------- */

export interface CourseView {
  courseId: string
  title: string
  content: TrainingContentId[]
  roles: Role[]
  dueBy: string | null
  repeatMonths: number | null
  /** People in the course's roles. */
  required: number
  /** Of them, how many are complete now. */
  complete: number
  overdue: number
  savedAt: string
}

export interface MemberCourseView {
  courseId: string
  status: TrainingStatus
  completedOn: string | null
  dueOn: string | null
}

export interface TeamMemberTraining {
  userId: string
  name: string | null
  role: Role
  /** Whether the sources say this role must be trained. A viewer is not confirmed (DG-110 names no such role). */
  requirement: 'yes' | 'not_confirmed'
  audience: TrainingAudience | null
  status: TrainingStatus
  courses: MemberCourseView[]
}

export interface TrainingView {
  today: string
  courses: CourseView[]
  team: TeamMemberTraining[]
  counts: { overdue: number; outstanding: number; complete: number; notConfirmed: number }
  rules: { plans: SourceView[]; audience: SourceView[]; roleSpecific: SourceView[]; framework: SourceView[] }
  content: Array<{ id: TrainingContentId; sources: SourceView[] }>
  defaultRoles: Role[]
  canPrepare: boolean
}

export interface CourseDetailView {
  today: string
  course: CourseView
  members: Array<{ userId: string; name: string | null; role: Role; status: TrainingStatus; dueOn: string | null; history: Array<{ completedOn: string; evidence: string; recordedBy: ActorView; recordedAt: string }> }>
  content: Array<{ id: TrainingContentId; sources: SourceView[] }>
  allMembers: MemberView[]
  canPrepare: boolean
}

function contentView() {
  return TRAINING_CONTENT_IDS.map((id) => ({ id, sources: sourceViews(TRAINING_CONTENT[id]) }))
}

function courseView(course: CourseRecord, members: readonly MemberView[], completions: readonly CompletionRecord[], day: string): CourseView {
  const inRoles = members.filter((member) => course.roles.includes(member.role))
  const states = inRoles.map((member) => memberCourseState(course, member, completions, day))
  return {
    courseId: course.courseId,
    title: course.title,
    content: course.content,
    roles: course.roles,
    dueBy: course.dueBy,
    repeatMonths: course.repeatMonths,
    required: inRoles.length,
    complete: states.filter((state) => state.status === 'complete').length,
    overdue: states.filter((state) => state.status === 'overdue').length,
    savedAt: course.savedAt,
  }
}

async function records(ctx: Ctx) {
  const stored = await readProgramme(ctx)
  return { courses: currentCourses(courseRecords(stored)), completions: completionRecords(stored) }
}

/** Courses, the team and where each member stands. */
export async function trainingForOfficer(ctx: Ctx): Promise<TrainingView> {
  await requireProgrammeReader(ctx)
  const day = today(ctx)
  const { courses, completions } = await records(ctx)
  const members = await membersHere(ctx)
  const team: TeamMemberTraining[] = members.map((member) => {
    const state = memberTraining(member, courses, completions, day)
    return {
      userId: member.userId,
      name: member.name,
      role: member.role,
      requirement: state.requirement.required,
      audience: state.requirement.required === 'yes' ? state.requirement.audience : null,
      status: state.status,
      courses: state.courses.map((item) => ({ courseId: item.courseId, status: item.status, completedOn: item.completion?.completedOn ?? null, dueOn: item.dueOn })),
    }
  })
  return {
    today: day,
    courses: courses.map((course) => courseView(course, members, completions, day)),
    team,
    counts: {
      overdue: team.filter((row) => row.status === 'overdue').length,
      outstanding: team.filter((row) => row.status === 'outstanding').length,
      complete: team.filter((row) => row.status === 'complete').length,
      notConfirmed: team.filter((row) => row.requirement === 'not_confirmed').length,
    },
    rules: {
      plans: sourceViews(TRAINING_RULES.plans),
      audience: sourceViews(TRAINING_RULES.audience),
      roleSpecific: sourceViews(TRAINING_RULES.roleSpecific),
      framework: sourceViews(TRAINING_RULES.framework),
    },
    content: contentView(),
    defaultRoles: [...DEFAULT_COURSE_ROLES],
    canPrepare: (await programmeAbilities(ctx)).canPrepare,
  }
}

/** One course: who must take it, who has, and each completion with its evidence. */
export async function courseForOfficer(ctx: Ctx, input: CourseForOfficerInput): Promise<CourseDetailView> {
  await requireProgrammeReader(ctx)
  const { courseId } = parse(courseForOfficerInput, input)
  const day = today(ctx)
  const { courses, completions } = await records(ctx)
  const course = courses.find((item) => item.courseId === courseId)
  if (course === undefined) throw notFound()
  const members = await membersHere(ctx)
  const shown = members.filter((member) => course.roles.includes(member.role) || completions.some((row) => row.courseId === courseId && row.userId === member.userId))
  return {
    today: day,
    course: courseView(course, members, completions, day),
    members: shown.map((member) => {
      const state = memberCourseState(course, member, completions, day)
      return {
        userId: member.userId,
        name: member.name,
        role: member.role,
        status: state.status,
        dueOn: state.dueOn,
        history: completions
          .filter((row) => row.courseId === courseId && row.userId === member.userId)
          .sort((a, b) => b.completedOn.localeCompare(a.completedOn) || b.recordedAt.localeCompare(a.recordedAt))
          .map((row) => ({ completedOn: row.completedOn, evidence: row.evidence, recordedBy: actorView(row.recordedBy), recordedAt: row.recordedAt })),
      }
    }),
    content: contentView(),
    allMembers: members,
    canPrepare: (await programmeAbilities(ctx)).canPrepare,
  }
}

/** "Save course". A new course, or a new record of an existing one. */
export async function saveCourse(ctx: Ctx, input: SaveCourseInput): Promise<{ courseId: string }> {
  const user = await requireProgrammeWriter(ctx)
  const data = parse(saveCourseInput, input)
  const { courses } = await records(ctx)
  if (data.courseId !== null && !courses.some((course) => course.courseId === data.courseId)) throw notFound()
  const courseId = data.courseId ?? `course-${sha256Hex(`${ctx.orgId}:${user.userId}:${ctx.now.toISOString()}:${data.title}`).slice(0, 16)}`
  await appendProgramme(
    ctx,
    { type: 'training.course', courseId, title: data.title, content: [...new Set(data.content)], roles: [...new Set(data.roles)], dueBy: data.dueBy, repeatMonths: data.repeatMonths, savedBy: user.userId, at: ctx.now.toISOString() },
    { kind: data.courseId === null ? 'programme.training.course_added' : 'programme.training.course_changed', summary: data.courseId === null ? 'Training course added' : 'Training course changed', subjectId: `course:${courseId}` },
  )
  return { courseId }
}

/** "Record training". One completion per person, each with the evidence that it happened. */
export async function recordTrainingCompletion(ctx: Ctx, input: RecordTrainingCompletionInput): Promise<{ recorded: number }> {
  const user = await requireProgrammeWriter(ctx)
  const data = parse(recordTrainingCompletionInput, input)
  if (data.completedOn > today(ctx)) throw new UseCaseError('invalid_input', 'The completion date cannot be in the future', ['completedOn: Use today or an earlier date'])
  const { courses } = await records(ctx)
  if (!courses.some((course) => course.courseId === data.courseId)) throw notFound()
  const members = new Set((await membersHere(ctx)).map((member) => member.userId))
  const userIds = [...new Set(data.userIds)]
  if (userIds.some((id) => !members.has(id))) throw new UseCaseError('invalid_input', 'Choose people from your team', ['userIds: Choose people from your team'])
  for (const userId of userIds) {
    await appendProgramme(
      ctx,
      { type: 'training.completion', courseId: data.courseId, userId, completedOn: data.completedOn, evidence: data.evidence, recordedBy: user.userId, at: ctx.now.toISOString() },
      { kind: 'programme.training.completed', summary: 'Training completion recorded', subjectId: `course:${data.courseId}` },
    )
  }
  return { recorded: userIds.length }
}
