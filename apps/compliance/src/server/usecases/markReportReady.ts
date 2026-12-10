import { z } from 'zod'
import { emit, notFound, parse, requireNamedOfficer, storeCaller, type Ctx } from './_ctx'

export const markReportReadyInput = z.object({ reportId: z.string().min(1) })
export type MarkReportReadyInput = z.input<typeof markReportReadyInput>

/** The officer has read the draft and it is ready to be filed by them in goAML. */
export async function markReportReady(ctx: Ctx, input: MarkReportReadyInput) {
  await requireNamedOfficer(ctx)
  const data = parse(markReportReadyInput, input)
  const report = await ctx.store.reports.get(storeCaller(ctx), ctx.orgId, data.reportId)
  if (report === null) throw notFound()
  /* The report marked ready and its event are one write. */
  const { updated } = await ctx.system.atomically(async () => {
    const updated = await ctx.store.reports.update(storeCaller(ctx), ctx.orgId, report.id, { status: 'ready' })
    await emit(ctx, {
      subjectType: 'report',
      subjectId: report.id,
      kind: 'report.marked_ready',
      summary: `${report.type} marked ready to file`,
      payload: { reportId: report.id },
      officerOnly: true,
    })
    return { updated }
  })
  return { report: updated }
}
