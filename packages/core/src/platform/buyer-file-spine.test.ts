import { describe, expect, it } from 'vitest'
import { CLEARED_DECISION_SUMMARY, developerSpineEntries, readDeveloperSpine, type DeveloperSpineInput } from './buyer-file'

const BUYER = 'party-demo-buyer'
const DEAL = 'deal-demo'
const h = (n: number) => n.toString(16).padStart(64, '0')

type Ev = DeveloperSpineInput['events'][number]
let n = 0
function ev(kind: string, at: string, extra: Partial<Ev> = {}): Ev {
  n += 1
  return { subjectType: 'party', subjectId: BUYER, kind, actor: 'user-demo-officer', summary: 'x', at, officerOnly: false, hash: h(n), ...extra }
}

const input = (events: Ev[], overrides: Partial<DeveloperSpineInput> = {}): DeveloperSpineInput => ({
  events,
  buyerPartyId: BUYER,
  clearedOn: { subjectType: 'party', subjectId: BUYER },
  asAt: '2026-12-09T12:00:00.000Z',
  nameOf: (userId) => (userId === 'user-demo-officer' ? 'Demo Officer' : null),
  ...overrides,
})

describe('the file spine on a buyer file, for the developer', () => {
  it('holds one entry per check done and the clearing decision, newest first', () => {
    const entries = developerSpineEntries(
      input([
        ev('verification.passed', '2026-12-09T08:00:00.000Z'),
        ev('screening.run', '2026-12-09T08:05:00.000Z'),
        ev('source_of_funds.verified', '2026-12-09T09:00:00.000Z'),
        ev('decision.recorded', '2026-12-09T10:00:00.000Z', { summary: CLEARED_DECISION_SUMMARY }),
      ]),
    )
    expect(entries.map((entry) => entry.kind)).toEqual(['buyer_cleared', 'funds_verified', 'screened', 'identity_checked'])
    expect(entries[0]?.officer).toBe('Demo Officer')
    expect(entries.slice(1).every((entry) => entry.officer === null)).toBe(true)
    for (const entry of entries) expect(Object.keys(entry).sort()).toEqual(['at', 'hash', 'kind', 'officer'])
  })

  it('never takes an officer-only event, an event of another kind or another party, or one after the issue', () => {
    const entries = developerSpineEntries(
      input([
        ev('verification.passed', '2026-12-09T08:00:00.000Z', { officerOnly: true }),
        ev('screening.possible_match', '2026-12-09T08:05:00.000Z'),
        ev('risk.assessed', '2026-12-09T08:06:00.000Z'),
        ev('decision.hold_recorded', '2026-12-09T08:07:00.000Z', { officerOnly: true }),
        ev('report.draft_created', '2026-12-09T08:08:00.000Z'),
        ev('legal_hold.placed', '2026-12-09T08:09:00.000Z'),
        ev('enhanced_check.recorded', '2026-12-09T08:10:00.000Z'),
        ev('match.decision_recorded', '2026-12-09T08:11:00.000Z'),
        ev('document.uploaded', '2026-12-09T08:12:00.000Z'),
        ev('verification.failed', '2026-12-09T08:13:00.000Z'),
        ev('source_of_wealth.verified', '2026-12-09T08:14:00.000Z'),
        ev('screening.run', '2026-12-09T08:15:00.000Z', { subjectId: 'party-other' }),
        ev('source_of_funds.verified', '2026-12-09T13:00:00.000Z'),
      ]),
    )
    expect(entries).toEqual([])
  })

  it('shows a check done twice once, at its latest time, so a retry reads like one check', () => {
    const entries = developerSpineEntries(input([ev('screening.run', '2026-12-09T08:00:00.000Z'), ev('screening.run', '2026-12-09T09:00:00.000Z'), ev('screening.run', '2026-12-09T08:30:00.000Z')]))
    expect(entries).toHaveLength(1)
    expect(entries[0]?.at).toBe('2026-12-09T09:00:00.000Z')
  })

  it('takes the decision only when the newest decision on the cleared record cleared it', () => {
    const cleared = ev('decision.recorded', '2026-12-09T09:00:00.000Z', { subjectType: 'deal', subjectId: DEAL, summary: CLEARED_DECISION_SUMMARY })
    const declined = ev('decision.recorded', '2026-12-09T10:00:00.000Z', { subjectType: 'deal', subjectId: DEAL, summary: 'Decision recorded: declined' })
    const onDeal = { clearedOn: { subjectType: 'deal' as const, subjectId: DEAL } }
    expect(developerSpineEntries(input([cleared], onDeal)).map((entry) => entry.kind)).toEqual(['buyer_cleared'])
    expect(developerSpineEntries(input([cleared, declined], onDeal))).toEqual([])
    /* A decision recorded on another record is not this file's. */
    expect(developerSpineEntries(input([cleared]))).toEqual([])
  })

  it('drops an entry whose hash is not a chain hash', () => {
    expect(developerSpineEntries(input([ev('screening.run', '2026-12-09T08:00:00.000Z', { hash: 'not-a-hash' })]))).toEqual([])
  })

  it('reads a stored spine back with only the allowed kinds and fields', () => {
    expect(readDeveloperSpine(undefined)).toBeNull()
    expect(readDeveloperSpine({})).toBeNull()
    const good = { kind: 'screened', at: '2026-12-09T08:00:00.000Z', hash: h(1), officer: null }
    expect(
      readDeveloperSpine([
        good,
        { ...good, kind: 'report_drafted' },
        { ...good, status: 'on_hold' },
        { ...good, hash: 'short' },
        { ...good, officer: 'Demo Officer' },
        { kind: 'buyer_cleared', at: good.at, hash: h(2), officer: 'Demo Officer' },
      ]),
    ).toEqual([good, { kind: 'buyer_cleared', at: good.at, hash: h(2), officer: 'Demo Officer' }])
  })
})

describe('an identity received through a share', () => {
  it('reads as an identity check on the spine, the same as one passed with the provider', () => {
    const entries = developerSpineEntries(input([ev('identity.reused', '2026-12-09T08:00:00.000Z'), ev('screening.run', '2026-12-09T08:05:00.000Z')]))
    expect(entries.map((entry) => entry.kind)).toEqual(['screened', 'identity_checked'])
  })

  it('shows one identity entry, at the newest of the two, when both happened', () => {
    const entries = developerSpineEntries(input([ev('verification.passed', '2026-12-09T07:00:00.000Z'), ev('identity.reused', '2026-12-09T08:00:00.000Z')]))
    expect(entries).toHaveLength(1)
    expect(entries[0]?.at).toBe('2026-12-09T08:00:00.000Z')
  })
})
