import { z } from 'zod'
import { emit, notFound, parse, requireOfficer, type Ctx } from './_ctx'

export const recordEnhancedCheckInput = z.object({
  subjectType: z.enum(['party', 'deal']),
  subjectId: z.string().min(1),
  /** What was done, for example "Obtained source of wealth documents". */
  measure: z.string().trim().min(1).max(500),
  /** What it showed. */
  finding: z.string().trim().min(1).max(4000),
})
export type RecordEnhancedCheckInput = z.input<typeof recordEnhancedCheckInput>

/** Record an enhanced check. A party rated high cannot proceed until at least one is on record. */
export async function recordEnhancedCheck(ctx: Ctx, input: RecordEnhancedCheckInput) {
  const officer = requireOfficer(ctx)
  const data = parse(recordEnhancedCheckInput, input)
  const subject =
    data.subjectType === 'party' ? await ctx.store.parties.get(ctx.orgId, data.subjectId) : await ctx.store.deals.get(ctx.orgId, data.subjectId)
  if (subject === null) throw notFound()
  /* The check and its event are one write. */
  const { row } = await ctx.system.atomically(async () => {
    const row = await ctx.store.enhancedChecks.insert(ctx.orgId, {
      subjectType: data.subjectType,
      subjectId: data.subjectId,
      measure: data.measure,
      finding: data.finding,
      recordedBy: officer.userId,
    })
    await emit(ctx, {
      subjectType: data.subjectType,
      subjectId: data.subjectId,
      kind: 'enhanced_check.recorded',
      summary: 'Enhanced check recorded',
      payload: { enhancedCheckId: row.id, measure: data.measure },
      officerOnly: true,
    })
    return { row }
  })
  return { enhancedCheck: row }
}
