import { requiredReports } from '@identlayer/core'
import { z } from 'zod'
import { dealFor, emit, packFor, parse, requireWriter, today, UseCaseError, type Ctx } from './_ctx'
import { dealFile } from './_facts'
import { draftSpec } from './_reports'
import { dealReportParties, reportContextFor } from './_countries'

export const recordPaymentInput = z.object({
  dealId: z.string().min(1),
  payerPartyId: z.string().min(1).nullable().default(null),
  method: z.enum(['bank_transfer', 'cheque', 'cash', 'virtual_asset', 'mortgage', 'other']),
  amountAed: z.number().positive().max(1e12),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  thirdPartyPayer: z.boolean().default(false),
  virtualAssetConversion: z.enum(['none', 'from_virtual_asset', 'to_virtual_asset']).default('none'),
  /** True when a mixer, privacy coin or similar was used. It blocks "proceed" (DG-222). */
  anonymityEnhanced: z.boolean().default(false),
})
export type RecordPaymentInput = z.input<typeof recordPaymentInput>

/**
 * Record a payment on a deal, then ask the engine which reports the deal now
 * calls for and make sure a draft exists for each.
 *
 * Agents record payments, and agents must never learn that a report exists.
 * So the drafts are made through the system port, the events about them are
 * officer-only, and this function returns the payment and nothing else,
 * whatever the engine found.
 */
export async function recordPayment(ctx: Ctx, input: RecordPaymentInput) {
  requireWriter(ctx)
  const data = parse(recordPaymentInput, input)
  /*
   * A payment's day has happened: not after today in Dubai (today(ctx), the
   * business date). The form stops at the same day (max on the date field);
   * this holds it on the server too, for the API and any other caller
   * (parity pass, 10 December 2026).
   */
  if (data.paidOn !== null && data.paidOn > today(ctx)) throw new UseCaseError('invalid_input', 'The payment date cannot be in the future', ['paidOn: Use today or an earlier date'])
  const deal = await dealFor(ctx, data.dealId)
  const pack = await packFor(ctx)
  if (data.payerPartyId !== null) {
    const onDeal = await ctx.store.dealParties.list(ctx.orgId, { dealId: deal.id, partyId: data.payerPartyId })
    if (onDeal.length === 0) throw new UseCaseError('invalid_input', 'The payer is not a party on this deal', ['payerPartyId'])
  }
  /* The payment and its event are one write. The report drafts after it are not: the payment stays on record when they fail (see below). */
  const { payment } = await ctx.system.atomically(async () => {
    const payment = await ctx.store.payments.insert(ctx.orgId, {
      dealId: deal.id,
      payerPartyId: data.payerPartyId,
      method: data.method,
      amountAed: data.amountAed,
      paidOn: data.paidOn,
      thirdPartyPayer: data.thirdPartyPayer,
      virtualAssetConversion: data.virtualAssetConversion,
      anonymityEnhanced: data.anonymityEnhanced,
    })
    await emit(ctx, {
      subjectType: 'payment',
      subjectId: payment.id,
      kind: 'payment.recorded',
      summary: 'Payment recorded',
      payload: { dealId: deal.id, method: data.method, amountAed: data.amountAed, paidOn: data.paidOn },
    })
    return { payment }
  })

  /* Threshold reports only. A suspicion report is never raised from data: an officer flags it. */
  try {
    const required = requiredReports(await dealFile(ctx, deal), [], pack, reportContextFor(pack, await dealReportParties(ctx, deal.id)))
    /* The drafts and their events are one write: a failure leaves none of them, and the catch below records it. */
    await ctx.system.atomically(() =>
      ctx.system.syncReportDrafts(
        ctx.orgId,
        required.reports.map((report) => draftSpec(report, { dealId: deal.id, partyId: null })),
        ctx.now,
      ),
    )
  } catch {
    /*
     * The payment is on record. If this step failed and the error went back to
     * the agent, a failure that can only happen when a report is called for
     * would itself say so. The officer's record gets the failure instead, and
     * the answer to the agent stays the same. Nothing about the error is kept
     * in the summary.
     */
    await emit(ctx, {
      subjectType: 'deal',
      subjectId: deal.id,
      kind: 'report.draft_sync_failed',
      summary: 'Report drafts could not be checked after a payment. Check this deal by hand.',
      payload: { dealId: deal.id, paymentId: payment.id },
      officerOnly: true,
    })
  }
  return { payment }
}
