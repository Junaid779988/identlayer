/**
 * The match review's field comparison (icons pass, 10 December 2026): its own
 * neutral marks on the plain tag, never a status icon or a status tint. Before
 * it "Same" drew check-circle on the declined tint and "Different" x-circle on
 * the cleared tint.
 */
import { statusIcon, STATUSES } from '@identlayer/ui'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FIELD_OUTCOME, FieldOutcomeTag } from './fieldOutcome'

const OUTCOMES = ['match', 'close', 'mismatch', 'not_compared'] as const

describe('field comparison marks', () => {
  it('covers every outcome with a plain tone and an icon of its own', () => {
    expect(Object.keys(FIELD_OUTCOME).sort()).toEqual([...OUTCOMES].sort())
    const statusIcons = new Set(STATUSES.map((status) => statusIcon[status]))
    for (const outcome of OUTCOMES) {
      expect(FIELD_OUTCOME[outcome].tone, outcome).toBe('plain')
      expect(statusIcons.has(FIELD_OUTCOME[outcome].icon), outcome).toBe(false)
    }
    expect(new Set(OUTCOMES.map((outcome) => FIELD_OUTCOME[outcome].icon)).size).toBe(OUTCOMES.length)
  })

  it('renders on the plain tag with no status tint and no status icon', () => {
    for (const outcome of OUTCOMES) {
      const html = renderToString(<FieldOutcomeTag outcome={outcome} label="Demo words" />)
      expect(html, outcome).toContain('bg-mist')
      expect(html, outcome).toContain('Demo words')
      expect(html, outcome).not.toMatch(/(cleared|declined|hold)-(50|700)/)
      expect(html, outcome).not.toMatch(/lucide-(circle-check|circle-x|circle-pause|loader)\b/)
    }
    expect(renderToString(<FieldOutcomeTag outcome="match" label="Same" />)).toContain('lucide-equal')
    expect(renderToString(<FieldOutcomeTag outcome="mismatch" label="Different" />)).toContain('lucide-equal-not')
  })
})
