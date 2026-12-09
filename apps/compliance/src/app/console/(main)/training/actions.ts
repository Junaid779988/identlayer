'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { recordTrainingCompletion, saveCourse, type SaveCourseInput } from '@/server/usecases'

const text = (value: string | string[] | undefined): string => (typeof value === 'string' ? value.trim() : '')
const list = (value: string | string[] | undefined): string[] => (Array.isArray(value) ? value : typeof value === 'string' && value !== '' ? [value] : [])

/** "Save course": a new course, or a new record of an existing one. */
export async function saveCourseAction(courseId: string | null, values: FormValues) {
  const repeat = text(values['repeatMonths'])
  const dueBy = text(values['dueBy'])
  return runAction({ surface: 'console', revalidate: ['/console/training'] }, (ctx) =>
    saveCourse(ctx, {
      courseId,
      title: text(values['title']),
      content: list(values['content']) as SaveCourseInput['content'],
      roles: list(values['roles']) as SaveCourseInput['roles'],
      dueBy: dueBy === '' ? null : dueBy,
      repeatMonths: repeat === '' ? null : /^\d+$/.test(repeat) ? Number(repeat) : -1,
    }),
  )
}

/** "Record training": one completion entry for each person chosen. */
export async function recordTrainingAction(courseId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: ['/console/training', `/console/training/${courseId}`] }, (ctx) =>
    recordTrainingCompletion(ctx, { courseId, userIds: list(values['userIds']), completedOn: text(values['completedOn']), evidence: text(values['evidence']) }),
  )
}
