import { z } from 'zod'
import { emit, organisation, packFor, parse, requireWriter, UseCaseError, type Ctx } from './_ctx'

export const createDealInput = z.object({
  type: z.enum(['sale', 'purchase']),
  emirate: z.string().trim().min(1).max(80),
  community: z.string().trim().min(1).max(120),
  unit: z.string().trim().min(1).max(40),
  permitOrTitleReference: z.string().trim().max(80).nullable().default(null),
  tenure: z.enum(['freehold', 'leasehold', 'other', 'unknown']).default('unknown'),
  priceAed: z.number().positive().max(1e12).nullable().default(null),
  /** Officers and owners may start a deal for an agent. An agent's own deals are always theirs. */
  agentUserId: z.string().min(1).optional(),
})
export type CreateDealInput = z.input<typeof createDealInput>

/** Start a deal. Its status is `open` until an officer records a decision. */
export async function createDeal(ctx: Ctx, input: CreateDealInput) {
  const user = requireWriter(ctx)
  const data = parse(createDealInput, input)
  await organisation(ctx)
  const pack = await packFor(ctx)
  const agentUserId = user.role === 'agent' ? user.userId : (data.agentUserId ?? user.userId)
  if (agentUserId !== user.userId) {
    const memberships = await ctx.store.memberships.list(ctx.orgId, { userId: agentUserId })
    if (!memberships.some((row) => row.role !== 'viewer')) {
      throw new UseCaseError('invalid_input', 'The agent named for this deal is not a member of this organisation', ['agentUserId'])
    }
  }
  /* The deal and its event are one write. */
  const { deal } = await ctx.system.atomically(async () => {
    const deal = await ctx.store.deals.insert(ctx.orgId, {
      sector: pack.id,
      type: data.type,
      emirate: data.emirate,
      community: data.community,
      unit: data.unit,
      permitOrTitleReference: data.permitOrTitleReference,
      tenure: data.tenure,
      priceAed: data.priceAed,
      status: 'open',
      agentUserId,
    })
    await emit(ctx, { subjectType: 'deal', subjectId: deal.id, kind: 'deal.created', summary: 'Deal started', payload: data })
    return { deal }
  })
  return { deal }
}
