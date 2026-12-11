/**
 * Stale pass (11 December 2026): every kind of queue item the desk's
 * cross-client queue (/desk/queue) opens goes through openDeskClientAction,
 * whose path core safeDeskConsolePath checks. A `reassessment_needed` item
 * opens `/desk/console/parties/<id>#risk` (deskConsoleHref), which the check
 * refused, so the desk landed on the client console's home instead of the
 * party whose rating needs a new assessment. Each kind's path now survives the
 * check unchanged.
 */
import { safeDeskConsolePath } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import type { QueueItem } from '@/server/usecases'
import { deskConsoleHref } from './parts'

const base = { id: 'DEMO-ITEM', dealId: 'DEMO-DEAL-1', partyId: 'DEMO-PARTY-1', community: null, unit: null, partyName: null, deadline: { kind: 'none' as const }, since: '2026-12-11T10:00:00.000Z' }

const ITEMS: QueueItem[] = [
  { ...base, kind: 'match_review', listEntryReference: 'UN%3ADEMO.1', listId: null, list: { kind: 'demo' } as never, band: 'possible' },
  { ...base, kind: 'report', reportId: 'DEMO-REPORT-1', reportType: 'STR', reportStatus: 'draft', gaps: 0 },
  { ...base, kind: 'decision_needed', rating: 'low', blockers: 0, onHold: false },
  { ...base, kind: 'identity_failed' },
  { ...base, kind: 'reassessment_needed', rating: 'low', reason: 'assessed_without_country_list', riskAssessmentId: 'DEMO-RATING-1' },
]

describe('every desk queue item opens where it says', () => {
  for (const item of ITEMS) {
    it(`${item.kind}: the path from /desk/queue survives the desk path check`, () => {
      const path = deskConsoleHref(item, '/desk/queue')
      expect(path).not.toBe('/desk/console')
      expect(safeDeskConsolePath(path)).toBe(path)
    })
  }

  it('a stale rating opens the party page at its risk card', () => {
    expect(safeDeskConsolePath(deskConsoleHref(ITEMS[4]!, '/desk/queue'))).toBe('/desk/console/parties/DEMO-PARTY-1#risk')
  })
})
