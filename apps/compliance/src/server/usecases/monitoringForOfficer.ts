import { compareRescreen, screenParty, type MatchDecisionRow, type PriorMatchDecision, type ScreeningRow } from '@identlayer/core'
import { emit, packFor, type Ctx } from './_ctx'
import { dealRef, listLabel, mayPrepare, partyPlaces, requireOfficerHere, requireOfficerView, sourceView, type DealRef, type ListLabel, type SourceView } from './_console'
import { reconcileOwnerLinks } from './_providerOwners'

function prior(rows: readonly MatchDecisionRow[]): PriorMatchDecision[] {
  return rows.map((row) => ({ partyId: row.partyId, listEntryRef: row.listEntryReference, decision: row.decision, reason: row.reason, decidedBy: row.decidedBy, decidedAt: row.decidedAt, listEntryHash: row.listEntryHash }))
}

/** The open question about each list's official source (docs/OPEN_QUESTIONS.md, questions 7 and 63). */
const LIST_SOURCE_QUESTION: Record<string, number> = { ae_terrorist_lists: 7, unsc_consolidated: 63 }

const oldestFirst = (rows: readonly ScreeningRow[]): ScreeningRow[] => [...rows].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))

export interface MonitoredList {
  listId: string
  list: ListLabel
  /** The version in use now. Every screening stores the version it ran against. */
  versionHash: string
  fetchedAt: string
  entries: number
  /** Parties whose latest screening on this list ran against the version in use. */
  upToDate: number
  /** Parties whose latest screening on this list ran against an earlier version. */
  behind: number
}

export interface RescreenRow {
  partyId: string
  partyName: string
  customer: { partyId: string; name: string } | null
  deal: DealRef | null
  listId: string
  list: ListLabel
  screenedAt: string
  /** True when the latest screening ran against an earlier version of the list than the one in use. */
  behind: boolean
  /** What the latest screening found, set against the one before it and the calls on record. */
  newMatches: { listEntryReference: string; entryName: string }[]
  changedMatches: { listEntryReference: string; entryName: string }[]
  stillWaiting: number
  alreadyDecided: number
  noLongerMatching: number
}

export interface MonitoringView {
  /** False when no list is in use for our own screening, so nothing can be screened again from here. */
  ownScreening: boolean
  lists: MonitoredList[]
  /**
   * Lists the sector pack requires that no version is held for here, so a
   * change to them cannot be seen from the console. Each names the open
   * question about its official source, where one is logged.
   */
  notWatched: { listId: string; name: string; openQuestion: number | null }[]
  /** Parties screened again after a list changed, newest first, and parties still behind. */
  rows: RescreenRow[]
  /** The pack's rule that asks for screening again when a list changes, with its source. */
  rule: { text: string; source: SourceView } | null
  canPrepare: boolean
}

/**
 * Ongoing screening: which list versions are in use, who has been screened
 * against them, and what a screening after a list change brought up. A new
 * or changed match is shown here and in the queue. An officer decides it.
 */
export async function monitoringForOfficer(ctx: Ctx): Promise<MonitoringView> {
  await requireOfficerView(ctx)
  const pack = await packFor(ctx)
  const snapshots = await ctx.gateways.lists.snapshots()
  const places = await partyPlaces(ctx)
  const parties = await ctx.store.parties.list(ctx.orgId)
  const nameOf = (id: string): string => parties.find((party) => party.id === id)?.displayName ?? ''

  const lists: MonitoredList[] = snapshots.map((snapshot) => ({
    listId: snapshot.listId,
    list: listLabel(pack, snapshot.listId),
    versionHash: snapshot.versionHash,
    fetchedAt: snapshot.fetchedAt,
    entries: snapshot.entries.length,
    upToDate: 0,
    behind: 0,
  }))
  const rows: RescreenRow[] = []
  for (const party of parties) {
    const screenings = await ctx.store.screenings.list(ctx.orgId, { partyId: party.id })
    if (screenings.length === 0) continue
    const decisions = prior(await ctx.store.matchDecisions.list(ctx.orgId, { partyId: party.id }))
    for (const list of lists) {
      const runs = oldestFirst(screenings.filter((row) => row.listId === list.listId))
      const latest = runs[runs.length - 1]
      if (!latest) continue
      const behind = latest.listVersionHash !== list.versionHash
      if (behind) list.behind += 1
      else list.upToDate += 1
      const previous = runs[runs.length - 2]
      /* A row is worth showing when the party is behind, or when its latest screening followed an earlier one. */
      if (!behind && previous === undefined) continue
      const compared = compareRescreen(previous?.matches ?? [], latest.matches, decisions)
      const root = places.rootOf(party.id)
      const deal = places.dealOf(party.id)
      const brief = (match: { listEntryRef: string; matchedEntryName: string }) => ({ listEntryReference: match.listEntryRef, entryName: match.matchedEntryName })
      rows.push({
        partyId: party.id,
        partyName: party.displayName,
        customer: root === party.id ? null : { partyId: root, name: nameOf(root) },
        deal: deal ? dealRef(deal) : null,
        listId: list.listId,
        list: list.list,
        screenedAt: latest.createdAt,
        behind,
        newMatches: previous === undefined ? [] : compared.newMatches.map(brief),
        changedMatches: compared.changedMatches.map(brief),
        stillWaiting: compared.stillPending.length + (previous === undefined ? compared.newMatches.length : 0),
        alreadyDecided: compared.alreadyDecided.length,
        noLongerMatching: compared.noLongerMatching.length,
      })
    }
  }
  rows.sort((a, b) => Number(b.behind) - Number(a.behind) || (a.screenedAt < b.screenedAt ? 1 : -1))

  let rule: MonitoringView['rule'] = null
  for (const checks of Object.values(pack.requiredChecks)) {
    const check = checks.find((item) => item.spec.kind === 'sanctions_screening')
    if (check && rule === null) rule = { text: check.text, source: sourceView(check.source) }
  }
  const held = new Set(snapshots.map((snapshot) => snapshot.listId))
  const required = new Map<string, string>()
  for (const checks of Object.values(pack.requiredChecks)) {
    for (const check of checks) if (check.spec.kind === 'sanctions_screening') for (const list of check.spec.requiredLists) required.set(list.id, list.name)
  }
  const notWatched = [...required].filter(([id]) => !held.has(id)).map(([listId, name]) => ({ listId, name, openQuestion: LIST_SOURCE_QUESTION[listId] ?? null }))
  return { ownScreening: snapshots.length > 0, lists, notWatched, rows, rule, canPrepare: mayPrepare(ctx) }
}

/**
 * Screen again every party whose latest screening on a list ran against an
 * earlier version of it. One new screening row is written per party and list,
 * with the version it ran against, so the record shows both runs. Calls
 * already made carry over: they are keyed by party and list entry.
 *
 * It decides nothing. A new match, or one whose list entry changed since the
 * call, goes to the officer. An officer or deputy runs it. A managed officer
 * who is only assigned may run it too, because it prepares and does not decide.
 */
export async function rescreenParties(ctx: Ctx): Promise<{ lists: number; screened: number; newMatches: number; changedMatches: number }> {
  await requireOfficerHere(ctx)
  const snapshots = await ctx.gateways.lists.snapshots()
  let screened = 0
  let newMatches = 0
  let changedMatches = 0
  for (const party of await ctx.store.parties.list(ctx.orgId)) {
    const screenings = await ctx.store.screenings.list(ctx.orgId, { partyId: party.id })
    for (const snapshot of snapshots) {
      const runs = oldestFirst(screenings.filter((row) => row.listId === snapshot.listId))
      const latest = runs[runs.length - 1]
      /* A party never screened on this list gets its first screening the usual way (runScreening), not here. */
      if (!latest || latest.listVersionHash === snapshot.versionHash) continue
      const matches = screenParty({ partyId: party.id, names: [party.displayName], nationality: party.nationalityCountry }, snapshot)
      /* Each screening and its events are one write. */
      await ctx.system.atomically(async () => {
        await ctx.system.recordScreening(ctx.orgId, {
          partyId: party.id,
          listId: snapshot.listId,
          listVersionHash: snapshot.versionHash,
          result: matches.length > 0 ? 'possible_match' : 'clear',
          matches,
        })
        screened += 1
        const compared = compareRescreen(latest.matches, matches, prior(await ctx.store.matchDecisions.list(ctx.orgId, { partyId: party.id })))
        newMatches += compared.newMatches.length
        changedMatches += compared.changedMatches.length
        await emit(ctx, {
          subjectType: 'party',
          subjectId: party.id,
          kind: 'screening.rerun',
          summary: 'Screening run again after a list changed',
          payload: { partyId: party.id, listId: snapshot.listId, listVersionHash: snapshot.versionHash, previousVersionHash: latest.listVersionHash },
        })
        if (compared.anythingNew) {
          const found = compared.newMatches.length + compared.changedMatches.length
          await emit(ctx, {
            subjectType: 'party',
            subjectId: party.id,
            kind: 'screening.possible_match',
            summary: found === 1 ? 'One possible match needs a decision' : `${found} possible matches need a decision`,
            payload: { partyId: party.id, found },
            officerOnly: true,
          })
        }
      })
    }
  }
  return { lists: snapshots.length, screened, newMatches, changedMatches }
}

/**
 * "Screen again" on the monitoring screen: rescreenParties, then, with no
 * transaction open, any owner link the identity provider holds that the
 * record does not (reconcileOwnerLinks; robustness pass, 10 December 2026).
 * The second part only records what the provider already has. If it fails,
 * the screening already written stands and the next run tries again.
 */
export async function screenAgainFromMonitoring(ctx: Ctx): Promise<{ lists: number; screened: number; newMatches: number; changedMatches: number }> {
  const result = await rescreenParties(ctx)
  await reconcileOwnerLinksQuietly(ctx)
  return result
}

/** reconcileOwnerLinks, with a failure logged by name only and left for the next run. */
export async function reconcileOwnerLinksQuietly(ctx: Ctx): Promise<void> {
  try {
    await reconcileOwnerLinks(ctx)
  } catch (error) {
    console.warn('[owner-links] the record could not be brought into line this time:', error instanceof Error ? error.name : 'unknown')
  }
}
