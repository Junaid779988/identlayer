/**
 * Legal holds and what an officer sees of retention on a record.
 *
 * A legal hold keeps a deal or party from the retention purge whatever its
 * retention date (brief, section 15). It can reveal an investigation, so it
 * is officer-only everywhere: the store masks it from everyone else, the
 * database lets only officers read it (legal_holds_select), and its events
 * are officer-only. The named officer places and releases a hold, each time
 * with a written reason. A hold is never edited or deleted: the release is
 * recorded once on the row (released_at, released_by, release_reason) and as
 * an event.
 */
import type { LegalHoldRow } from '@identlayer/core'
import { z } from 'zod'
import { emit, notFound, parse, requireNamedOfficer, seesOfficerOnly, UseCaseError, type Ctx } from './_ctx'
import { actorView, requireOfficerView, sourceView, type ActorView, type SourceView } from './_console'
import { retentionOf } from './recomputeRetention'

const subject = { subjectType: z.enum(['deal', 'party']), subjectId: z.string().min(1) }

async function requireSubject(ctx: Ctx, subjectType: 'deal' | 'party', subjectId: string): Promise<void> {
  const row = subjectType === 'deal' ? await ctx.store.deals.get(ctx.orgId, subjectId) : await ctx.store.parties.get(ctx.orgId, subjectId)
  if (row === null) throw notFound()
}

export const placeLegalHoldInput = z.object({ ...subject, reason: z.string().trim().min(1).max(4000) })
export type PlaceLegalHoldInput = z.input<typeof placeLegalHoldInput>

/** "Place a legal hold". One live hold per record: a second is refused until the first is released. */
export async function placeLegalHold(ctx: Ctx, input: PlaceLegalHoldInput): Promise<{ hold: LegalHoldRow }> {
  const officer = await requireNamedOfficer(ctx)
  const data = parse(placeLegalHoldInput, input)
  await requireSubject(ctx, data.subjectType, data.subjectId)
  /* The hold and its event are one write. */
  return ctx.system.atomically(async () => {
    const live = (await ctx.store.legalHolds.list(ctx.orgId, { subjectType: data.subjectType, subjectId: data.subjectId })).filter((row) => row.releasedAt === null)
    if (live.length > 0) throw new UseCaseError('conflict', 'This record is already under a legal hold')
    const hold = await ctx.store.legalHolds.insert(ctx.orgId, { subjectType: data.subjectType, subjectId: data.subjectId, reason: data.reason, placedBy: officer.userId, releasedAt: null })
    await emit(ctx, {
      subjectType: data.subjectType,
      subjectId: data.subjectId,
      kind: 'legal_hold.placed',
      summary: 'Legal hold placed',
      payload: { holdId: hold.id, reason: data.reason },
      officerOnly: true,
    })
    return { hold }
  })
}

export const releaseLegalHoldInput = z.object({ holdId: z.string().min(1), reason: z.string().trim().min(1).max(4000) })
export type ReleaseLegalHoldInput = z.input<typeof releaseLegalHoldInput>

/** "Release the legal hold": recorded once, with the officer's reason. The retention date applies again. */
export async function releaseLegalHold(ctx: Ctx, input: ReleaseLegalHoldInput): Promise<{ hold: LegalHoldRow }> {
  const officer = await requireNamedOfficer(ctx)
  const data = parse(releaseLegalHoldInput, input)
  return ctx.system.atomically(async () => {
    const existing = await ctx.store.legalHolds.get(ctx.orgId, data.holdId)
    if (existing === null) throw notFound()
    if (existing.releasedAt !== null) throw new UseCaseError('conflict', 'This legal hold is already released')
    const hold = await ctx.store.legalHolds.update(ctx.orgId, existing.id, { releasedAt: ctx.now.toISOString(), releasedBy: officer.userId, releaseReason: data.reason })
    await emit(ctx, {
      subjectType: existing.subjectType,
      subjectId: existing.subjectId,
      kind: 'legal_hold.released',
      summary: 'Legal hold released',
      payload: { holdId: existing.id, reason: data.reason },
      officerOnly: true,
    })
    return { hold }
  })
}

export const retentionForOfficerInput = z.object(subject)
export type RetentionForOfficerInput = z.input<typeof retentionForOfficerInput>

export interface RetentionPanelView {
  /** Null: none of the events that start the period has happened, so the record is kept. */
  retainUntil: string | null
  basis: { kind: string; occurredOn: string } | null
  explanation: string
  source: SourceView
  events: Array<{ id: string; kind: string; occurredOn: string }>
  holds: Array<{ id: string; reason: string; placedBy: ActorView; placedAt: string; releasedAt: string | null; releasedBy: ActorView | null; releaseReason: string | null }>
  underLegalHold: boolean
  /** The purge is off until the owner approves (docs/OPEN_QUESTIONS.md question 137). */
  purge: 'off'
  /** Only the named officer places and releases holds. */
  canManageHolds: boolean
}

/** What the record page shows under "Retention": the date, why, the events behind it and the holds. Officers and owners only. */
export async function retentionForOfficer(ctx: Ctx, input: RetentionForOfficerInput): Promise<RetentionPanelView> {
  await requireOfficerView(ctx)
  const data = parse(retentionForOfficerInput, input)
  await requireSubject(ctx, data.subjectType, data.subjectId)
  const retention = await retentionOf(ctx, data.subjectType, data.subjectId)
  const events = (await ctx.store.retentionEvents.list(ctx.orgId, { subjectType: data.subjectType, subjectId: data.subjectId }))
    .map((row) => ({ id: row.id, kind: row.kind as string, occurredOn: row.occurredOn }))
    .sort((a, b) => (a.occurredOn < b.occurredOn ? 1 : -1))
  const holds = (await ctx.store.legalHolds.list(ctx.orgId, { subjectType: data.subjectType, subjectId: data.subjectId }))
    .map((row) => ({ id: row.id, reason: row.reason, placedBy: actorView(row.placedBy), placedAt: row.createdAt, releasedAt: row.releasedAt, releasedBy: row.releasedBy === null || row.releasedBy === undefined ? null : actorView(row.releasedBy), releaseReason: row.releaseReason ?? null }))
    .sort((a, b) => (a.placedAt < b.placedAt ? 1 : -1))
  let canManageHolds = false
  try {
    await requireNamedOfficer(ctx)
    canManageHolds = true
  } catch {
    canManageHolds = false
  }
  return {
    retainUntil: retention.retainUntil,
    basis: retention.basis,
    explanation: retention.explanation,
    source: sourceView(retention.source),
    events,
    holds,
    underLegalHold: retention.underLegalHold,
    purge: 'off',
    canManageHolds: canManageHolds && seesOfficerOnly(ctx),
  }
}
