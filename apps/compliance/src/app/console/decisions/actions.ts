'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { recordDecision } from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/**
 * "Record decision" on a deal. The use-case checks that the person is a named
 * officer and refuses "proceed" while the engine returns a blocker, whatever
 * the page showed.
 */
export async function recordDecisionAction(dealId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: ['/console', '/console/queue', '/console/decisions', '/console/parties', '/app'] }, async (ctx) => {
    await recordDecision(ctx, { subjectType: 'deal', subjectId: dealId, decision: text(values['decision']) as never, reason: text(values['reason']) })
    return { recorded: true as const }
  })
}
