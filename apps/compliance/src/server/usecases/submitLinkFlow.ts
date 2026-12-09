import { emit, notPermitted, UseCaseError, type Ctx } from './_ctx'
import { completePartyLink } from './completePartyLink'
import { linkFlowView } from './linkFlowView'
import { runScreening } from './runScreening'

/**
 * The link holder sends what they have given. Refused while a step before
 * the review is still open, with the step named, so the screen can take them
 * there. Sending closes the link and moves the party to the officer's queue.
 * Nothing is approved here, and the answer says nothing about what happens
 * to the party afterwards.
 *
 * Sending also screens the party (brief section 11: screening runs on every
 * party), so a party added in the workspace reaches the officer screened.
 * The answer is the same whether or not screening finds anything, and if
 * screening fails the failure goes to an officer-only event: the person
 * sending learns nothing either way (no tipping off).
 */
export async function submitLinkFlow(ctx: Ctx) {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const view = await linkFlowView(ctx)
  if (!view.canSubmit) throw new UseCaseError('blocked', 'A step is not finished yet', [view.next])
  await completePartyLink(ctx)
  const partyId = ctx.caller.partyId
  try {
    await runScreening(ctx, { partyId })
  } catch (error) {
    await emit(ctx, {
      subjectType: 'party',
      subjectId: partyId,
      kind: 'screening.failed',
      summary: 'Screening did not run when the party sent their details. Screen the party again from the console.',
      payload: { error: error instanceof Error ? error.name : 'unknown' },
      officerOnly: true,
    })
  }
  return { submitted: true as const }
}
