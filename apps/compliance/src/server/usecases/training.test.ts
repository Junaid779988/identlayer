import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { courseForOfficer, recordTrainingCompletion, saveCourse, trainingForOfficer, UseCaseError } from './index'

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : `unexpected: ${String(error)}`
  }
}

describe('training tracker', () => {
  let h: Harness
  beforeEach(async () => {
    h = await seededHarness()
  })

  it('shows every team member, with no training on record as outstanding and a viewer as not confirmed', async () => {
    const view = await trainingForOfficer(h.as('officer'))
    expect(view.courses).toEqual([])
    const agent = view.team.find((row) => row.userId === 'user-demo-agent')
    expect(agent).toMatchObject({ name: 'Demo Agent', role: 'agent', requirement: 'yes', audience: 'frontline', status: 'outstanding' })
    expect(view.team.find((row) => row.userId === 'user-demo-viewer')).toMatchObject({ requirement: 'not_confirmed', status: 'not_required' })
    expect(view.counts.outstanding).toBe(view.team.length - 1)
    expect(view.counts.notConfirmed).toBe(1)
    expect(view.defaultRoles).toEqual(['owner', 'admin', 'officer', 'deputy_officer', 'agent'])
    expect(view.rules.audience[0]).toMatchObject({ kind: 'confirmed', requirementId: 'DG-110' })
    /* Only Demo Realty's people. */
    expect(view.team.some((row) => row.userId === 'user-demo-estates-agent')).toBe(false)
  })

  it('records a course and completions with evidence; the trained are complete and the rest stay outstanding, then overdue', async () => {
    const officer = h.as('officer')
    const { courseId } = await saveCourse(officer, { courseId: null, title: 'Induction', content: ['laws_and_regulations', 'red_flags'], roles: ['agent', 'officer'], dueBy: '2027-01-31', repeatMonths: 12 })
    await recordTrainingCompletion(officer, { courseId, userIds: ['user-demo-agent'], completedOn: '2026-12-08', evidence: 'Attendance sheet DEMO-ATT-1' })

    let view = await trainingForOfficer(officer)
    expect(view.courses[0]).toMatchObject({ courseId, title: 'Induction', required: 3, complete: 1, overdue: 0 })
    expect(view.team.find((row) => row.userId === 'user-demo-agent')?.status).toBe('complete')
    expect(view.team.find((row) => row.userId === 'user-demo-agent-2')?.status).toBe('outstanding')
    /* The owner's role is not on this course, and no other course covers them: still outstanding. */
    expect(view.team.find((row) => row.userId === 'user-demo-owner')?.status).toBe('outstanding')

    const detail = await courseForOfficer(officer, { courseId })
    expect(detail.members.find((row) => row.userId === 'user-demo-agent')).toMatchObject({ status: 'complete', dueOn: '2027-12-08', history: [{ completedOn: '2026-12-08', evidence: 'Attendance sheet DEMO-ATT-1', recordedBy: { kind: 'person', name: 'Sara Demo' } }] })

    h.now = new Date('2027-02-01T06:00:00.000Z')
    view = await trainingForOfficer(h.as('officer'))
    expect(view.team.find((row) => row.userId === 'user-demo-agent-2')?.status).toBe('overdue')
    expect(view.courses[0]?.overdue).toBe(2)
  })

  it('changes a course with a new record and keeps its id', async () => {
    const officer = h.as('officer')
    const { courseId } = await saveCourse(officer, { courseId: null, title: 'Induction', content: [], roles: ['agent'], dueBy: null, repeatMonths: null })
    expect(await saveCourse(h.as('deputy'), { courseId, title: 'Induction for agents', content: ['sector_risks'], roles: ['agent'], dueBy: '2027-03-01', repeatMonths: null })).toEqual({ courseId })
    const view = await trainingForOfficer(officer)
    expect(view.courses.map((course) => course.title)).toEqual(['Induction for agents'])
    expect(await code(saveCourse(officer, { courseId: 'course-nope', title: 'X', content: [], roles: ['agent'], dueBy: null, repeatMonths: null }))).toBe('not_found')
  })

  it('checks its input', async () => {
    const officer = h.as('officer')
    const { courseId } = await saveCourse(officer, { courseId: null, title: 'Induction', content: [], roles: ['agent'], dueBy: null, repeatMonths: null })
    expect(await code(saveCourse(officer, { courseId: null, title: ' ', content: [], roles: ['agent'], dueBy: null, repeatMonths: null }))).toBe('invalid_input')
    expect(await code(saveCourse(officer, { courseId: null, title: 'X', content: [], roles: [], dueBy: null, repeatMonths: null }))).toBe('invalid_input')
    expect(await code(recordTrainingCompletion(officer, { courseId, userIds: ['user-demo-agent'], completedOn: '2026-12-10', evidence: 'Sheet' }))).toBe('invalid_input')
    expect(await code(recordTrainingCompletion(officer, { courseId, userIds: ['user-demo-agent'], completedOn: '2026-12-08', evidence: ' ' }))).toBe('invalid_input')
    expect(await code(recordTrainingCompletion(officer, { courseId, userIds: ['user-demo-estates-agent'], completedOn: '2026-12-08', evidence: 'Sheet' }))).toBe('invalid_input')
    expect(await code(recordTrainingCompletion(officer, { courseId: 'course-nope', userIds: ['user-demo-agent'], completedOn: '2026-12-08', evidence: 'Sheet' }))).toBe('not_found')
    expect(await code(courseForOfficer(officer, { courseId: 'course-nope' }))).toBe('not_found')
  })

  it('lets the owner read only, and refuses everyone outside compliance', async () => {
    const { courseId } = await saveCourse(h.as('officer'), { courseId: null, title: 'Induction', content: [], roles: ['agent'], dueBy: null, repeatMonths: null })
    const owner = h.as('owner')
    expect((await trainingForOfficer(owner)).canPrepare).toBe(false)
    expect(await code(saveCourse(owner, { courseId: null, title: 'X', content: [], roles: ['agent'], dueBy: null, repeatMonths: null }))).toBe('not_permitted')
    expect(await code(recordTrainingCompletion(owner, { courseId, userIds: ['user-demo-agent'], completedOn: '2026-12-08', evidence: 'Sheet' }))).toBe('not_permitted')
    for (const persona of ['agent', 'viewer', 'developer-owner', 'platform-admin'] as const) {
      expect(await code(trainingForOfficer(h.as(persona))), persona).toBe('not_permitted')
      expect(await code(courseForOfficer(h.as(persona), { courseId })), persona).toBe('not_permitted')
      expect(await code(recordTrainingCompletion(h.as(persona), { courseId, userIds: ['user-demo-agent'], completedOn: '2026-12-08', evidence: 'Sheet' })), persona).toBe('not_permitted')
    }
  })
})
