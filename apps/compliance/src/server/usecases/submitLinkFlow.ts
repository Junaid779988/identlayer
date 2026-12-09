import { notPermitted, UseCaseError, type Ctx } from './_ctx'
import { completePartyLink } from './completePartyLink'
import { linkFlowView } from './linkFlowView'

/**
 * The link holder sends what they have given. Refused while a step before
 * the review is still open, with the step named, so the screen can take them
 * there. Sending closes the link and moves the party to the officer's queue.
 * Nothing is approved here, and the answer says nothing about what happens
 * to the party afterwards.
 */
export async function submitLinkFlow(ctx: Ctx) {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const view = await linkFlowView(ctx)
  if (!view.canSubmit) throw new UseCaseError('blocked', 'A step is not finished yet', [view.next])
  await completePartyLink(ctx)
  return { submitted: true as const }
}
