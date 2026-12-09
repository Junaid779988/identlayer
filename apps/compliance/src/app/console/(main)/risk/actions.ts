'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { saveBusinessRiskDraft, signOffBusinessRisk, type SaveBusinessRiskDraftInput } from '@/server/usecases'

const text = (value: string | string[] | undefined): string => (typeof value === 'string' ? value.trim() : '')

/** "Save draft": a new revision of the business risk assessment. It decides nothing. */
export async function saveBraDraftAction(input: SaveBusinessRiskDraftInput) {
  return runAction({ surface: 'console', revalidate: ['/console/risk'] }, (ctx) => saveBusinessRiskDraft(ctx, input))
}

/** "Sign off": the named officer puts the latest draft save in force, with a review date. */
export async function signOffBraAction(revisionId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: ['/console/risk'] }, (ctx) =>
    signOffBusinessRisk(ctx, {
      revisionId,
      reviewDue: text(values['reviewDue']),
      seniorManagement: { name: text(values['smName']), role: text(values['smRole']), approvedOn: text(values['smDate']) },
    }),
  )
}
