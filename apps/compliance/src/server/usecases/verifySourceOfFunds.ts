import { z } from 'zod'
import { emit, notFound, parse, requireNamedOfficer, type Ctx } from './_ctx'

export const verifySourceOfFundsInput = z.object({ sourceOfFundsId: z.string().min(1), note: z.string().trim().min(1).max(2000) })
export type VerifySourceOfFundsInput = z.input<typeof verifySourceOfFundsInput>

/**
 * An officer confirms they have checked the source of funds against the
 * documents. The guidance asks for it to be verified in every property
 * transaction (RE-030), which is a person's judgement, so only an officer can
 * record it.
 */
export async function verifySourceOfFunds(ctx: Ctx, input: VerifySourceOfFundsInput) {
  const officer = await requireNamedOfficer(ctx)
  const data = parse(verifySourceOfFundsInput, input)
  const row = await ctx.store.sourceOfFunds.get(ctx.orgId, data.sourceOfFundsId)
  if (row === null) throw notFound()
  /* The verification and its event are one write. */
  const { updated } = await ctx.system.atomically(async () => {
    const updated = await ctx.store.sourceOfFunds.update(ctx.orgId, row.id, { verifiedBy: officer.userId, verifiedAt: ctx.now.toISOString() })
    await emit(ctx, {
      subjectType: 'party',
      subjectId: row.partyId,
      kind: row.kind === 'funds' ? 'source_of_funds.verified' : 'source_of_wealth.verified',
      summary: row.kind === 'funds' ? 'Source of funds verified by the officer' : 'Source of wealth verified by the officer',
      payload: { sourceOfFundsId: row.id, note: data.note },
      officerOnly: row.kind === 'wealth',
    })
    return { updated }
  })
  return { sourceOfFunds: updated }
}
