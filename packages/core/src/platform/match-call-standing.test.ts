/**
 * The call in force after the list entry changes (desk pass, 11 December
 * 2026): a call made against an earlier version of the list is shown as
 * such, and a changed entry needs a new call while the earlier call stays.
 */
import { describe, expect, it } from 'vitest'
import { matchCallStanding } from './screening'

const CURRENT = { listEntryHash: 'entry-b', listVersionHash: 'version-2' }

describe('matchCallStanding', () => {
  it('has nothing to say without a call', () => {
    expect(matchCallStanding(null, CURRENT)).toEqual({ state: 'none', earlierListVersion: false, callListVersionHash: null })
  })

  it('keeps a call on the same entry and the same list version in force', () => {
    expect(matchCallStanding({ listEntryHash: 'entry-b', listVersionHash: 'version-2' }, CURRENT)).toEqual({ state: 'in_force', earlierListVersion: false, callListVersionHash: 'version-2' })
  })

  it('keeps a call in force on a newer list version when this entry did not change, and says it was made against the earlier version', () => {
    expect(matchCallStanding({ listEntryHash: 'entry-b', listVersionHash: 'version-1' }, CURRENT)).toEqual({ state: 'in_force', earlierListVersion: true, callListVersionHash: 'version-1' })
  })

  it('asks for a new call when the entry changed, naming the earlier version', () => {
    expect(matchCallStanding({ listEntryHash: 'entry-a', listVersionHash: 'version-1' }, CURRENT)).toEqual({ state: 'needs_new_call', earlierListVersion: true, callListVersionHash: 'version-1' })
  })

  it('keeps a call that kept no entry hash in force on the same list version, or when either version is unknown, as applyPriorDecisions does', () => {
    expect(matchCallStanding({ listEntryHash: null, listVersionHash: 'version-2' }, CURRENT)).toEqual({ state: 'in_force', earlierListVersion: false, callListVersionHash: 'version-2' })
    expect(matchCallStanding({ listEntryHash: null, listVersionHash: null }, CURRENT).state).toBe('in_force')
    expect(matchCallStanding({ listEntryHash: null, listVersionHash: 'version-1' }, { listEntryHash: 'entry-b', listVersionHash: null }).state).toBe('in_force')
  })

  it('asks for a new call when a call that kept no entry hash was made on another list version (leftovers pass)', () => {
    expect(matchCallStanding({ listEntryHash: null, listVersionHash: 'version-1' }, CURRENT)).toEqual({ state: 'needs_new_call', earlierListVersion: true, callListVersionHash: 'version-1' })
  })

  it('does not call a version earlier when either hash is unknown', () => {
    expect(matchCallStanding({ listEntryHash: 'entry-b', listVersionHash: null }, CURRENT).earlierListVersion).toBe(false)
    expect(matchCallStanding({ listEntryHash: 'entry-b', listVersionHash: 'version-1' }, { listEntryHash: 'entry-b', listVersionHash: null }).earlierListVersion).toBe(false)
  })
})
