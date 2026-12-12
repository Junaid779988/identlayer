import { latestOf, type RatingReassessment, type DealRow, type ReportRowType, type RiskAssessmentRow } from '@identlayer/core'
import { countryChangesOnRecord, ratingReassessment } from './_countries'
import { MATCH_CALL_QUESTION, listLabel, reportDeadline, requireOfficerView, type DeadlineView, type ListLabel } from './_console'
import { packFor, storeCaller, today, type Ctx } from './_ctx'
import { identityFailed, matchesFor, needsCall, proceedFacts } from './_facts'

/** How soon an item must be dealt with, as the sector pack states it. See DeadlineView. */
export type QueueDeadline = DeadlineView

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
  | { kind: 'match_review'; listEntryReference: string; listId: string | null; list: ListLabel; band: 'possible' | 'strong' }
  | { kind: 'report'; reportId: string; reportType: ReportRowType; reportStatus: 'draft' | 'ready'; gaps: number }
  | { kind: 'decision_needed'; rating: 'low' | 'medium' | 'high'; blockers: number; onHold: boolean }
  | { kind: 'identity_failed' }
  /** A stored rating assessed against another high-risk country list, or none: the officer assesses again (country limits pass). Nothing is re-rated meanwhile. */
  | { kind: 'reassessment_needed'; rating: 'low' | 'medium' | 'high'; reason: RatingReassessment; riskAssessmentId: string }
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
  await requireOfficerView(ctx)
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
    return open.find((deal) => deal?.status === 'open' || deal?.status === 'on_hold') ?? open[0] ?? null
  }

  /* Reports that are not filed yet. */
  for (const report of await ctx.store.reports.list(storeCaller(ctx), ctx.orgId)) {
    if (report.status === 'filed') continue
    const deal = report.dealId ? (dealById.get(report.dealId) ?? null) : report.partyId ? dealOfParty(report.partyId) : null
    const gaps = Array.isArray(report.payload['gaps']) ? report.payload['gaps'].length : 0
    const deadline = reportDeadline(report, pack, asOf)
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
    /* Desk pass: a match whose entry changed since its call is back in the queue (needsCall); the earlier call stays on record. */
    if (!(await needsCall(ctx, open))) continue
    const deal = dealOfParty(open.partyId)
    const screening = await ctx.store.screenings.get(ctx.orgId, open.screeningId)
    items.push({
      id: `match:${open.partyId}:${open.match.listEntryRef}`,
      kind: 'match_review',
      listEntryReference: open.match.listEntryRef,
      listId: open.match.listId,
      list: listLabel(pack, open.match.listId),
      band: open.match.band,
      dealId: deal?.id ?? null,
      partyId: open.partyId,
      community: deal?.community ?? null,
      unit: deal?.unit ?? null,
      partyName: partyName(rootOf(open.partyId)),
      deadline: { kind: 'not_confirmed', openQuestion: MATCH_CALL_QUESTION },
      since: screening?.createdAt ?? ctx.now.toISOString(),
    })
  }

  for (const deal of deals) {
    /* A deal the officer put on hold still waits for them. */
    if (deal.status !== 'open' && deal.status !== 'on_hold') continue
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
        onHold: deal.status === 'on_hold',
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

  /*
   * Ratings that need a new assessment because of the high-risk country list
   * (country limits pass). Checked on read against the newest rating of each
   * party: the rating row records the list it read (risk_assessments.country_list),
   * and a row with none, or with another version, is listed here. The stored
   * rating is never changed and nothing is re-rated: the officer assesses
   * again (ground rule 1), and the new row clears the item.
   */
  /* The newest rating per party by core latestOf, the one rule every reader of the latest rating uses (ratings pass). */
  const byParty = new Map<string, RiskAssessmentRow[]>()
  const countriesAt = await countryChangesOnRecord(ctx)
  for (const row of await ctx.store.riskAssessments.list(ctx.orgId, { subjectType: 'party' })) byParty.set(row.subjectId, [...(byParty.get(row.subjectId) ?? []), row])
  for (const [partyId, rows] of byParty) {
    const row = latestOf(rows)
    if (row === undefined) continue
    if (!parties.some((party) => party.id === partyId)) continue
    const reason = ratingReassessment(pack, row, countriesAt)
    const rating = row.rating
    if (reason === null || (rating !== 'low' && rating !== 'medium' && rating !== 'high')) continue
    const deal = dealOfParty(partyId)
    items.push({
      id: `reassess:${partyId}`,
      kind: 'reassessment_needed',
      rating,
      reason,
      riskAssessmentId: row.id,
      dealId: deal?.id ?? null,
      partyId,
      community: deal?.community ?? null,
      unit: deal?.unit ?? null,
      partyName: partyName(partyId),
      deadline: { kind: 'none' },
      since: row.createdAt,
    })
  }

  /*
   * Stale pass: reading writes nothing, whoever reads (an owner may read this
   * queue and decides nothing). The officer-only event that the rating went
   * stale is written by the daily ratings job and by the officer's new
   * assessment (recordStaleRatings in _countries.ts).
   */
  return items.sort(compare)
}
