import { describe, expect, it } from 'vitest'
import { matchDraftTriggerKey, type MatchDraftTrigger } from './report-trigger-key'

const base: MatchDraftTrigger = { reportType: 'PNMR', partyId: 'party-1', dealId: null, listEntryReference: 'DEMO-L-1', listEntryHash: 'a'.repeat(64), decision: 'partial' }

describe('matchDraftTriggerKey (writes pass)', () => {
  it('gives the same key for the same call, in any field order', () => {
    expect(matchDraftTriggerKey({ ...base })).toBe(matchDraftTriggerKey({ decision: 'partial', listEntryHash: 'a'.repeat(64), listEntryReference: 'DEMO-L-1', dealId: null, partyId: 'party-1', reportType: 'PNMR' }))
    expect(matchDraftTriggerKey(base)).toMatch(/^match:[0-9a-f]{64}$/)
  })

  it('gives another key when any part of the trigger differs', () => {
    const key = matchDraftTriggerKey(base)
    for (const change of [{ reportType: 'CNMR' }, { partyId: 'party-2' }, { dealId: 'deal-1' }, { listEntryReference: 'DEMO-L-2' }, { listEntryHash: 'b'.repeat(64) }, { decision: 'confirmed' }]) {
      expect(matchDraftTriggerKey({ ...base, ...change }), JSON.stringify(change)).not.toBe(key)
    }
  })

  it('fits the column (reports_trigger_key_shape: 1 to 200 characters)', () => {
    expect(matchDraftTriggerKey(base).length).toBeLessThanOrEqual(200)
  })
})
