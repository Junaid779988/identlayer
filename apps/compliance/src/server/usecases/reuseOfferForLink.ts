import { linkIdentityState, reuseOffer } from '@identlayer/core'
import { notPermitted, type Ctx } from './_ctx'
import { latestReused, quietly, readReceipt, REUSE_CONSENT_VERSION, reuseOpenOnLink } from './_reuse'

/**
 * What the reuse step shows the person on a link.
 *
 * `offer`: they hold a passed identity check from another identlayer
 * brokerage and may share it here. `shared`: they already did, and may stop
 * future sharing. `none`: the step does not appear, which is also the answer
 * while the flag is off, for a company, and when the provider seam is not
 * connected.
 */
export type ReuseLinkView =
  | { state: 'none' }
  | { state: 'offer'; organisation: string; verifiedAt: string; consentVersion: string; simulated: boolean }
  | { state: 'shared'; organisation: string; verifiedAt: string; sharedAt: string; withdrawnAt: string | null; simulated: boolean }

/**
 * Reads only the link holder's own party, its own verifications and what the
 * provider says about the person. Never the other brokerage's name, and
 * nothing of its screening, risk, decisions or reports: the provider record
 * holds none of them.
 */
export async function reuseOfferForLink(ctx: Ctx): Promise<ReuseLinkView> {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  if (!(await reuseOpenOnLink(ctx))) return { state: 'none' }
  const party = await ctx.store.parties.get(ctx.orgId, ctx.caller.partyId)
  if (party === null) throw notPermitted()
  const org = await ctx.system.publicOrganisation(ctx.orgId)
  const organisation = org?.name ?? ''
  const gateway = ctx.gateways.reuse
  const verifications = await ctx.store.verifications.list(ctx.orgId, { partyId: party.id })

  const reused = latestReused(verifications)
  if (reused !== null) {
    const receipt = await readReceipt(ctx, reused)
    if (receipt === null) return { state: 'none' }
    const withdrawnAt = await quietly(() => gateway.withdrawnAt(receipt.recordReference), null)
    return { state: 'shared', organisation, verifiedAt: receipt.sourceVerifiedAt, sharedAt: reused.createdAt, withdrawnAt, simulated: receipt.simulated }
  }

  const record = await quietly(() => gateway.find({ orgId: ctx.orgId, partyId: party.id }), null)
  const decision = reuseOffer({ flagOn: true, partyKind: party.kind, receivingOrgId: ctx.orgId, receivingIdentity: linkIdentityState(verifications), record })
  if (!decision.offer || record === null) return { state: 'none' }
  return { state: 'offer', organisation, verifiedAt: record.verifiedAt, consentVersion: REUSE_CONSENT_VERSION, simulated: gateway.simulated }
}
