/** The staff spine on an engagement (brief 6.7, rule 3): staff-safe entries only. Parity pass, 10 December 2026. */
import { describe, expect, it } from 'vitest'
import { engagementStaffSpine, type EngagementSpineEvent } from './engagement-staff-spine'

const ENG = 'DEMO-ENG-1'
const CLIENT = 'DEMO-PARTY-CLIENT'
const OWNER = 'DEMO-PARTY-OWNER'

let n = 0
function event(kind: string, subjectType: string, subjectId: string, at: string, extra: Partial<EngagementSpineEvent> = {}): EngagementSpineEvent {
  n += 1
  return { kind, subjectType, subjectId, at, actor: 'user-staff', payloadHash: `${String(n).padStart(4, '0')}${'a'.repeat(60)}`, officerOnly: false, summary: kind, ...extra }
}

/* Thursday 10 December 2026, from 09:00 in Dubai. */
const at = (minute: number) => new Date(Date.UTC(2026, 11, 10, 5, minute)).toISOString()

function file(): EngagementSpineEvent[] {
  return [
    event('engagement.opened', 'deal', ENG, at(0)),
    event('party.added', 'party', CLIENT, at(0)),
    event('owner.added', 'party', CLIENT, at(1)),
    event('verification.started', 'party', CLIENT, at(2)),
    event('verification.passed', 'party', CLIENT, at(3)),
    event('screening.run', 'party', CLIENT, at(4), { summary: 'Screening run (Demo label)' }),
    event('screening.run', 'party', OWNER, at(5)),
    /* Officer-only, and kinds staff never see, even when not marked officer-only. */
    event('screening.possible_match', 'party', CLIENT, at(4), { officerOnly: true }),
    event('decision.hold_recorded', 'deal', ENG, at(6), { officerOnly: true }),
    event('engagement.red_flag_recorded', 'engagement', ENG, at(6)),
    event('engagement.control_confirmed', 'engagement', ENG, at(6)),
    event('risk.assessed', 'party', CLIENT, at(6)),
    event('report.drafted', 'report', 'DEMO-REPORT-1', at(6)),
    /* Another engagement's events. */
    event('engagement.opened', 'deal', 'DEMO-ENG-2', at(7)),
    event('party.added', 'party', 'DEMO-PARTY-ELSEWHERE', at(7)),
  ]
}

describe('engagement staff spine', () => {
  it('keeps the staff-safe kinds on this engagement, newest first', () => {
    const spine = engagementStaffSpine(file(), { engagementId: ENG, partyIds: [CLIENT, OWNER], outcome: 'with_compliance' })
    expect(spine.map((entry) => entry.kind)).toEqual(['screening.run', 'screening.run', 'verification.passed', 'verification.started', 'owner.added', 'party.added', 'engagement.opened'])
    expect(spine[0]).toMatchObject({ at: at(5), actor: 'user-staff', outcome: null })
    expect(spine.every((entry) => entry.hash.length === 64)).toBe(true)
  })

  it('reads the same with and without a red flag, a match, a hold or a report', () => {
    const all = file()
    const quiet = all.filter((row) => ['engagement.opened', 'party.added', 'owner.added', 'verification.started', 'verification.passed', 'screening.run'].includes(row.kind) && [ENG, CLIENT, OWNER].includes(row.subjectId))
    const subjects = { engagementId: ENG, partyIds: [CLIENT, OWNER], outcome: 'with_compliance' as const }
    expect(engagementStaffSpine(all, subjects)).toEqual(engagementStaffSpine(quiet, subjects))
  })

  it('drops an officer-only event of a staff kind, and an event on the wrong subject', () => {
    const rows = [
      event('verification.failed', 'party', CLIENT, at(1), { officerOnly: true }),
      event('engagement.opened', 'party', CLIENT, at(1)),
      event('screening.run', 'deal', ENG, at(1)),
    ]
    expect(engagementStaffSpine(rows, { engagementId: ENG, partyIds: [CLIENT], outcome: 'with_compliance' })).toEqual([])
  })

  it('shows the latest decision only while staff see that outcome', () => {
    const cleared = event('decision.recorded', 'deal', ENG, at(10), { summary: 'Decision recorded: proceed' })
    const declined = event('decision.recorded', 'deal', ENG, at(20), { summary: 'Decision recorded: declined' })
    const subjects = { engagementId: ENG, partyIds: [CLIENT, OWNER] }
    /* Declined last: one decision entry, the decline. */
    const finished = engagementStaffSpine([...file(), cleared, declined], { ...subjects, outcome: 'declined' })
    expect(finished.filter((entry) => entry.kind === 'decision.recorded')).toEqual([expect.objectContaining({ outcome: 'declined', at: at(20) })])
    expect(finished[0]?.kind).toBe('decision.recorded')
    /* Cleared, then reopened by a hold the staff never see: no decision entry while the page reads "With compliance". */
    expect(engagementStaffSpine([...file(), cleared], { ...subjects, outcome: 'with_compliance' }).some((entry) => entry.kind === 'decision.recorded')).toBe(false)
    /* A decision that disagrees with the outcome shown is left out. */
    expect(engagementStaffSpine([...file(), cleared], { ...subjects, outcome: 'declined' }).some((entry) => entry.kind === 'decision.recorded')).toBe(false)
    expect(engagementStaffSpine([...file(), cleared], { ...subjects, outcome: 'cleared' }).filter((entry) => entry.kind === 'decision.recorded')).toHaveLength(1)
  })

  it('shows the first screening of each person only, so a later run by compliance or the daily job leaves no trace (review, 10 December 2026)', () => {
    const subjects = { engagementId: ENG, partyIds: [CLIENT, OWNER], outcome: 'with_compliance' as const }
    const base = file()
    const quiet = engagementStaffSpine(base, subjects)
    const later = [
      event('screening.run', 'party', CLIENT, at(30), { actor: 'user-officer' }),
      event('screening.run', 'party', OWNER, at(31), { actor: 'system:rescreen' }),
    ]
    expect(engagementStaffSpine([...base, ...later], subjects)).toEqual(quiet)
    /* Out of order in the store, the earliest run is still the one kept. */
    expect(engagementStaffSpine([...later, ...base], subjects)).toEqual(quiet)
  })
})
