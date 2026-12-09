import { z } from 'zod'
import { notPermitted, parse, UseCaseError, type Ctx } from './_ctx'
import { linkFlowView, requireLinkConsent } from './linkFlowView'
import { SOURCE_TYPES, submitSourceOfFunds } from './submitSourceOfFunds'

export const declareSourceOfFundsInput = z.object({
  sourceType: z.enum(SOURCE_TYPES),
  /** What the person says this source contributes, in AED. */
  amountAed: z.number().positive().max(1_000_000_000_000),
  description: z.string().trim().min(3).max(2000),
  /** What uploadPartyDocument returned for each file. Checked again against storage by submitSourceOfFunds. */
  documents: z.array(z.object({ path: z.string().min(1).max(512), sha256: z.string().regex(/^[0-9a-f]{64}$/) })).max(20).default([]),
})
export type DeclareSourceOfFundsInput = z.input<typeof declareSourceOfFundsInput>

/**
 * The link holder declares one source of the money, for themselves, on the
 * deal their link is for. The party and the deal come from the link, never
 * from the input. This records what the person says. An officer verifies it
 * separately (verifySourceOfFunds).
 */
export async function declareSourceOfFunds(ctx: Ctx, input: DeclareSourceOfFundsInput) {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const data = parse(declareSourceOfFundsInput, input)
  const view = await linkFlowView(ctx)
  requireLinkConsent(view)
  if (view.funds === null) throw new UseCaseError('blocked', 'This link does not ask where the money comes from')
  const { sourceOfFunds } = await submitSourceOfFunds(ctx, {
    partyId: ctx.caller.partyId,
    dealId: ctx.caller.dealId,
    kind: 'funds',
    sourceType: data.sourceType,
    amountAed: data.amountAed,
    description: data.description,
    documents: data.documents,
  })
  return { sourceOfFundsId: sourceOfFunds.id }
}
