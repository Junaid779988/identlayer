import type { PartyRow } from '@identlayer/core'
import { emit, type Ctx } from './_ctx'

/**
 * Link a party's new provider check to its company's at the provider, in
 * both directions: when an owner gets an applicant and its company already
 * has one, and when a company gets one and its owners already have theirs.
 * So whichever of the two starts second makes the link, once.
 *
 * Called by startVerification after the check row is written, outside any
 * transaction (it calls the provider). Writes no row: each link, or a failure
 * to make one, is an event on the company. A failure never stops the check:
 * the company's record shows it, and an officer can see the owner was not
 * linked (open question 136: no retry).
 */
export async function linkProviderOwners(ctx: Ctx, party: Pick<PartyRow, 'id' | 'kind'>, reference: string): Promise<void> {
  const linkOwner = ctx.gateways.identity.linkOwner
  if (linkOwner === undefined) return
  const links = await ctx.store.partyLinks.list(ctx.orgId)
  const pairs: Array<{ company: string; companyReference: string; owner: string; ownerReference: string; link: (typeof links)[number] }> = []
  for (const link of links) {
    if (link.childPartyId === party.id) {
      const company = await ctx.store.parties.get(ctx.orgId, link.parentPartyId)
      if (company?.kind === 'company' && company.sumsubApplicantId !== null) {
        pairs.push({ company: company.id, companyReference: company.sumsubApplicantId, owner: party.id, ownerReference: reference, link })
      }
    } else if (link.parentPartyId === party.id && party.kind === 'company') {
      const owner = await ctx.store.parties.get(ctx.orgId, link.childPartyId)
      if (owner !== null && owner.sumsubApplicantId !== null) {
        pairs.push({ company: party.id, companyReference: reference, owner: owner.id, ownerReference: owner.sumsubApplicantId, link })
      }
    }
  }
  for (const pair of pairs) {
    try {
      const linked = await linkOwner.call(ctx.gateways.identity, {
        companyReference: pair.companyReference,
        ownerReference: pair.ownerReference,
        role: pair.link.role,
        ownershipPercent: pair.link.ownershipPercent,
        controlBasis: pair.link.controlBasis,
      })
      await emit(ctx, {
        subjectType: 'party',
        subjectId: pair.company,
        kind: 'verification.owner_linked',
        summary: 'Owner linked to the company at the identity provider',
        payload: { ownerPartyId: pair.owner, partyLinkId: pair.link.id, provider: ctx.gateways.identity.provider, beneficiaryId: linked.beneficiaryId },
      })
    } catch {
      await emit(ctx, {
        subjectType: 'party',
        subjectId: pair.company,
        kind: 'verification.owner_link_failed',
        summary: 'Owner could not be linked to the company at the identity provider',
        payload: { ownerPartyId: pair.owner, partyLinkId: pair.link.id, provider: ctx.gateways.identity.provider },
      })
    }
  }
}
