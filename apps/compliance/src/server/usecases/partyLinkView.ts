import { cddCompleteness } from '@identlayer/core'
import { notPermitted, packFor, type Ctx } from './_ctx'
import { identityFailed, identityPassed, partyGraph } from './_facts'

/**
 * What the holder of a party link sees first: who is asking, who they are
 * being asked as, and which steps are still open. Built only from the party's
 * own records. It says nothing about screening results, risk or decisions.
 */
export async function partyLinkView(ctx: Ctx) {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const party = await ctx.store.parties.get(ctx.orgId, ctx.caller.partyId)
  if (party === null) throw notPermitted()
  const org = await ctx.system.publicOrganisation(ctx.orgId)
  const verifications = await ctx.store.verifications.list(ctx.orgId, { partyId: party.id })
  const funds = await ctx.store.sourceOfFunds.list(ctx.orgId, { partyId: party.id })
  const pack = await packFor(ctx)
  const ownership = party.kind === 'individual' ? null : cddCompleteness(await partyGraph(ctx, party.id), pack).ownership
  return {
    organisation: org,
    party: { id: party.id, kind: party.kind, displayName: party.displayName, status: party.status },
    identitySimulated: ctx.gateways.identity.simulated,
    steps: {
      consent: party.status !== 'invited',
      identity: identityPassed(verifications) ? ('done' as const) : identityFailed(verifications) ? ('try_again' as const) : ('open' as const),
      /** Null for an individual: the step does not apply. */
      owners: party.kind === 'individual' ? null : (ownership?.beneficialOwners.length ?? 0) > 0,
      sourceOfFunds: funds.some((item) => item.kind === 'funds'),
    },
  }
}
