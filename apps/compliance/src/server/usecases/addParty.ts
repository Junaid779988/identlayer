import { z } from 'zod'
import { dealFor, emit, parse, requireWriter, type Ctx } from './_ctx'

export const addPartyInput = z.object({
  dealId: z.string().min(1),
  side: z.enum(['buyer', 'seller']),
  kind: z.enum(['individual', 'company', 'legal_arrangement']),
  displayName: z.string().trim().min(1).max(200),
  residenceCountry: z.string().trim().length(2).toUpperCase().nullable().default(null),
  nationalityCountry: z.string().trim().length(2).toUpperCase().nullable().default(null),
})
export type AddPartyInput = z.input<typeof addPartyInput>

/** Add a buyer or seller to a deal. Both sides are checked (open question 15). */
export async function addParty(ctx: Ctx, input: AddPartyInput) {
  requireWriter(ctx)
  const data = parse(addPartyInput, input)
  const deal = await dealFor(ctx, data.dealId)
  /* The party, its place on the deal and the event are one write. */
  return ctx.system.atomically(async () => {
    const party = await ctx.store.parties.insert(ctx.orgId, {
      kind: data.kind,
      displayName: data.displayName,
      residenceCountry: data.residenceCountry,
      nationalityCountry: data.nationalityCountry,
      sumsubApplicantId: null,
      riskRating: null,
      status: 'invited',
    })
    const dealParty = await ctx.store.dealParties.insert(ctx.orgId, { dealId: deal.id, partyId: party.id, side: data.side })
    await emit(ctx, {
      subjectType: 'party',
      subjectId: party.id,
      kind: 'party.added',
      summary: data.side === 'buyer' ? 'Buyer added to the deal' : 'Seller added to the deal',
      payload: { dealId: deal.id, side: data.side, kind: data.kind },
    })
    return { party, dealParty }
  })
}
