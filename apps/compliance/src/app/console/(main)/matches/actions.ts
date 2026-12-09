'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { recordMatchDecision } from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** "Record decision" on a possible match. The ids come bound from the page and are looked up again by the use-case. */
export async function recordMatchDecisionAction(partyId: string, listEntryReference: string, dealId: string | null, values: FormValues) {
  return runAction({ surface: 'console', revalidate: ['/console', '/console/queue', '/console/matches', '/console/reports', '/console/parties'] }, async (ctx) => {
    await recordMatchDecision(ctx, { partyId, listEntryReference, dealId, decision: text(values['decision']) as never, reason: text(values['reason']) })
    return { recorded: true as const }
  })
}
