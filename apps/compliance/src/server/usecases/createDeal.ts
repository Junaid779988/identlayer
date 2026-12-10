import { PAYMENT_METHODS, type PaymentMethod } from '@identlayer/core'
import { z } from 'zod'
import { savedName } from './_names'
import { emit, organisation, packFor, parse, requireWriter, UseCaseError, type Ctx } from './_ctx'
import { WORDS } from './_words'

export const createDealInput = z.object({
  type: z.enum(['sale', 'purchase']),
  emirate: z.string().trim().min(1).max(80),
  community: savedName(1, 120, 'community'),
  unit: savedName(1, 40, 'unit'),
  permitOrTitleReference: z.string().trim().max(80).nullable().default(null),
  tenure: z.enum(['freehold', 'leasehold', 'other', 'unknown']).default('unknown'),
  priceAed: z.number().positive().max(1e12).nullable().default(null),
  /**
   * How the agent expects the deal to be paid (brief section 8). Kept on the
   * deal for the pack's payment monitoring rule (the real estate pack cites
   * RE-076), which the console compares with the payments recorded. Each
   * method once; none is a valid answer.
   */
  expectedPaymentMethods: expectedPaymentMethodsSchema(),
  /** Officers and owners may start a deal for an agent. An agent's own deals are always theirs. */
  agentUserId: z.string().min(1).optional(),
})
/** The six methods a payment can name, each at most once, in the screens' order. */
export function expectedPaymentMethodsSchema() {
  return z
    .array(z.enum(PAYMENT_METHODS as unknown as [PaymentMethod, ...PaymentMethod[]]))
    .max(PAYMENT_METHODS.length)
    .default([])
    .refine((methods) => new Set(methods).size === methods.length, { message: WORDS.deals.paymentMethodOnce })
    .transform((methods) => PAYMENT_METHODS.filter((method) => methods.includes(method)))
}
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
      expectedPaymentMethods: data.expectedPaymentMethods,
      status: 'open',
      agentUserId,
    })
    await emit(ctx, { subjectType: 'deal', subjectId: deal.id, kind: 'deal.created', summary: 'Deal started', payload: data })
    return { deal }
  })
  return { deal }
}
