import { z } from 'zod'
import { emit, notFound, parse, requireNamedOfficer, storeCaller, today, UseCaseError, type Ctx } from './_ctx'

export const markReportFiledInput = z.object({
  reportId: z.string().min(1),
  /** The reference goAML gave the officer when they filed. Entered by hand: nothing is submitted from here. */
  goamlReference: z.string().trim().min(1).max(120),
  /** The day the officer filed it in goAML. */
  filedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})
export type MarkReportFiledInput = z.input<typeof markReportFiledInput>

/**
 * "Mark as filed in goAML". The officer has filed the report themselves and
 * records the reference and date. It is written as an append-only filing, and
 * the store marks the report filed from it. A filed report cannot be edited.
 */
export async function markReportFiled(ctx: Ctx, input: MarkReportFiledInput) {
  await requireNamedOfficer(ctx)
  const data = parse(markReportFiledInput, input)
  /*
   * The day it was filed has happened: not after today in Dubai (today(ctx),
   * the business date). The form stops at the same day; this holds it on the
   * server too (dates review, 10 December 2026).
   */
  if (data.filedOn > today(ctx)) throw new UseCaseError('invalid_input', 'The filing date cannot be in the future', ['filedOn: Use today or an earlier date'])
  const report = await ctx.store.reports.get(storeCaller(ctx), ctx.orgId, data.reportId)
  if (report === null) throw notFound()
  /* The filing, the report marked filed and the event are one write. */
  const { filing } = await ctx.system.atomically(async () => {
    const filing = await ctx.store.reportFilings.append(storeCaller(ctx), ctx.orgId, {
      reportId: report.id,
      goamlReference: data.goamlReference,
      /*
       * One rule in both modes (parity pass, 10 December 2026): filed_at is
       * the moment the filing is recorded, stamped by the store's clock (the
       * database's in supabase mode, the local store's in local mode), never
       * a time the caller chooses, so a filing cannot be back-dated. The day
       * the officer says they filed in goAML is kept on the filing as typed
       * (goamlFiledOn, goaml_filed_on; parity review: an event keeps only
       * the hash of its payload, so the payload alone lost it). The proceed
       * guard's reportedOn is the Dubai date of filed_at, never earlier than
       * that day, so a hold counts from the recording and is never shorter
       * (open question 194).
       */
      filedAt: ctx.now.toISOString(),
      goamlFiledOn: data.filedOn,
    })
    await emit(ctx, {
      subjectType: 'report_filing',
      subjectId: filing.id,
      kind: 'report_filing.recorded',
      /* The reference stays out of the summary: summaries carry no identifiers. */
      summary: `${report.type} marked as filed by the officer`,
      payload: { reportId: report.id, filingId: filing.id, goamlReference: data.goamlReference, filedOn: data.filedOn },
      officerOnly: true,
    })
    return { filing }
  })
  return { filing }
}
