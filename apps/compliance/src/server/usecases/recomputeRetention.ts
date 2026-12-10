import { retentionUntil, type RetentionEvent } from '@identlayer/core'
import { z } from 'zod'
import { emit, notPermitted, packFor, parse, requireUser, seesOfficerOnly, type Ctx } from './_ctx'

const subject = { subjectType: z.enum(['deal', 'party']), subjectId: z.string().min(1) }

export const recordRetentionEventInput = z.object({
  ...subject,
  kind: z.enum(['relationship_ended', 'occasional_transaction_completed', 'inspection_completed', 'final_judgment', 'entity_dissolved']),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})
export type RecordRetentionEventInput = z.input<typeof recordRetentionEventInput>

export const recomputeRetentionInput = z.object(subject)
export type RecomputeRetentionInput = z.input<typeof recomputeRetentionInput>

/**
 * How long a record must be kept, from the pack's retention rule: the period
 * runs from the latest of the events recorded for it, so the date moves when
 * a later inspection or judgment is recorded. Until one of the events has
 * happened the answer is null, which means "keep".
 */
export async function recomputeRetention(ctx: Ctx, input: RecomputeRetentionInput) {
  requireUser(ctx)
  if (!seesOfficerOnly(ctx)) throw notPermitted()
  const data = parse(recomputeRetentionInput, input)
  const pack = await packFor(ctx)
  const rows = await ctx.store.retentionEvents.list(ctx.orgId, { subjectType: data.subjectType, subjectId: data.subjectId })
  const events: RetentionEvent[] = rows.map((row) => ({ kind: row.kind, occurredOn: row.occurredOn }))
  const result = retentionUntil({ events }, pack)
  const holds = await ctx.store.legalHolds.list(ctx.orgId, { subjectType: data.subjectType, subjectId: data.subjectId })
  return { ...result, underLegalHold: holds.some((hold) => hold.releasedAt === null) }
}

/** Record one of the events the retention period runs from, then recompute the date. */
export async function recordRetentionEvent(ctx: Ctx, input: RecordRetentionEventInput) {
  requireUser(ctx)
  if (!seesOfficerOnly(ctx)) throw notPermitted()
  const data = parse(recordRetentionEventInput, input)
  /* The retention event, the new date and its event are one write. */
  const { row, retention } = await ctx.system.atomically(async () => {
    const row = await ctx.store.retentionEvents.insert(ctx.orgId, {
      subjectType: data.subjectType,
      subjectId: data.subjectId,
      kind: data.kind,
      occurredOn: data.occurredOn,
    })
    const retention = await recomputeRetention(ctx, { subjectType: data.subjectType, subjectId: data.subjectId })
    await emit(ctx, {
      subjectType: data.subjectType,
      subjectId: data.subjectId,
      kind: 'retention.recomputed',
      summary: 'Retention date recomputed',
      payload: { retentionEventId: row.id, kind: data.kind, occurredOn: data.occurredOn, retainUntil: retention.retainUntil },
    })
    return { row, retention }
  })
  return { retentionEvent: row, retention }
}
