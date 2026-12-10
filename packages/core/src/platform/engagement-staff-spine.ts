/**
 * The file spine on an engagement as its staff see it (brief 6.7: "a vertical
 * line ... with an evidence card for every event"; M13, the corporate service
 * provider and auditor workspaces). Pure: the app reads the events as the
 * person (officer-only events are refused by the store for staff) and hands
 * them here.
 *
 * Staff-safe entries only (brief, section 2 rule 3, no tipping off). An entry
 * shows only what staff already know from the engagement page: that the
 * engagement was opened, who was recorded on it, that an identity check
 * started and how it ended (the page shows passed or failed), that screening
 * ran (the page shows "Screened"), and the outcome they already see. The
 * spine never shows a screening result, a match, a rating, a red flag, a
 * control, a hold, a report, or any event marked officer-only, and it never
 * shows the stored summary of an event: the app writes its own words per kind.
 *
 * Screening shows once per person, its first run: later runs (the daily job,
 * an officer's) never add an entry.
 *
 * Compliance is never shown starting a check (surfaces pass, 10 December
 * 2026, question 199). An identity check or a screening run that an officer
 * or deputy started (in the org, or a managed officer from a desk) is left
 * off: "Identity check started" by "Compliance" would tell staff that
 * compliance is looking into the person, which rule 3 keeps from them. The
 * page's own status (in progress, passed, did not pass, screened) still
 * reads the same, so the spine stays in step with what staff already see,
 * and the outcome of such a check still shows. An outcome is the identity
 * provider's answer: when compliance fetched it, the entry names the
 * platform (`PROVIDER_ANSWER_ACTOR`), never compliance, as it does when the
 * provider's webhook brings it.
 * Who counts as compliance is the app's to say (`byCompliance`), from the
 * same rule that names an officer as compliance.
 * The outcome of a check compliance started (its latest start on that person
 * was compliance's, or compliance fetched the answer) shows only when it
 * changes the answer the spine last showed for that person. A re-check that
 * passes again would otherwise add a second "passed" that staff never asked
 * for, while the page still reads "passed": that alone tells staff someone
 * re-checked the person (review of the surfaces pass, 10 December 2026). The
 * webhook brings such an answer as a system actor, so the start decides, not
 * the outcome's actor.
 *
 * A decision is shown only while staff see a finished outcome (cleared or
 * declined), only the latest one, and only when it agrees with that outcome.
 * So when an officer reopens a file (a hold after a decision, which staff
 * read as "With compliance"), the spine does not keep an outcome the page no
 * longer shows, and nothing on it moves when compliance acts out of sight.
 */

export const ENGAGEMENT_STAFF_SPINE_KINDS = [
  'engagement.opened',
  'party.added',
  'owner.added',
  'verification.started',
  'verification.passed',
  'verification.failed',
  'screening.run',
  'decision.recorded',
] as const
export type EngagementStaffSpineKind = (typeof ENGAGEMENT_STAFF_SPINE_KINDS)[number]

/** The part of a stored event the spine reads. */
export interface EngagementSpineEvent {
  kind: string
  subjectType: string
  subjectId: string
  at: string
  actor: string
  payloadHash: string
  officerOnly: boolean
  /** Read for decisions only, to tell a decline from a clearance; never shown. */
  summary: string
}

export interface EngagementStaffSpineEntry {
  id: string
  kind: EngagementStaffSpineKind
  /** For a decision, the outcome staff already see on the engagement. Null otherwise. */
  outcome: 'cleared' | 'declined' | null
  at: string
  /** The stored actor id; the app names it (an officer is shown as compliance, never by name). */
  actor: string
  /** The hash of what was recorded, for the spine's 8-character hash. */
  hash: string
}

const STAFF_KINDS: ReadonlySet<string> = new Set(ENGAGEMENT_STAFF_SPINE_KINDS)

/**
 * The actor shown on an identity check's outcome that compliance fetched: the
 * provider's answer, brought in by the platform. A `system:` actor, which the
 * app names as identlayer. The stored event keeps its real actor and hash.
 */
export const PROVIDER_ANSWER_ACTOR = 'system:identity-provider'

const OUTCOME_KINDS: ReadonlySet<string> = new Set(['verification.passed', 'verification.failed'])

/** Kinds that record compliance starting a check, left off when compliance did it. */
const STARTED_BY: ReadonlySet<string> = new Set(['verification.started', 'screening.run'])

/**
 * Outcomes of checks compliance started that repeat the answer last shown for
 * that person. Read in time order (a start before an outcome at the same
 * instant), whatever order the store gave.
 */
function repeatedComplianceOutcomes(events: readonly EngagementSpineEvent[], parties: ReadonlySet<string>, byCompliance: (actor: string) => boolean): Set<EngagementSpineEvent> {
  const rank = (kind: string): number => (kind === 'verification.started' ? 0 : 1)
  const checks = events
    .filter((event) => !event.officerOnly && event.subjectType === 'party' && parties.has(event.subjectId) && (event.kind === 'verification.started' || OUTCOME_KINDS.has(event.kind)))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : rank(a.kind) - rank(b.kind)))
  const startedByCompliance = new Map<string, boolean>()
  const shown = new Map<string, string>()
  const hidden = new Set<EngagementSpineEvent>()
  for (const event of checks) {
    if (event.kind === 'verification.started') {
      startedByCompliance.set(event.subjectId, byCompliance(event.actor))
      continue
    }
    const compliancesCheck = startedByCompliance.get(event.subjectId) === true || byCompliance(event.actor)
    if (compliancesCheck && shown.get(event.subjectId) === event.kind) {
      hidden.add(event)
      continue
    }
    shown.set(event.subjectId, event.kind)
  }
  return hidden
}

/** A decision's outcome from its stored summary ("Decision recorded: declined"), as the agent's timeline reads it. */
function decisionOutcome(summary: string): 'cleared' | 'declined' {
  return /declined/i.test(summary) ? 'declined' : 'cleared'
}

/**
 * The staff spine of one engagement, newest first. `engagementId` is the
 * engagement's own record (decisions and "opened" are about it); `partyIds`
 * are the client and the owners recorded beneath it. `outcome` is the
 * outcome staff see now (engagementOutcomeForStaff). `byCompliance` says
 * whether a stored actor is compliance (an officer, a deputy, a managed
 * officer); it is required, so no caller forgets it.
 */
export function engagementStaffSpine(
  events: readonly EngagementSpineEvent[],
  subjects: { engagementId: string; partyIds: readonly string[]; outcome: 'with_compliance' | 'cleared' | 'declined'; byCompliance: (actor: string) => boolean },
): EngagementStaffSpineEntry[] {
  const parties = new Set(subjects.partyIds)
  const entries: EngagementStaffSpineEntry[] = []
  let decision: EngagementStaffSpineEntry | null = null
  const screened = new Map<string, EngagementStaffSpineEntry>()
  const hiddenOutcomes = repeatedComplianceOutcomes(events, parties, subjects.byCompliance)
  for (const event of events) {
    if (hiddenOutcomes.has(event)) continue
    if (event.officerOnly || !STAFF_KINDS.has(event.kind)) continue
    if (STARTED_BY.has(event.kind) && subjects.byCompliance(event.actor)) continue
    const onEngagement = event.subjectType === 'deal' && event.subjectId === subjects.engagementId
    const onParty = event.subjectType === 'party' && parties.has(event.subjectId)
    if (!onEngagement && !onParty) continue
    const kind = event.kind as EngagementStaffSpineKind
    /* "Opened" and the decision are about the engagement; everything else about a person or company on it. */
    if ((kind === 'engagement.opened' || kind === 'decision.recorded') !== onEngagement) continue
    const entry: EngagementStaffSpineEntry = {
      id: `${event.subjectId}:${event.at}:${kind}:${event.payloadHash.slice(0, 12)}`,
      kind,
      outcome: kind === 'decision.recorded' ? decisionOutcome(event.summary) : null,
      at: event.at,
      actor: OUTCOME_KINDS.has(kind) && subjects.byCompliance(event.actor) ? PROVIDER_ANSWER_ACTOR : event.actor,
      hash: event.payloadHash,
    }
    if (kind === 'decision.recorded') {
      if (decision === null || entry.at >= decision.at) decision = entry
      continue
    }
    /*
     * Screening: the first run of each person only, which is what the page's
     * "Screened" says. A later run is the daily job or an officer looking into
     * the file (console, desk); either would show compliance at work out of
     * sight of staff, so it is not shown (review, 10 December 2026).
     */
    if (kind === 'screening.run') {
      const first = screened.get(event.subjectId)
      if (first === undefined || entry.at < first.at) screened.set(event.subjectId, entry)
      continue
    }
    entries.push(entry)
  }
  entries.push(...screened.values())
  if (decision !== null && subjects.outcome !== 'with_compliance' && decision.outcome === subjects.outcome) entries.push(decision)
  return entries.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? 1 : -1))
}
