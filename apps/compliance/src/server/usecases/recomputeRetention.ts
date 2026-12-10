import { dubaiDate, retentionUntil, type RetentionEvent, type RetentionResult } from '@identlayer/core'
import { z } from 'zod'
import { emit, notPermitted, packFor, parse, requireUser, seesOfficerOnly, type Ctx } from './_ctx'

const subject = {
  subjectType: z.enum(['deal', 'party']),
  subjectId: z.string().min(1),
}

/** The events the retention period runs from (RetentionRule.events in the sector pack; ER-100 for real estate). */
export const RETENTION_EVENT_KINDS = ['relationship_ended', 'occasional_transaction_completed', 'inspection_completed', 'investigation_completed', 'final_judgment', 'entity_dissolved'] as const
export type RetentionEventKindInput = (typeof RETENTION_EVENT_KINDS)[number]

export const recordRetentionEventInput = z.object({
  ...subject,
  kind: z.enum(RETENTION_EVENT_KINDS),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})
export type RecordRetentionEventInput = z.input<typeof recordRetentionEventInput>

export const recomputeRetentionInput = z.object(subject)
export type RecomputeRetentionInput = z.input<typeof recomputeRetentionInput>

export type RetentionView = RetentionResult & { underLegalHold: boolean }

/**
 * The retention date of one record, with no access check: for use-cases that
 * have already checked the person (and for the retention job, which runs as
 * the system). The pack's period runs from the latest event recorded for it.
 */
export async function retentionOf(ctx: Ctx, subjectType: 'deal' | 'party', subjectId: string): Promise<RetentionView> {
  const pack = await packFor(ctx)
  const rows = await ctx.store.retentionEvents.list(ctx.orgId, {
    subjectType,
    subjectId,
  })
  const events: RetentionEvent[] = rows.map((row) => ({
    kind: row.kind,
    occurredOn: row.occurredOn,
  }))
  const result = retentionUntil({ events }, pack)
  const holds = await ctx.store.legalHolds.list(ctx.orgId, {
    subjectType,
    subjectId,
  })
  return {
    ...result,
    underLegalHold: holds.some((hold) => hold.releasedAt === null),
  }
}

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
  return retentionOf(ctx, data.subjectType, data.subjectId)
}

/**
 * Write a retention event and its `retention.recomputed` event as one write,
 * after the caller's own checks. Used by
 * recordRetentionEvent and by the flows that end a relationship
 * (recordDecision: decline and exit the relationship).
 */
export async function writeRetentionEvent(
  ctx: Ctx,
  data: {
    subjectType: 'deal' | 'party'
    subjectId: string
    kind: RetentionEventKindInput
    occurredOn: string
  },
) {
  /* Inside a caller's atomically this joins that transaction (both implementations nest). */
  return ctx.system.atomically(async () => {
    const row = await ctx.store.retentionEvents.insert(ctx.orgId, {
      subjectType: data.subjectType,
      subjectId: data.subjectId,
      /* investigation_completed is in every pack and, since 20261210210000_retention_and_jobs.sql, in the database enum. */
      kind: data.kind,
      occurredOn: data.occurredOn,
    })
    const retention = await retentionOf(ctx, data.subjectType, data.subjectId)
    await emit(ctx, {
      subjectType: data.subjectType,
      subjectId: data.subjectId,
      kind: 'retention.recomputed',
      summary: 'Retention date recomputed',
      payload: {
        retentionEventId: row.id,
        kind: data.kind,
        occurredOn: data.occurredOn,
        retainUntil: retention.retainUntil,
      },
      /* The kind can name an investigation, an inspection or a judgment: officers only (CLAUDE.md rule 3). */
      officerOnly: true,
    })
    return { row, retention }
  })
}

/** Record one of the events the retention period runs from, then recompute the date. */
export async function recordRetentionEvent(ctx: Ctx, input: RecordRetentionEventInput) {
  requireUser(ctx)
  if (!seesOfficerOnly(ctx)) throw notPermitted()
  const data = parse(recordRetentionEventInput, input)
  /* The retention event, the new date and its event are one write. */
  const { row, retention } = await ctx.system.atomically(() => writeRetentionEvent(ctx, data))
  return { retentionEvent: row, retention }
}

/** Today in Dubai, the day a relationship-ending decision is dated. */
export function retentionDay(ctx: Ctx): string {
  return dubaiDate(ctx.now)
}
