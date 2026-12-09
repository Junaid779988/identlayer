import { emit, notFound, notPermitted, type Ctx } from './_ctx'
import { latestReused, readReceipt, REUSE_WITHDRAWN_EVENT } from './_reuse'

/**
 * The person stops future sharing of their verified identity. The provider
 * is told, so no other brokerage can receive it from now on, and the
 * withdrawal is recorded on this brokerage's chain.
 *
 * What this brokerage already received stays in its record: a withdrawal
 * stops future shares, it does not undo a past one. It works whether or not
 * the flag is still on, because a consent can always be withdrawn.
 */
export async function withdrawReuseConsent(ctx: Ctx) {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const partyId = ctx.caller.partyId
  const reused = latestReused(await ctx.store.verifications.list(ctx.orgId, { partyId }))
  if (reused === null) throw notFound()
  const receipt = await readReceipt(ctx, reused)
  if (receipt === null) throw notFound()
  const already = await ctx.gateways.reuse.withdrawnAt(receipt.recordReference)
  if (already !== null) return { withdrawnAt: already }
  const at = ctx.now.toISOString()
  await ctx.gateways.reuse.withdraw({ reference: receipt.recordReference, at })
  await emit(ctx, {
    subjectType: 'party',
    subjectId: partyId,
    kind: REUSE_WITHDRAWN_EVENT,
    summary: 'Consent to reuse a verified identity withdrawn',
    payload: { kind: 'reuse_identity', recordReference: receipt.recordReference, linkId: ctx.caller.linkId },
  })
  return { withdrawnAt: at }
}
