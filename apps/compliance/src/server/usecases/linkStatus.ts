import { isLinkStatusView, linkFlowSteps, linkStatusView, type LinkStatusView, type OwnerLinkFacts } from '@identlayer/core'

export type { LinkStatusView } from '@identlayer/core'
import { notPermitted, packFor, UseCaseError, type Ctx } from './_ctx'
import { partyGraph } from './_facts'
import { submitLinkFlow } from './submitLinkFlow'
import { linkFlowRole, linkFlowRules, ownerLinkFacts } from './linkFlowView'

/**
 * The buyer's status page (brief 7.3, 7.6): after they send their details,
 * and whenever they open their used link again before it expires (open
 * question 164). Only the link holder's own progress: the steps they sent and
 * how far each owner named beneath them has got with their own link. Built by
 * core's linkStatusView from facts the holder and the owners made
 * themselves, and checked against its fixed shape before it leaves, so no
 * outcome, rating, hold, match, decision or report reaches it.
 */
export async function linkStatusForHolder(ctx: Ctx): Promise<LinkStatusView> {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const link = await ctx.store.links.get(ctx.orgId, ctx.caller.linkId)
  if (link === null || link.partyId !== ctx.caller.partyId) throw notPermitted()
  if (link.usedAt === null) throw new UseCaseError('blocked', 'The details have not been sent yet')
  const party = await ctx.store.parties.get(ctx.orgId, link.partyId)
  if (party === null) throw notPermitted()
  const org = await ctx.system.publicOrganisation(ctx.orgId)
  const pack = await packFor(ctx)
  const rules = linkFlowRules(pack, party.kind)
  const role = await linkFlowRole(ctx, party.id, ctx.caller.dealId)
  const steps = linkFlowSteps({ role, ownershipRequired: rules.thresholdPercent !== null, fundsRequired: rules.fundsRequired })

  const owners: Array<{ displayName: string; forEntity: string | null; facts: OwnerLinkFacts }> = []
  if (steps.includes('owners')) {
    const graph = await partyGraph(ctx, party.id)
    const names = new Map(graph.parties.map((node) => [node.id, node.displayName ?? '']))
    const kinds = new Map(graph.parties.map((node) => [node.id, node.kind]))
    const seen = new Set<string>()
    for (const owner of graph.links) {
      if (kinds.get(owner.holderId) !== 'individual' || seen.has(owner.holderId) || owner.holderId === party.id) continue
      seen.add(owner.holderId)
      owners.push({
        displayName: names.get(owner.holderId) ?? '',
        forEntity: owner.entityId === party.id ? null : (names.get(owner.entityId) ?? null),
        facts: await ownerLinkFacts(ctx, owner.holderId),
      })
    }
  }

  const view = linkStatusView({ organisation: org?.name ?? '', name: party.displayName, sentAt: link.usedAt, steps, owners })
  /* Fails closed: anything beyond the fixed shape never reaches the buyer. */
  if (!isLinkStatusView(view)) throw new UseCaseError('blocked', 'The status could not be shown')
  return view
}

/**
 * "Send" on the link, then the status page in the same request. The send is
 * on the record once submitLinkFlow returns and the link is used, so a status
 * read that fails after it must not turn the send into an error: the person
 * would try again and meet a link that no longer sends. They get the done
 * screen without the panel instead, and the used link shows the status page
 * when they open it again (open question 164).
 */
export async function submitLinkFlowWithStatus(ctx: Ctx): Promise<{ submitted: true; status: LinkStatusView | null }> {
  await submitLinkFlow(ctx)
  const status = await linkStatusForHolder(ctx).catch(() => null)
  return { submitted: true, status }
}
