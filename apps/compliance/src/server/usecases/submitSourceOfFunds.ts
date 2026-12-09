import { sha256Hex } from '@identlayer/core'
import { z } from 'zod'
import { emit, parse, partyFor, requireWriter, UseCaseError, type Ctx } from './_ctx'

export const SOURCE_TYPES = ['salary', 'savings', 'sale_of_property', 'business_income', 'inheritance', 'gift', 'loan_or_mortgage', 'investment', 'other'] as const

export const submitSourceOfFundsInput = z.object({
  partyId: z.string().min(1),
  dealId: z.string().min(1).nullable().default(null),
  /** `wealth` is asked of higher-risk customers and politically exposed persons. */
  kind: z.enum(['funds', 'wealth']).default('funds'),
  sourceType: z.enum(SOURCE_TYPES),
  description: z.string().trim().min(1).max(2000),
  /** Files already placed in private storage, each with the hash returned when it was stored. */
  documents: z.array(z.object({ path: z.string().min(1).max(512), sha256: z.string().regex(/^[0-9a-f]{64}$/) })).max(20).default([]),
})
export type SubmitSourceOfFundsInput = z.input<typeof submitSourceOfFundsInput>

/**
 * Record where the money comes from, with references to the documents that
 * show it. Each reference is checked against storage, so the record never
 * points at a file that is missing or has changed. This records what was
 * given. An officer verifies it separately (verifySourceOfFunds).
 */
export async function submitSourceOfFunds(ctx: Ctx, input: SubmitSourceOfFundsInput) {
  if (ctx.caller.kind === 'user') requireWriter(ctx)
  const data = parse(submitSourceOfFundsInput, input)
  const party = await partyFor(ctx, data.partyId)
  for (const document of data.documents) {
    const bytes = await ctx.gateways.storage.get(document.path)
    if (bytes === null || sha256Hex(bytes) !== document.sha256) {
      throw new UseCaseError('invalid_input', 'A document is missing from storage or has changed since it was uploaded', ['documents'])
    }
  }
  const row = await ctx.store.sourceOfFunds.insert(ctx.orgId, {
    partyId: party.id,
    dealId: data.dealId,
    kind: data.kind,
    sourceType: data.sourceType,
    description: data.description,
    documentPaths: data.documents.map((document) => document.path),
    verifiedBy: null,
    verifiedAt: null,
  })
  await emit(ctx, {
    subjectType: 'party',
    subjectId: party.id,
    kind: data.kind === 'funds' ? 'source_of_funds.submitted' : 'source_of_wealth.submitted',
    summary: data.kind === 'funds' ? 'Source of funds received' : 'Source of wealth received',
    payload: { sourceOfFundsId: row.id, sourceType: data.sourceType, documents: data.documents },
  })
  return { sourceOfFunds: row }
}
