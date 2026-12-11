import { matchCallStanding, type MatchCallStanding, type MatchReasonCode, type SanctionsRule } from '@identlayer/core'
import { z } from 'zod'
import { notFound, packFor, parse, type Ctx } from './_ctx'
import { MATCH_CALL_QUESTION, actorView, dealRef, listLabel, mayDecide, partyPlaces, requireOfficerView, sourceView, type ActorView, type DeadlineView, type DealRef, type ListLabel, type SourceView } from './_console'
import { matchesFor, type OpenMatch } from './_facts'

export type MatchCall = 'false_positive' | 'partial' | 'confirmed'

export interface MatchSummary {
  /** The party that was screened: the customer, or an owner beneath it. */
  partyId: string
  partyName: string
  /** The customer the party sits under, when it is not the customer itself. */
  customer: { partyId: string; name: string } | null
  listEntryReference: string
  entryName: string
  list: ListLabel
  band: 'possible' | 'strong'
  /** Between 0 and 1. */
  score: number
  deal: DealRef | null
  screenedAt: string
  /** The latest call, or null while no call was made. It stays on record when the entry changes; `standing` says whether it still stands. */
  decision: { decision: MatchCall; decidedAt: string; decidedBy: ActorView } | null
  /**
   * Whether the latest call still stands (desk pass, core matchCallStanding):
   * `needs_new_call` when the list entry changed since it, so the match waits
   * again; `earlierListVersion` when it was made on a screening of an earlier
   * list version, named by `callListVersionHash`. Officers only, like every
   * field here.
   */
  standing: MatchCallStanding
  /** For a waiting match, or one that needs a new call. No source read gives a period for the call itself (open question 64). */
  deadline: DeadlineView
}

/** The list version a screening was run on, by id; null when the call names no screening or the row is gone. */
async function listVersionOf(ctx: Ctx, screeningId: string | null): Promise<string | null> {
  if (screeningId === null) return null
  return (await ctx.store.screenings.get(ctx.orgId, screeningId))?.listVersionHash ?? null
}

/** Whether a match's latest call still stands, read from the hashes kept with the call and with its screening (core matchCallStanding). */
export async function standingOf(ctx: Ctx, open: OpenMatch, currentListVersionHash: string | null): Promise<MatchCallStanding> {
  const call = open.decision === null ? null : { listEntryHash: open.decision.listEntryHash, listVersionHash: await listVersionOf(ctx, open.decision.screeningId) }
  return matchCallStanding(call, { listEntryHash: open.match.listEntryHash, listVersionHash: currentListVersionHash })
}

async function summarise(ctx: Ctx, found: readonly OpenMatch[]): Promise<MatchSummary[]> {
  const pack = await packFor(ctx)
  const places = await partyPlaces(ctx)
  const parties = await ctx.store.parties.list(ctx.orgId)
  const nameOf = (id: string): string => parties.find((party) => party.id === id)?.displayName ?? ''
  const summaries: MatchSummary[] = []
  for (const open of found) {
    const root = places.rootOf(open.partyId)
    const deal = places.dealOf(open.partyId)
    const screening = await ctx.store.screenings.get(ctx.orgId, open.screeningId)
    const standing = await standingOf(ctx, open, screening?.listVersionHash ?? open.match.listVersionHash)
    summaries.push({
      partyId: open.partyId,
      partyName: nameOf(open.partyId),
      customer: root === open.partyId ? null : { partyId: root, name: nameOf(root) },
      listEntryReference: open.match.listEntryRef,
      entryName: open.match.matchedEntryName,
      list: listLabel(pack, open.match.listId),
      band: open.match.band,
      score: open.match.score,
      deal: deal ? dealRef(deal) : null,
      screenedAt: screening?.createdAt ?? ctx.now.toISOString(),
      decision: open.decision ? { decision: open.decision.decision, decidedAt: open.decision.decidedAt, decidedBy: actorView(open.decision.decidedBy) } : null,
      standing,
      deadline: standing.state === 'in_force' ? { kind: 'none' } : { kind: 'not_confirmed', openQuestion: MATCH_CALL_QUESTION },
    })
  }
  return summaries
}

/**
 * Every possible match on record: the ones waiting for a call first, oldest
 * first, then the ones already called, newest call first. For officers only.
 */
export async function matchesForOfficer(ctx: Ctx): Promise<{ waiting: MatchSummary[]; decided: MatchSummary[] }> {
  await requireOfficerView(ctx)
  const parties = await ctx.store.parties.list(ctx.orgId)
  const all = await summarise(ctx, await matchesFor(ctx, parties.map((party) => party.id)))
  return {
    /* A match whose entry changed since its call waits again (desk pass); the earlier call stays on record and on the review. */
    waiting: all.filter((item) => item.standing.state !== 'in_force').sort((a, b) => (a.screenedAt < b.screenedAt ? -1 : 1)),
    decided: all.filter((item) => item.standing.state === 'in_force').sort((a, b) => ((a.decision?.decidedAt ?? '') < (b.decision?.decidedAt ?? '') ? 1 : -1)),
  }
}

/** The matches on one party and everyone given, for the party page. */
export async function matchSummariesFor(ctx: Ctx, partyIds: readonly string[]): Promise<MatchSummary[]> {
  await requireOfficerView(ctx)
  return summarise(ctx, await matchesFor(ctx, partyIds))
}

export const matchForReviewInput = z.object({ partyId: z.string().min(1), listEntryReference: z.string().min(1) })
export type MatchForReviewInput = z.input<typeof matchForReviewInput>

export type ComparedField = 'name' | 'date_of_birth' | 'nationality'
export type ComparedOutcome = 'match' | 'close' | 'mismatch' | 'not_compared'

export interface MatchComparison {
  field: ComparedField
  /** What the record holds for the party. Null when the record has nothing. */
  party: string | null
  /** What the list entry holds. Empty when the entry has nothing, or the list gives no detail. */
  entry: string[]
  outcome: ComparedOutcome
  /** The screening's own words for why. */
  details: string[]
}

export interface MatchReview extends MatchSummary {
  partyKind: 'individual' | 'company' | 'legal_arrangement'
  nameScore: number
  listVersionHash: string | null
  listEntryHash: string
  comparisons: MatchComparison[]
  /** Every call ever made on this party and list entry, newest first. Calls are never edited: a changed call is a new one. */
  history: { decision: MatchCall; reason: string; decidedAt: string; decidedBy: ActorView; listVersionHash: string | null; earlierListVersion: boolean; entryChanged: boolean }[]
  /** What the sector pack says must follow a partial or a confirmed call, each step with its source. */
  consequences: { onDecision: 'partial' | 'confirmed'; action: SanctionsRule['action']; text: string; source: SourceView }[]
  canDecide: boolean
}

const FIELD_OF: Record<MatchReasonCode, [ComparedField, ComparedOutcome]> = {
  name_exact: ['name', 'match'],
  name_close: ['name', 'close'],
  matched_on_alias: ['name', 'close'],
  dob_match: ['date_of_birth', 'match'],
  dob_year_match: ['date_of_birth', 'close'],
  dob_mismatch: ['date_of_birth', 'mismatch'],
  dob_not_compared: ['date_of_birth', 'not_compared'],
  nationality_match: ['nationality', 'match'],
  nationality_mismatch: ['nationality', 'mismatch'],
  nationality_not_compared: ['nationality', 'not_compared'],
}

/**
 * One possible match with both records side by side: what the party's record
 * holds, what the list entry holds, and which fields matched. The software
 * shows the comparison. The officer makes the call (recordMatchDecision).
 */
export async function matchForReview(ctx: Ctx, input: MatchForReviewInput): Promise<MatchReview> {
  await requireOfficerView(ctx)
  const data = parse(matchForReviewInput, input)
  const party = await ctx.store.parties.get(ctx.orgId, data.partyId)
  if (party === null) throw notFound()
  const open = (await matchesFor(ctx, [party.id])).find((item) => item.match.listEntryRef === data.listEntryReference)
  if (open === undefined) throw notFound()
  const [summary] = await summarise(ctx, [open])
  if (summary === undefined) throw notFound()
  const currentVersion = (await ctx.store.screenings.get(ctx.orgId, open.screeningId))?.listVersionHash ?? open.match.listVersionHash
  const pack = await packFor(ctx)

  /* The list entry itself, when the list in use still holds it. A provider's entry comes with a name only. */
  let entry: { names: string[]; aliases: string[]; datesOfBirth: string[]; nationalities: string[] } | null = null
  for (const snapshot of await ctx.gateways.lists.snapshots()) {
    if (snapshot.listId !== open.match.listId) continue
    const found = snapshot.entries.find((item) => item.ref === open.match.listEntryRef)
    if (found) entry = { names: found.names, aliases: found.aliases ?? [], datesOfBirth: found.datesOfBirth ?? [], nationalities: found.nationalities ?? [] }
  }

  const comparisons: MatchComparison[] = [
    { field: 'name', party: open.match.matchedPartyName, entry: entry ? [...entry.names, ...entry.aliases] : [open.match.matchedEntryName], outcome: 'not_compared', details: [] },
    /* The party record holds no date of birth of its own: the provider keeps the document data. */
    { field: 'date_of_birth', party: null, entry: entry?.datesOfBirth ?? [], outcome: 'not_compared', details: [] },
    { field: 'nationality', party: party.nationalityCountry, entry: entry?.nationalities ?? [], outcome: 'not_compared', details: [] },
  ]
  for (const reason of open.match.reasons) {
    const [field, outcome] = FIELD_OF[reason.code] ?? ['name', 'not_compared']
    const row = comparisons.find((item) => item.field === field)
    if (!row) continue
    row.outcome = outcome
    row.details.push(reason.detail)
  }

  const decisions = (await ctx.store.matchDecisions.list(ctx.orgId, { partyId: party.id }))
    .filter((row) => row.listEntryReference === data.listEntryReference)
    .sort((a, b) => (a.decidedAt < b.decidedAt ? 1 : -1))

  return {
    ...summary,
    partyKind: party.kind,
    nameScore: open.match.nameScore,
    listVersionHash: open.match.listVersionHash,
    listEntryHash: open.match.listEntryHash,
    comparisons,
    /* Each call with the list version it was made against and whether the entry changed since (desk pass). Nothing here changes a call. */
    history: await Promise.all(
      decisions.map(async (row) => {
        const standing = matchCallStanding({ listEntryHash: row.listEntryHash, listVersionHash: await listVersionOf(ctx, row.screeningId) }, { listEntryHash: open.match.listEntryHash, listVersionHash: currentVersion })
        return { decision: row.decision, reason: row.reason, decidedAt: row.decidedAt, decidedBy: actorView(row.decidedBy), listVersionHash: standing.callListVersionHash, earlierListVersion: standing.earlierListVersion, entryChanged: standing.state === 'needs_new_call' }
      }),
    ),
    consequences: pack.sanctionsRules.map((rule) => ({ onDecision: rule.onDecision, action: rule.action, text: rule.text, source: sourceView(rule.source) })),
    canDecide: await mayDecide(ctx),
  }
}
