import { businessDaysBetween, type DealRow, type ReportRowType } from '@identlayer/core'
import { notPermitted, packFor, requireUser, seesOfficerOnly, storeCaller, today, type Ctx } from './_ctx'
import { identityFailed, matchesFor, proceedFacts } from './_facts'

/**
 * How soon an item must be dealt with, as the sector pack states it.
 *  - `due`: the pack gives a day count. `confirmed` is false when that count rests on an unconfirmed rule.
 *  - `without_delay`: the source says "without delay" and gives no number of days.
 *  - `not_confirmed`: a deadline is expected but no source read gives one. Shown as "Deadline not confirmed".
 *  - `none`: no deadline rule applies to this kind of item.
 */
export type QueueDeadline =
  | { kind: 'due'; dueOn: string; businessDaysRemaining: number; confirmed: boolean }
  | { kind: 'without_delay' }
  | { kind: 'not_confirmed'; openQuestion: number | null }
  | { kind: 'none' }

export type QueueItem = {
  id: string
  dealId: string | null
  partyId: string | null
  community: string | null
  unit: string | null
  partyName: string | null
  deadline: QueueDeadline
  /** When the thing that needs the officer came to exist. */
  since: string
} & (
  | { kind: 'match_review'; listEntryReference: string; listId: string | null; band: 'possible' | 'strong' }
  | { kind: 'report'; reportId: string; reportType: ReportRowType; reportStatus: 'draft' | 'ready'; gaps: number }
  | { kind: 'decision_needed'; rating: 'low' | 'medium' | 'high'; blockers: number }
  | { kind: 'identity_failed' }
)

const ORDER: Record<QueueDeadline['kind'], number> = { without_delay: 0, due: 1, not_confirmed: 2, none: 3 }

function compare(a: QueueItem, b: QueueItem): number {
  const byKind = ORDER[a.deadline.kind] - ORDER[b.deadline.kind]
  if (byKind !== 0) return byKind
  if (a.deadline.kind === 'due' && b.deadline.kind === 'due' && a.deadline.dueOn !== b.deadline.dueOn) {
    return a.deadline.dueOn < b.deadline.dueOn ? -1 : 1
  }
  if (a.since !== b.since) return a.since < b.since ? -1 : 1
  return a.id < b.id ? -1 : 1
}

/**
 * Everything waiting for the officer, most urgent first: reports to file
 * without delay, then items with a date, soonest first, then the rest, oldest
 * first. Business days remaining are counted with the engine's calendar.
 * Every deadline comes from the sector pack. Where the pack has none, the
 * item says so and no date is invented.
 */
export async function queueForOfficer(ctx: Ctx): Promise<QueueItem[]> {
  requireUser(ctx)
  if (!seesOfficerOnly(ctx)) throw notPermitted()
  const pack = await packFor(ctx)
  const asOf = today(ctx)
  const items: QueueItem[] = []

  const deals = await ctx.store.deals.list(ctx.orgId)
  const dealById = new Map<string, DealRow>(deals.map((deal) => [deal.id, deal]))
  const dealParties = await ctx.store.dealParties.list(ctx.orgId)
  const parties = await ctx.store.parties.list(ctx.orgId)
  const partyName = (id: string | null): string | null => parties.find((party) => party.id === id)?.displayName ?? null
  const partyLinks = await ctx.store.partyLinks.list(ctx.orgId)
  /** The customer a party sits under: itself, or the company it is an owner of. */
  const rootOf = (partyId: string): string => {
    let current = partyId
    const seen = new Set<string>()
    for (;;) {
      seen.add(current)
      const parent = partyLinks.find((link) => link.childPartyId === current && !seen.has(link.parentPartyId))
      if (!parent) return current
      current = parent.parentPartyId
    }
  }
  const dealOfParty = (partyId: string): DealRow | null => {
    const root = rootOf(partyId)
    const open = dealParties.filter((row) => row.partyId === root).map((row) => dealById.get(row.dealId))
    return open.find((deal) => deal?.status === 'open') ?? open[0] ?? null
  }

  /* Reports that are not filed yet. */
  for (const report of await ctx.store.reports.list(storeCaller(ctx), ctx.orgId)) {
    if (report.status === 'filed') continue
    const deal = report.dealId ? (dealById.get(report.dealId) ?? null) : report.partyId ? dealOfParty(report.partyId) : null
    const gaps = Array.isArray(report.payload['gaps']) ? report.payload['gaps'].length : 0
    let deadline: QueueDeadline
    if (report.payload['withoutDelay'] === true) deadline = { kind: 'without_delay' }
    else if (report.dueAt !== null) {
      const dueOn = report.dueAt.slice(0, 10)
      deadline = {
        kind: 'due',
        dueOn,
        businessDaysRemaining: dueOn < asOf ? -businessDaysBetween(dueOn, asOf) : businessDaysBetween(asOf, dueOn),
        confirmed: report.payload['deadlineConfirmed'] === true,
      }
    } else {
      /* The gap about the deadline itself comes first; a gap about the report type in general is the fallback. */
      const forRule = pack.gaps.filter((item) => item.affects.includes(report.triggerRuleId ?? ''))
      const gap = forRule.find((item) => /deadline/i.test(item.text)) ?? forRule[0] ?? pack.gaps.find((item) => item.affects.includes(report.type))
      deadline = { kind: 'not_confirmed', openQuestion: gap?.openQuestion ?? null }
    }
    items.push({
      id: `report:${report.id}`,
      kind: 'report',
      reportId: report.id,
      reportType: report.type,
      reportStatus: report.status,
      gaps,
      dealId: deal?.id ?? null,
      partyId: report.partyId,
      community: deal?.community ?? null,
      unit: deal?.unit ?? null,
      partyName: partyName(report.partyId),
      deadline,
      since: report.createdAt,
    })
  }

  /* Possible matches no officer has ruled on. The procedure and its timing sit in guidance not yet read (open question 5). */
  for (const open of await matchesFor(ctx, parties.map((party) => party.id))) {
    if (open.decision !== null) continue
    const deal = dealOfParty(open.partyId)
    const screening = await ctx.store.screenings.get(ctx.orgId, open.screeningId)
    items.push({
      id: `match:${open.partyId}:${open.match.listEntryRef}`,
      kind: 'match_review',
      listEntryReference: open.match.listEntryRef,
      listId: open.match.listId,
      band: open.match.band,
      dealId: deal?.id ?? null,
      partyId: open.partyId,
      community: deal?.community ?? null,
      unit: deal?.unit ?? null,
      partyName: partyName(rootOf(open.partyId)),
      deadline: { kind: 'not_confirmed', openQuestion: 5 },
      since: screening?.createdAt ?? ctx.now.toISOString(),
    })
  }

  for (const deal of deals) {
    if (deal.status !== 'open') continue
    const roots = dealParties.filter((row) => row.dealId === deal.id).map((row) => row.partyId)
    const rootRows = parties.filter((party) => roots.includes(party.id))

    /* An identity check that did not pass needs someone to look at it. */
    for (const party of rootRows) {
      const verifications = await ctx.store.verifications.list(ctx.orgId, { partyId: party.id })
      if (!identityFailed(verifications)) continue
      items.push({
        id: `identity:${party.id}`,
        kind: 'identity_failed',
        dealId: deal.id,
        partyId: party.id,
        community: deal.community,
        unit: deal.unit,
        partyName: party.displayName,
        deadline: { kind: 'none' },
        since: verifications.map((row) => row.createdAt).sort()[0] ?? deal.createdAt,
      })
    }

    /* Every party has submitted and no decision is recorded: the deal waits for the officer. */
    if (rootRows.length > 0 && rootRows.every((party) => party.status === 'submitted')) {
      const facts = await proceedFacts(ctx, { subjectType: 'deal', deal }, pack)
      const buyer = dealParties.find((row) => row.dealId === deal.id && row.side === 'buyer')
      items.push({
        id: `decision:${deal.id}`,
        kind: 'decision_needed',
        rating: facts.rating,
        blockers: facts.options.blockers.length,
        dealId: deal.id,
        partyId: buyer?.partyId ?? null,
        community: deal.community,
        unit: deal.unit,
        partyName: partyName(buyer?.partyId ?? null),
        deadline: { kind: 'none' },
        since: deal.createdAt,
      })
    }
  }

  return items.sort(compare)
}
