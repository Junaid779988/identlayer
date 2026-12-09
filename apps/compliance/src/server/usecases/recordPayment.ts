import { requiredReports } from '@identlayer/core'
import { z } from 'zod'
import { dealFor, emit, packFor, parse, requireWriter, type Ctx } from './_ctx'
import { dealFile } from './_facts'
import { draftSpec } from './_reports'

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
  const deal = await dealFor(ctx, data.dealId)
  const pack = await packFor(ctx)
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

  /* Threshold reports only. A suspicion report is never raised from data: an officer flags it. */
  const required = requiredReports(await dealFile(ctx, deal), [], pack)
  await ctx.system.syncReportDrafts(
    ctx.orgId,
    required.reports.map((report) => draftSpec(report, { dealId: deal.id, partyId: null })),
    ctx.now,
  )
  return { payment }
}
