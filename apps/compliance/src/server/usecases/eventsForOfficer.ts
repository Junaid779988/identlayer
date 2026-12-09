import type { EventRecord } from '@identlayer/core'
import { z } from 'zod'
import { parse, storeCaller, type Ctx } from './_ctx'
import { actorView, requireOfficerView, type ActorView } from './_console'

export const EVENTS_PAGE_SIZE = 50

export const eventsForOfficerInput = z.object({
  /** For example `party`, `deal`, `report`. Empty for all. */
  subjectType: z.string().trim().max(60).optional(),
  /** `officer_only`: what only compliance may read. `everyone`: what the whole brokerage may read. */
  visibility: z.enum(['all', 'officer_only', 'everyone']).default('all'),
  /** `people`, `links` (party link holders) or `system`. */
  actor: z.enum(['all', 'people', 'links', 'system']).default('all'),
  page: z.number().int().min(1).max(100_000).default(1),
})
export type EventsForOfficerInput = z.input<typeof eventsForOfficerInput>

export interface AuditEvent {
  seq: number
  at: string
  actor: ActorView
  kind: string
  subjectType: string
  subjectId: string
  summary: string
  officerOnly: boolean
  hash: string
  prevHash: string
  payloadHash: string
}

export interface AuditView {
  /** The whole chain recomputed now: every sequence number, link and hash. */
  chain: { ok: boolean; events: number; firstBrokenSeq: number | null; reason: string | null; checkedAt: string }
  events: AuditEvent[]
  /** How many events match the filter, across all pages. */
  matching: number
  page: number
  pages: number
  subjectTypes: { value: string; count: number }[]
}

/**
 * The organisation's event chain, newest first, with a filter, and the result
 * of verifying the whole chain at the time of asking. Events are never edited
 * or removed: this only reads. For officers only, because the full chain
 * holds the events about reports.
 */
export async function eventsForOfficer(ctx: Ctx, input: EventsForOfficerInput = {}): Promise<AuditView> {
  await requireOfficerView(ctx)
  const data = parse(eventsForOfficerInput, input)
  const all = (await ctx.store.events.list(storeCaller(ctx), ctx.orgId)) as EventRecord[]
  const check = await ctx.store.events.verify(ctx.orgId)

  const counts = new Map<string, number>()
  for (const event of all) counts.set(event.subjectType, (counts.get(event.subjectType) ?? 0) + 1)

  const matching = all.filter((event) => {
    if (data.subjectType !== undefined && data.subjectType !== '' && event.subjectType !== data.subjectType) return false
    if (data.visibility === 'officer_only' && !event.officerOnly) return false
    if (data.visibility === 'everyone' && event.officerOnly) return false
    if (data.actor !== 'all') {
      const kind = event.actor.startsWith('link:') ? 'links' : event.actor.startsWith('system:') ? 'system' : 'people'
      if (kind !== data.actor) return false
    }
    return true
  })
  const newest = [...matching].sort((a, b) => b.seq - a.seq)
  const pages = Math.max(1, Math.ceil(newest.length / EVENTS_PAGE_SIZE))
  const page = Math.min(data.page, pages)
  const broken = check.firstBrokenIndex === null ? null : (all[check.firstBrokenIndex]?.seq ?? check.firstBrokenIndex + 1)

  return {
    chain: { ok: check.ok, events: all.length, firstBrokenSeq: broken, reason: check.reason, checkedAt: ctx.now.toISOString() },
    events: newest.slice((page - 1) * EVENTS_PAGE_SIZE, page * EVENTS_PAGE_SIZE).map((event) => ({
      seq: event.seq,
      at: event.at,
      actor: actorView(event.actor),
      kind: event.kind,
      subjectType: event.subjectType,
      subjectId: event.subjectId,
      summary: event.summary,
      officerOnly: event.officerOnly,
      hash: event.hash,
      prevHash: event.prevHash,
      payloadHash: event.payloadHash,
    })),
    matching: matching.length,
    page,
    pages,
    subjectTypes: [...counts.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => a.value.localeCompare(b.value)),
  }
}
