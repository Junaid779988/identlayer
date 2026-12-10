import { markLinkUsed } from '@identlayer/core'
import { emit, notPermitted, UseCaseError, type Ctx } from './_ctx'

/**
 * The party submits. Their link is marked used, so it cannot be opened again,
 * and the party moves to `submitted` for the officer to review, unless an
 * officer has already decided. Nothing is approved here.
 */
export async function completePartyLink(ctx: Ctx) {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const link = await ctx.store.links.get(ctx.orgId, ctx.caller.linkId)
  if (link === null) throw notPermitted()
  if (link.usedAt !== null) throw new UseCaseError('conflict', 'This link has already been used')
  const used = markLinkUsed(link, ctx.now.getTime())
  /* The used link, the party's status and the event are one write. */
  await ctx.system.atomically(async () => {
    await ctx.store.links.update(ctx.orgId, link.id, { usedAt: used.usedAt })
    /* Submitting never overwrites a status an officer's decision has set. */
    const party = await ctx.store.parties.get(ctx.orgId, link.partyId)
    if (party !== null && (party.status === 'invited' || party.status === 'in_progress')) {
      await ctx.store.parties.update(ctx.orgId, link.partyId, { status: 'submitted' })
    }
    await emit(ctx, { subjectType: 'party', subjectId: link.partyId, kind: 'party.submitted', summary: 'Checks submitted by the party', payload: { linkId: link.id } })
  })
  return { partyId: link.partyId }
}
