import { describe, expect, it } from 'vitest'
import { buildSnapshot, demoListSnapshot, type ListEntry } from './lists'
import { normaliseName } from './names'
import {
  SCREENING_THRESHOLDS,
  applyPriorDecisions,
  compareRescreen,
  jaroWinkler,
  matchKey,
  nameSimilarity,
  rescreenSurfacesAnythingNew,
  screenParty,
  type PriorMatchDecision,
} from './screening'

const list = demoListSnapshot()
const sim = (a: string, b: string) => nameSimilarity(normaliseName(a), normaliseName(b))

describe('similarity', () => {
  it('computes Jaro-Winkler for known pairs', () => {
    expect(jaroWinkler('martha', 'marhta')).toBeCloseTo(0.9611, 3)
    expect(jaroWinkler('dixon', 'dicksonx')).toBeCloseTo(0.8133, 3)
    expect(jaroWinkler('abc', 'xyz')).toBe(0)
    expect(jaroWinkler('same', 'same')).toBe(1)
  })

  it('scores equal keys 1 and anything else below 1', () => {
    expect(sim('Ahmed al-Rashid Demo', 'Demo Rashid, Ahmed')).toBe(1)
    expect(sim('Mohamed Demo Khan', 'Mohammed Demo Khan')).toBeLessThan(1)
    expect(sim('Mohamed Demo Khan', 'Mohammed Demo Khan')).toBeGreaterThan(SCREENING_THRESHOLDS.candidate)
  })

  it('treats a glued article as near equal', () => {
    expect(sim('Khaled Demo Alrashid', 'Khaled Demo Al Rashid')).toBeGreaterThan(0.95)
  })

  it('does not match on one shared token or on unrelated names', () => {
    expect(sim('Demo Buyer One', 'Demo Seller Two')).toBeLessThan(SCREENING_THRESHOLDS.candidate)
    expect(sim('Sara Demo Lindqvist', 'Viktor Demo Petrov')).toBeLessThan(SCREENING_THRESHOLDS.candidate)
    expect(sim('', 'Viktor Demo Petrov')).toBe(0)
  })
})

describe('screenParty', () => {
  it('returns nothing for a party that resembles no entry', () => {
    expect(screenParty({ partyId: 'p1', names: ['Sara Demo Lindqvist'] }, list)).toEqual([])
  })

  it('finds an exact match with reasons and never a decision', () => {
    const matches = screenParty(
      { partyId: 'p1', names: ['Viktor Demo Petrov'], dateOfBirth: '1968-07-21', nationality: 'xxa' },
      list,
    )
    expect(matches).toHaveLength(1)
    const match = matches[0]
    if (!match) throw new Error('expected a match')
    expect(match.listEntryRef).toBe('DEMO-LIST-0005')
    expect(match.score).toBe(1)
    expect(match.band).toBe('strong')
    expect(match.listId).toBe('demo-list')
    expect(match.listVersionHash).toBe(list.versionHash)
    expect(match.reasons.map((r) => r.code)).toEqual(['name_exact', 'dob_match', 'nationality_match'])
    expect(match).not.toHaveProperty('decision')
    expect(match).not.toHaveProperty('result')
  })

  it('matches spelling and particle variants', () => {
    const matches = screenParty({ partyId: 'p2', names: ['Abdel Rahman Demo Karimov'], dateOfBirth: '1982-05-01' }, list)
    expect(matches[0]?.listEntryRef).toBe('DEMO-LIST-0002')
    expect(matches[0]?.nameScore).toBe(1)
    expect(matches[0]?.reasons.some((r) => r.code === 'dob_year_match')).toBe(true)
    const accent = screenParty({ partyId: 'p3', names: ['MARIA DEMO FERNANDEZ'] }, list)
    expect(accent[0]?.listEntryRef).toBe('DEMO-LIST-0003')
  })

  it('matches on an alias and says so', () => {
    const matches = screenParty({ partyId: 'p4', names: ['Demo Buyer'], aliases: ['Khaled Demo Al Rashid'] }, list)
    expect(matches[0]?.listEntryRef).toBe('DEMO-LIST-0001')
    expect(matches[0]?.reasons.some((r) => r.code === 'matched_on_alias')).toBe(true)
  })

  it('keeps a candidate when date of birth and nationality differ, with a lower score', () => {
    const matches = screenParty(
      { partyId: 'p5', names: ['Viktor Demo Petrov'], dateOfBirth: '1990-01-01', nationality: 'XXZ' },
      list,
    )
    expect(matches).toHaveLength(1)
    expect(matches[0]?.nameScore).toBe(1)
    expect(matches[0]?.score).toBe(0.8)
    expect(matches[0]?.band).toBe('possible')
    expect(matches[0]?.reasons.map((r) => r.code)).toContain('dob_mismatch')
    expect(matches[0]?.reasons.map((r) => r.code)).toContain('nationality_mismatch')
  })

  it('says when date of birth and nationality were not compared', () => {
    const matches = screenParty({ partyId: 'p6', names: ['Demo Falcon Holdings Limited'] }, list)
    expect(matches[0]?.reasons.map((r) => r.code)).toEqual(['name_exact', 'dob_not_compared', 'nationality_not_compared'])
  })

  it('accepts a plain array of entries and sorts by score', () => {
    const entries: ListEntry[] = [
      { ref: 'B', kind: 'individual', names: ['Viktor Demo Petrov'] },
      { ref: 'A', kind: 'individual', names: ['Victor Demo Petrov'] },
    ]
    const matches = screenParty({ partyId: 'p7', names: ['Viktor Demo Petrov'] }, entries)
    expect(matches.map((m) => m.listEntryRef)).toEqual(['B', 'A'])
    expect(matches[0]?.listId).toBeNull()
  })
})

describe('decisions that survive re-screening', () => {
  const party = { partyId: 'p1', names: ['Viktor Demo Petrov'] }
  const first = screenParty(party, list)
  const decision: PriorMatchDecision = {
    partyId: 'p1',
    listEntryRef: 'DEMO-LIST-0005',
    decision: 'false_positive',
    reason: 'Different date of birth on the passport',
    decidedBy: 'officer-1',
    decidedAt: '2026-12-08T10:00:00.000Z',
    listEntryHash: first[0]?.listEntryHash,
  }

  it('keys decisions by party and list entry', () => {
    expect(matchKey('p1', 'x')).not.toBe(matchKey('p1x', ''))
    const reviewed = applyPriorDecisions(first, [decision])
    expect(reviewed[0]?.priorDecision?.decision).toBe('false_positive')
    expect(reviewed[0]?.needsReview).toBe(false)
    expect(applyPriorDecisions(first, [{ ...decision, partyId: 'p2' }])[0]?.needsReview).toBe(true)
  })

  it('uses the latest call when a call was changed', () => {
    const later: PriorMatchDecision = { ...decision, decision: 'confirmed', decidedAt: '2026-12-09T10:00:00.000Z' }
    expect(applyPriorDecisions(first, [later, decision])[0]?.priorDecision?.decision).toBe('confirmed')
    expect(applyPriorDecisions(first, [decision, later])[0]?.priorDecision?.decision).toBe('confirmed')
  })

  it('reports a first screening with candidates as new', () => {
    expect(rescreenSurfacesAnythingNew([], first, [])).toBe(true)
    expect(rescreenSurfacesAnythingNew([], [], [])).toBe(false)
  })

  it('reports nothing new when the same candidate was already decided', () => {
    const again = screenParty(party, list)
    const result = compareRescreen(first, again, [decision])
    expect(result.anythingNew).toBe(false)
    expect(result.alreadyDecided).toHaveLength(1)
  })

  it('reports nothing new, but still pending, when the same candidate is undecided', () => {
    const result = compareRescreen(first, screenParty(party, list), [])
    expect(result.anythingNew).toBe(false)
    expect(result.stillPending).toHaveLength(1)
  })

  it('reports a new list entry as new even when another is decided', () => {
    const grown = buildSnapshot({
      ...list,
      entries: [...list.entries, { ref: 'DEMO-LIST-0099', kind: 'individual', names: ['Viktor Demo Petrov'] }],
    })
    const result = compareRescreen(first, screenParty(party, grown), [decision])
    expect(result.anythingNew).toBe(true)
    expect(result.newMatches.map((m) => m.listEntryRef)).toEqual(['DEMO-LIST-0099'])
  })

  it('asks for a new look when the list entry changed after the call', () => {
    const changed = buildSnapshot({
      ...list,
      entries: list.entries.map((e) => (e.ref === 'DEMO-LIST-0005' ? { ...e, aliases: ['Demo Petrov, Viktor V.'] } : e)),
    })
    const result = compareRescreen(first, screenParty(party, changed), [decision])
    expect(result.anythingNew).toBe(true)
    expect(result.changedMatches[0]?.entryChangedSinceDecision).toBe(true)
    expect(result.changedMatches[0]?.needsReview).toBe(true)
  })

  it('lists candidates that no longer match', () => {
    const shrunk = buildSnapshot({ ...list, entries: list.entries.filter((e) => e.ref !== 'DEMO-LIST-0005') })
    const result = compareRescreen(first, screenParty(party, shrunk), [decision])
    expect(result.anythingNew).toBe(false)
    expect(result.noLongerMatching).toEqual([matchKey('p1', 'DEMO-LIST-0005')])
  })
})
