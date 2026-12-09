import { officerApprovalState, officerMayDecide, parseReturnEventKind, type OfficerApprovalState } from '@identlayer/core'
import { notPermitted, requireUser, seesOfficerOnly, storeCaller, type Ctx } from './_ctx'

export type OfficerApprovalView = OfficerApprovalState & {
  /** True once the approval is on record and checked: decisions are open. */
  mayDecide: boolean
}

/**
 * Where the organisation in hand stands with its compliance officer's
 * approval. For the owner (onboarding), the officers (the console says
 * plainly when decisions are closed) and a managed officer of a client.
 * Agents and viewers do not get it: it is part of the compliance setup.
 */
export async function officerApprovalForOrg(ctx: Ctx): Promise<OfficerApprovalView> {
  requireUser(ctx)
  if (!seesOfficerOnly(ctx)) throw notPermitted()
  const rows = await ctx.store.officerApprovals.list(ctx.orgId)
  const events = await ctx.store.events.list(storeCaller(ctx), ctx.orgId, { subjectType: 'officer_approval' })
  const returns = events.flatMap((event) => {
    const reason = parseReturnEventKind(event.kind)
    return reason === null ? [] : [{ submissionId: event.subjectId, reason, at: event.at }]
  })
  const state = officerApprovalState(rows, returns)
  return { ...state, mayDecide: officerMayDecide(state) }
}
