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

/** A decision's outcome from its stored summary ("Decision recorded: declined"), as the agent's timeline reads it. */
function decisionOutcome(summary: string): 'cleared' | 'declined' {
  return /declined/i.test(summary) ? 'declined' : 'cleared'
}

/**
 * The staff spine of one engagement, newest first. `engagementId` is the
 * engagement's own record (decisions and "opened" are about it); `partyIds`
 * are the client and the owners recorded beneath it. `outcome` is the
 * outcome staff see now (engagementOutcomeForStaff).
 */
export function engagementStaffSpine(
  events: readonly EngagementSpineEvent[],
  subjects: { engagementId: string; partyIds: readonly string[]; outcome: 'with_compliance' | 'cleared' | 'declined' },
): EngagementStaffSpineEntry[] {
  const parties = new Set(subjects.partyIds)
  const entries: EngagementStaffSpineEntry[] = []
  let decision: EngagementStaffSpineEntry | null = null
  const screened = new Map<string, EngagementStaffSpineEntry>()
  for (const event of events) {
    if (event.officerOnly || !STAFF_KINDS.has(event.kind)) continue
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
      actor: event.actor,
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
