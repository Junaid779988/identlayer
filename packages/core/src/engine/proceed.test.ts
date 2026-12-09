import { describe, expect, it } from 'vitest'
import { aeRealEstate } from '../sectors/ae-real-estate'
import { cddCompleteness } from './cdd'
import { cleanIndividual, payment, person } from './fixtures'
import { canProceed, holdUntil } from './proceed'
import type { ProceedSubject } from './proceed'

const pack = aeRealEstate
const complete = cddCompleteness(cleanIndividual(), pack)
const incomplete = cddCompleteness(
  { rootId: 'b', parties: [person('b', { identityVerified: false })], links: [] },
  pack,
)

function subject(overrides: Partial<ProceedSubject> = {}): ProceedSubject {
  return { rating: 'low', enhancedChecksRecorded: 0, cdd: [complete], payments: [payment()], ...overrides }
}

describe('canProceed', () => {
  it('returns choices, never a decision', () => {
    const result = canProceed(subject(), pack)
    expect(Object.keys(result).sort()).toEqual(['blockers', 'officerMayChoose'])
    expect(result.blockers).toEqual([])
    expect(result.officerMayChoose).toEqual(['proceed', 'decline', 'exit_relationship'])
  })

  it('allows proceed on a medium rating', () => {
    expect(canProceed(subject({ rating: 'medium' }), pack).officerMayChoose).toContain('proceed')
  })

  it('blocks proceed on a high rating until enhanced checks are recorded', () => {
    const blocked = canProceed(subject({ rating: 'high' }), pack)
    expect(blocked.blockers.map((blocker) => blocker.kind)).toEqual(['high_rating_needs_enhanced_checks'])
    expect(blocked.blockers[0]?.absolute).toBe(false)
    expect(blocked.blockers[0]?.source.kind).toBe('guidance')
    expect(blocked.officerMayChoose).toEqual(['decline', 'exit_relationship'])

    const cleared = canProceed(subject({ rating: 'high', enhancedChecksRecorded: 1 }), pack)
    expect(cleared.blockers).toEqual([])
    expect(cleared.officerMayChoose).toEqual(['proceed_after_enhanced_checks', 'decline', 'exit_relationship'])
  })

  it('blocks on an anonymity-enhanced payment, and enhanced checks do not lift it', () => {
    const result = canProceed(
      subject({ rating: 'high', enhancedChecksRecorded: 3, payments: [payment({ method: 'virtual_asset', anonymityEnhanced: true })] }),
      pack,
    )
    expect(result.blockers.map((blocker) => blocker.kind)).toEqual(['anonymity_enhanced_payment'])
    expect(result.blockers[0]?.absolute).toBe(true)
    expect(result.blockers[0]?.source).toMatchObject({ kind: 'guidance', requirementId: 'FL-082' })
    expect(result.officerMayChoose).toEqual(['decline', 'exit_relationship'])
  })

  it('does not block on a virtual asset payment that is not anonymity-enhanced', () => {
    expect(canProceed(subject({ payments: [payment({ method: 'virtual_asset', anonymityEnhanced: false })] }), pack).blockers).toEqual([])
  })

  it('blocks on incomplete customer checks and says how many items are missing', () => {
    const result = canProceed(subject({ cdd: [complete, incomplete] }), pack)
    expect(result.blockers.map((blocker) => blocker.kind)).toEqual(['cdd_incomplete'])
    expect(result.blockers[0]?.text).toContain(`${incomplete.missing.length} items are missing`)
    expect(result.officerMayChoose).not.toContain('proceed')
  })

  it('blocks on a confirmed sanctions match, absolutely', () => {
    const result = canProceed(
      subject({ sanctionsDecisions: [{ kind: 'sanctions_match', id: 'm', partyId: 'buyer', decision: 'confirmed' }] }),
      pack,
    )
    expect(result.blockers.map((blocker) => [blocker.kind, blocker.absolute])).toEqual([['confirmed_sanctions_match', true]])
  })

  it('does not block on a false positive', () => {
    const result = canProceed(
      subject({ sanctionsDecisions: [{ kind: 'sanctions_match', id: 'm', partyId: 'buyer', decision: 'false_positive' }] }),
      pack,
    )
    expect(result.blockers).toEqual([])
  })

  // Changed on 9 December 2026: Circular 5 of 2021 (TF-047, TF-050) says a
  // partial match is suspended until the Executive Office replies. The first
  // version of the pack did not block here.
  it('keeps a partial match suspended until the Executive Office says to cancel the suspension', () => {
    const partial = { kind: 'sanctions_match', id: 'm', partyId: 'buyer', decision: 'partial' } as const
    const waiting = canProceed(subject({ sanctionsDecisions: [partial] }), pack)
    expect(waiting.blockers.map((blocker) => [blocker.kind, blocker.absolute, blocker.visibility])).toEqual([
      ['partial_match_suspended', false, 'officer_only'],
    ])
    expect(waiting.blockers[0]?.source).toMatchObject({ kind: 'guidance', instrument: 'circular', requirementId: 'TF-050' })
    expect(waiting.blockers[0]?.text).toContain('No reply from the Executive Office is recorded yet')
    expect(waiting.officerMayChoose).not.toContain('proceed')

    const frozen = canProceed(subject({ sanctionsDecisions: [{ ...partial, executiveOfficeInstruction: 'implement_freeze' }] }), pack)
    expect(frozen.blockers.map((blocker) => blocker.kind)).toEqual(['partial_match_suspended'])
    expect(frozen.blockers[0]?.text).toContain('The Executive Office has said to freeze')

    const cancelled = canProceed(subject({ sanctionsDecisions: [{ ...partial, executiveOfficeInstruction: 'cancel_suspension' }] }), pack)
    expect(cancelled.blockers).toEqual([])
    expect(cancelled.officerMayChoose).toContain('proceed')
  })

  it('lists every blocker at once', () => {
    const result = canProceed(
      subject({ rating: 'high', cdd: [incomplete], payments: [payment({ anonymityEnhanced: true })] }),
      pack,
    )
    expect(result.blockers.map((blocker) => blocker.kind)).toEqual([
      'high_rating_needs_enhanced_checks',
      'cdd_incomplete',
      'anonymity_enhanced_payment',
    ])
  })

  it('always offers decline and exit', () => {
    for (const rating of ['low', 'medium', 'high'] as const) {
      const choices = canProceed(subject({ rating, cdd: [incomplete] }), pack).officerMayChoose
      expect(choices).toEqual(expect.arrayContaining(['decline', 'exit_relationship']))
    }
  })
})

describe('high-risk country hold', () => {
  it('runs three working days from the report, across a weekend', () => {
    // Reported Thursday 3 December 2026: Friday, Monday, Tuesday.
    expect(holdUntil('2026-12-03', 3)).toBe('2026-12-08')
  })

  it('blocks until the hold ends, then stops blocking', () => {
    const holds = [{ reportType: 'HRC' as const, reportedOn: '2026-12-03' }]
    const during = canProceed(subject({ holds, asOf: '2026-12-07' }), pack)
    expect(during.blockers.map((blocker) => blocker.kind)).toEqual(['high_risk_country_hold'])
    expect(during.blockers[0]?.text).toContain('2026-12-08')
    expect(canProceed(subject({ holds, asOf: '2026-12-08' }), pack).blockers).toEqual([])
  })

  it('keeps blocking when the FIU objected', () => {
    const holds = [{ reportType: 'HRCA' as const, reportedOn: '2026-12-03', fiuObjected: true }]
    expect(canProceed(subject({ holds, asOf: '2027-06-01' }), pack).blockers[0]?.text).toContain('The FIU has objected')
  })

  it('needs a date to judge a hold', () => {
    expect(() => canProceed(subject({ holds: [{ reportType: 'HRC', reportedOn: '2026-12-03' }] }), pack)).toThrow('asOf')
  })
})
