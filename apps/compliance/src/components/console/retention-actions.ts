'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { placeLegalHold, releaseLegalHold } from '@/server/usecases'

/**
 * The legal hold actions for the console's record pages. Bound to the record
 * they are about; the use-cases let only the named officer act.
 */
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const paths = (subjectType: 'deal' | 'party', subjectId: string) => ['/console', subjectType === 'deal' ? `/console/decisions/${subjectId}` : `/console/parties/${subjectId}`]

/** "Place a legal hold". */
export async function placeLegalHoldAction(subjectType: 'deal' | 'party', subjectId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: paths(subjectType, subjectId) }, async (ctx) => {
    await placeLegalHold(ctx, { subjectType, subjectId, reason: text(values['reason']) })
    return { placed: true as const }
  })
}

/** "Release the legal hold". */
export async function releaseLegalHoldAction(subjectType: 'deal' | 'party', subjectId: string, holdId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: paths(subjectType, subjectId) }, async (ctx) => {
    await releaseLegalHold(ctx, { holdId, reason: text(values['reason']) })
    return { released: true as const }
  })
}
