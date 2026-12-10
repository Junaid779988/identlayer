'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { issuePartyLink, recordDecision } from '@/server/usecases'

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

/**
 * "Send link" or "Create link to copy" for a party or an owner on a deal, from
 * the officer's deal page (brief 7.2). The workspace's own use-case
 * (issuePartyLink: requireWriter, the party within this brokerage, the owner
 * beneath a party on that deal, the brokerage's link lifetime), the same one
 * the workspace deal page and the desk call. The link is returned once, to
 * the person who asked.
 */
export async function sendLinkAction(dealId: string, partyId: string, email: string | null) {
  return runAction({ surface: 'console', revalidate: ['/console', '/console/decisions', '/console/parties', '/app', '/app/deals', '/app/parties'] }, async (ctx) => {
    const issued = await issuePartyLink(ctx, { partyId, dealId, ...(email !== null && email.trim() !== '' ? { email: email.trim() } : {}) })
    return { url: issued.url, expiresAt: issued.expiresAt }
  })
}
