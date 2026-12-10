import { sha256Hex } from '@identlayer/core'
import { z } from 'zod'
import { emit, parse, partyFor, requireWriter, UseCaseError, type Ctx } from './_ctx'
import { hashFromUploadPath } from './uploadPartyDocument'

export const SOURCE_TYPES = ['salary', 'savings', 'sale_of_property', 'business_income', 'inheritance', 'gift', 'loan_or_mortgage', 'investment', 'other'] as const

export const submitSourceOfFundsInput = z.object({
  partyId: z.string().min(1),
  dealId: z.string().min(1).nullable().default(null),
  /** `wealth` is asked of higher-risk customers and politically exposed persons. */
  kind: z.enum(['funds', 'wealth']).default('funds'),
  sourceType: z.enum(SOURCE_TYPES),
  /** What the party says this source contributes, in AED. Their own figure: an officer verifies the source separately. */
  amountAed: z.number().positive().max(1_000_000_000_000).nullable().default(null),
  description: z.string().trim().min(1).max(2000),
  /** What uploadPartyDocument returned for each file: its path in private storage and its hash. */
  documents: z.array(z.object({ path: z.string().min(1).max(512), sha256: z.string().regex(/^[0-9a-f]{64}$/), size: z.number().optional() })).max(20).default([]),
})
export type SubmitSourceOfFundsInput = z.input<typeof submitSourceOfFundsInput>

/**
 * Record where the money comes from, with references to the documents that
 * show it. Each reference must be a document uploaded for this same party
 * (uploadPartyDocument), and is checked against storage, so the record never
 * points at someone else's file or at one that is missing or has changed. This records what was
 * given. An officer verifies it separately (verifySourceOfFunds).
 */
export async function submitSourceOfFunds(ctx: Ctx, input: SubmitSourceOfFundsInput) {
  if (ctx.caller.kind === 'user') requireWriter(ctx)
  const data = parse(submitSourceOfFundsInput, input)
  const party = await partyFor(ctx, data.partyId)
  for (const document of data.documents) {
    if (hashFromUploadPath(ctx.orgId, party.id, document.path) !== document.sha256) {
      throw new UseCaseError('invalid_input', 'A document was not uploaded for this party', ['documents'])
    }
    const bytes = await ctx.gateways.storage.get(document.path)
    if (bytes === null || sha256Hex(bytes) !== document.sha256) {
      throw new UseCaseError('invalid_input', 'A document is missing from storage or has changed since it was uploaded', ['documents'])
    }
  }
  /* The record and its event are one write. */
  const { row } = await ctx.system.atomically(async () => {
    const row = await ctx.store.sourceOfFunds.insert(ctx.orgId, {
      partyId: party.id,
      dealId: data.dealId,
      kind: data.kind,
      sourceType: data.sourceType,
      amountAed: data.amountAed,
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
      payload: { sourceOfFundsId: row.id, sourceType: data.sourceType, amountAed: data.amountAed, documents: data.documents.map(({ path, sha256 }) => ({ path, sha256 })) },
      /* Source of wealth is an enhanced measure for a high rating: its presence would tell an agent the rating. */
      officerOnly: data.kind === 'wealth',
    })
    return { row }
  })
  return { sourceOfFunds: row }
}
