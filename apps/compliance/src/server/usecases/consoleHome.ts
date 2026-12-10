import { clearedThisWeek, dueThisWeek, dueToday, waitingOnClient } from '@identlayer/core'
import { requireOfficerView } from './_console'
import type { Ctx } from './_ctx'
import { queueForOfficer, type QueueItem } from './queueForOfficer'

/** A buyer or seller who has their link and has not sent their steps. Nothing here waits on the officer. */
export interface WaitingOnClientItem {
  id: string
  partyId: string
  partyName: string
  side: string
  dealId: string
  community: string | null
  unit: string | null
  /** When the latest link was sent. */
  linkSentAt: string | null
  /** When that link stops working. */
  linkExpiresAt: string | null
  /** True once they opened the link and started (status `in_progress`). */
  started: boolean
}

export interface ConsoleHomeView {
  queue: QueueItem[]
  /** Queue items in Today (core dueToday), in queue order. */
  today: QueueItem[]
  /** Queue items in This week (core dueThisWeek), in queue order. */
  thisWeek: QueueItem[]
  waitingOnClient: WaitingOnClientItem[]
  /** Deals cleared this week (core clearedThisWeek). */
  clearedThisWeek: number
}

/**
 * The console home (brief 7.1): the queue, its views Today, This week and
 * Waiting on client, and the deals cleared this week. The definitions are in
 * packages/core/src/platform/console-views.ts. Officers, deputies and the
 * owner read it, as they read the queue; anyone else is refused.
 */
export async function consoleHomeForOfficer(ctx: Ctx): Promise<ConsoleHomeView> {
  await requireOfficerView(ctx)
  const queue = await queueForOfficer(ctx)
  const deals = new Map((await ctx.store.deals.list(ctx.orgId)).map((deal) => [deal.id, deal]))
  const parties = await ctx.store.parties.list(ctx.orgId)
  const dealParties = await ctx.store.dealParties.list(ctx.orgId)
  const waiting: WaitingOnClientItem[] = []
  for (const row of dealParties) {
    const deal = deals.get(row.dealId)
    const party = parties.find((item) => item.id === row.partyId)
    if (deal === undefined || party === undefined || !waitingOnClient(party.status, deal.status)) continue
    const links = (await ctx.store.links.list(ctx.orgId, { partyId: party.id })).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    const latest = links[0]
    waiting.push({
      id: `waiting:${deal.id}:${party.id}`,
      partyId: party.id,
      partyName: party.displayName,
      side: row.side,
      dealId: deal.id,
      community: deal.community,
      unit: deal.unit,
      linkSentAt: latest?.createdAt ?? null,
      linkExpiresAt: latest?.expiresAt ?? null,
      started: party.status === 'in_progress',
    })
  }
  /* Longest waiting first. */
  waiting.sort((a, b) => ((a.linkSentAt ?? '') < (b.linkSentAt ?? '') ? -1 : (a.linkSentAt ?? '') > (b.linkSentAt ?? '') ? 1 : a.id < b.id ? -1 : 1))
  return {
    queue,
    today: queue.filter((item) => dueToday(item.deadline, ctx.now)),
    thisWeek: queue.filter((item) => dueThisWeek(item.deadline, ctx.now)),
    waitingOnClient: waiting,
    clearedThisWeek: clearedThisWeek(await ctx.store.decisions.list(ctx.orgId), ctx.now),
  }
}
