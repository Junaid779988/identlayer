import { requiredReports, type DealFile } from '@identlayer/core'
import { z } from 'zod'
import { emit, notFound, packFor, parse, requireNamedOfficer, storeCaller, today, UseCaseError, type Ctx } from './_ctx'
import { dealFile } from './_facts'
import { draftSpec } from './_reports'
import { dealReportParties, reportContextFor } from './_countries'
import { WORDS } from './_words'

export const flagSuspicionInput = z
  .object({
    /** STR for a suspicious transaction, SAR for suspicious activity. The officer chooses. */
    reportType: z.enum(['STR', 'SAR']),
    dealId: z.string().min(1).nullable().default(null),
    partyId: z.string().min(1).nullable().default(null),
    /** The officer's grounds, in their own words. */
    reason: z.string().trim().min(1).max(8000),
  })
  .refine((value) => value.dealId !== null || value.partyId !== null, { message: WORDS.reports.subject, path: ['dealId'] })
export type FlagSuspicionInput = z.input<typeof flagSuspicionInput>

/**
 * An officer flags a suspicion, and a draft STR or SAR is created. This is
 * the only way one comes to exist: no data pattern raises it. The draft and
 * its event are officer-only. Nothing is sent anywhere: the officer files in
 * goAML themselves and then records the reference (markReportFiled).
 */
export async function flagSuspicion(ctx: Ctx, input: FlagSuspicionInput) {
  const officer = await requireNamedOfficer(ctx)
  const data = parse(flagSuspicionInput, input)
  const deal = data.dealId === null ? null : await ctx.store.deals.get(ctx.orgId, data.dealId)
  if (data.dealId !== null && deal === null) throw notFound()
  if (data.partyId !== null && (await ctx.store.parties.get(ctx.orgId, data.partyId)) === null) throw notFound()
  const pack = await packFor(ctx)

  const decisionId = `suspicion:${ctx.now.toISOString()}:${officer.userId}`
  const file: DealFile = deal ? await dealFile(ctx, deal) : { id: `party:${String(data.partyId)}`, type: 'sale', tenure: 'other', payments: [] }
  const required = requiredReports(
    file,
    [{ kind: 'suspicion', id: decisionId, reportType: data.reportType, officerUserId: officer.userId, decidedOn: today(ctx) }],
    pack,
    reportContextFor(pack, deal ? await dealReportParties(ctx, deal.id) : []),
  )
  const report = required.reports.find((item) => item.reportType === data.reportType && item.triggers.some((trigger) => trigger.decisionIds.includes(decisionId)))
  if (report === undefined) throw new UseCaseError('not_configured', 'The sector pack has no rule for this report type')

  const spec = draftSpec(report, { dealId: deal?.id ?? null, partyId: data.partyId }, { grounds: data.reason, flaggedBy: officer.userId })
  /* The draft and its event are one write. */
  const { created } = await ctx.system.atomically(async () => {
    const created = await ctx.store.reports.insert(storeCaller(ctx), ctx.orgId, {
      type: spec.type,
      dealId: spec.dealId,
      partyId: spec.partyId,
      status: 'draft',
      triggerRuleId: spec.triggerRuleId,
      dueAt: spec.dueAt,
      holdUntil: null,
      goamlReference: null,
      filedBy: null,
      filedAt: null,
      payload: spec.payload,
    })
    await emit(ctx, {
      subjectType: 'report',
      subjectId: created.id,
      kind: 'report.draft_created',
      summary: `${data.reportType} draft created after the officer flagged a suspicion`,
      payload: { reportId: created.id, dealId: spec.dealId, partyId: spec.partyId },
      officerOnly: true,
    })
    return { created }
  })
  return { report: created }
}
