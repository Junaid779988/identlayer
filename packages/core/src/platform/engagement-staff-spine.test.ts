/** The staff spine on an engagement (brief 6.7, rule 3): staff-safe entries only. Parity pass, 10 December 2026. */
import { describe, expect, it } from 'vitest'
import { engagementStaffSpine, PROVIDER_ANSWER_ACTOR, type EngagementSpineEvent } from './engagement-staff-spine'

const ENG = 'DEMO-ENG-1'
const CLIENT = 'DEMO-PARTY-CLIENT'
const OWNER = 'DEMO-PARTY-OWNER'

let n = 0
function event(kind: string, subjectType: string, subjectId: string, at: string, extra: Partial<EngagementSpineEvent> = {}): EngagementSpineEvent {
  n += 1
  return { kind, subjectType, subjectId, at, actor: 'user-staff', payloadHash: `${String(n).padStart(4, '0')}${'a'.repeat(60)}`, officerOnly: false, summary: kind, ...extra }
}

/** The app's rule: an officer, a deputy or a managed officer is compliance. Here, any actor named user-officer. */
const byCompliance = (actor: string): boolean => actor.startsWith('user-officer')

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
    const spine = engagementStaffSpine(file(), { engagementId: ENG, partyIds: [CLIENT, OWNER], outcome: 'with_compliance', byCompliance })
    expect(spine.map((entry) => entry.kind)).toEqual(['screening.run', 'screening.run', 'verification.passed', 'verification.started', 'owner.added', 'party.added', 'engagement.opened'])
    expect(spine[0]).toMatchObject({ at: at(5), actor: 'user-staff', outcome: null })
    expect(spine.every((entry) => entry.hash.length === 64)).toBe(true)
  })

  it('reads the same with and without a red flag, a match, a hold or a report', () => {
    const all = file()
    const quiet = all.filter((row) => ['engagement.opened', 'party.added', 'owner.added', 'verification.started', 'verification.passed', 'screening.run'].includes(row.kind) && [ENG, CLIENT, OWNER].includes(row.subjectId))
    const subjects = { engagementId: ENG, partyIds: [CLIENT, OWNER], outcome: 'with_compliance' as const, byCompliance }
    expect(engagementStaffSpine(all, subjects)).toEqual(engagementStaffSpine(quiet, subjects))
  })

  it('drops an officer-only event of a staff kind, and an event on the wrong subject', () => {
    const rows = [
      event('verification.failed', 'party', CLIENT, at(1), { officerOnly: true }),
      event('engagement.opened', 'party', CLIENT, at(1)),
      event('screening.run', 'deal', ENG, at(1)),
    ]
    expect(engagementStaffSpine(rows, { engagementId: ENG, partyIds: [CLIENT], outcome: 'with_compliance', byCompliance })).toEqual([])
  })

  it('shows the latest decision only while staff see that outcome', () => {
    const cleared = event('decision.recorded', 'deal', ENG, at(10), { summary: 'Decision recorded: proceed' })
    const declined = event('decision.recorded', 'deal', ENG, at(20), { summary: 'Decision recorded: declined' })
    const subjects = { engagementId: ENG, partyIds: [CLIENT, OWNER], byCompliance }
    /* Declined last: one decision entry, the decline. */
    const finished = engagementStaffSpine([...file(), cleared, declined], { ...subjects, outcome: 'declined' })
    expect(finished.filter((entry) => entry.kind === 'decision.recorded')).toEqual([expect.objectContaining({ outcome: 'declined', at: at(20) })])
    expect(finished[0]?.kind).toBe('decision.recorded')
    /* Cleared, then reopened by a hold the staff never see: no decision entry while the page reads "With compliance". */
    expect(engagementStaffSpine([...file(), cleared], { ...subjects, outcome: 'with_compliance', byCompliance }).some((entry) => entry.kind === 'decision.recorded')).toBe(false)
    /* A decision that disagrees with the outcome shown is left out. */
    expect(engagementStaffSpine([...file(), cleared], { ...subjects, outcome: 'declined' }).some((entry) => entry.kind === 'decision.recorded')).toBe(false)
    expect(engagementStaffSpine([...file(), cleared], { ...subjects, outcome: 'cleared' }).filter((entry) => entry.kind === 'decision.recorded')).toHaveLength(1)
  })

  it('shows the first screening of each person only, so a later run by compliance or the daily job leaves no trace (review, 10 December 2026)', () => {
    const subjects = { engagementId: ENG, partyIds: [CLIENT, OWNER], outcome: 'with_compliance' as const, byCompliance }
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

  it('never shows compliance starting an identity check or a screening, so staff do not learn compliance is looking (rule 3, question 199)', () => {
    const subjects = { engagementId: ENG, partyIds: [CLIENT, OWNER], outcome: 'with_compliance' as const, byCompliance }
    const base = file()
    const quiet = engagementStaffSpine(base, subjects)
    /* A second check on the client, started by an officer after staff's check passed; its outcome comes from the provider. */
    const recheck = event('verification.started', 'party', CLIENT, at(40), { actor: 'user-officer-1' })
    const withRecheck = engagementStaffSpine([...base, recheck], subjects)
    expect(withRecheck).toEqual(quiet)
    expect(withRecheck.some((entry) => entry.actor.startsWith('user-officer'))).toBe(false)
    /* An owner whose only check and only screening were started by compliance: neither start shows, the provider's answer does. */
    const owner = [
      event('verification.started', 'party', OWNER, at(50), { actor: 'user-officer-2' }),
      event('verification.passed', 'party', OWNER, at(51), { actor: 'system:identity' }),
    ]
    const onlyOfficer = engagementStaffSpine([...base.filter((row) => !(row.kind === 'screening.run' && row.subjectId === OWNER)), ...owner, event('screening.run', 'party', OWNER, at(52), { actor: 'user-officer-2' })], subjects)
    const ownerEntries = onlyOfficer.filter((entry) => entry.id.startsWith(`${OWNER}:`))
    expect(ownerEntries.map((entry) => [entry.kind, entry.actor])).toEqual([['verification.passed', 'system:identity']])
    /* An outcome compliance fetched names the platform, never compliance. */
    const fetched = engagementStaffSpine([...base, event('verification.failed', 'party', OWNER, at(60), { actor: 'user-officer-2' })], subjects)
    expect(fetched.find((entry) => entry.kind === 'verification.failed')).toMatchObject({ actor: PROVIDER_ANSWER_ACTOR, hash: expect.stringMatching(/^\d{4}a{60}$/) })
    /* Staff's own start keeps its actor. */
    expect(quiet.find((entry) => entry.kind === 'verification.started')).toMatchObject({ actor: 'user-staff' })
  })

  it('adds no entry when compliance re-checks a person and the answer leaves what staff see unchanged, however the answer arrives (review of the surfaces pass)', () => {
    const subjects = { engagementId: ENG, partyIds: [CLIENT, OWNER], outcome: 'with_compliance' as const, byCompliance }
    const base = file()
    const quiet = engagementStaffSpine(base, subjects)
    const recheck = event('verification.started', 'party', CLIENT, at(40), { actor: 'user-officer-1' })
    /* The provider's webhook brings the answer: a system actor, not compliance. */
    expect(engagementStaffSpine([...base, recheck, event('verification.passed', 'party', CLIENT, at(41), { actor: 'system:identity' })], subjects)).toEqual(quiet)
    /* Compliance fetched the answer itself. */
    expect(engagementStaffSpine([...base, recheck, event('verification.passed', 'party', CLIENT, at(41), { actor: 'user-officer-1' })], subjects)).toEqual(quiet)
    /* Out of order in the store, the same. */
    expect(engagementStaffSpine([event('verification.passed', 'party', CLIENT, at(41), { actor: 'system:identity' }), recheck, ...base], subjects)).toEqual(quiet)
    /* A re-check that changes the answer staff see does show its outcome (by the platform), as the page does (question 211). */
    const failed = engagementStaffSpine([...base, recheck, event('verification.failed', 'party', CLIENT, at(41), { actor: 'system:identity' })], subjects)
    expect(failed.filter((entry) => entry.kind === 'verification.failed').map((entry) => entry.actor)).toEqual(['system:identity'])
    /* Staff's own second check still shows both its start and its answer. */
    const own = engagementStaffSpine([...base, event('verification.started', 'party', CLIENT, at(40)), event('verification.passed', 'party', CLIENT, at(41), { actor: 'system:identity' })], subjects)
    expect(own.filter((entry) => entry.kind === 'verification.passed')).toHaveLength(2)
  })

  it('keeps the first screening by staff when compliance screened first', () => {
    const subjects = { engagementId: ENG, partyIds: [CLIENT], outcome: 'with_compliance' as const, byCompliance }
    const rows = [event('screening.run', 'party', CLIENT, at(1), { actor: 'user-officer-1' }), event('screening.run', 'party', CLIENT, at(2))]
    expect(engagementStaffSpine(rows, subjects).map((entry) => [entry.kind, entry.at, entry.actor])).toEqual([['screening.run', at(2), 'user-staff']])
  })
})
