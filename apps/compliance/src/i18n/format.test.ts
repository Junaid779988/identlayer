/**
 * The short date forms for table cells (layout polish, 10 December 2026): the
 * month as a word, Dubai time for instants and no shift for a calendar day.
 */
import { describe, expect, it } from 'vitest'
import { formatDate, formatShortDate, formatShortDateTime } from './format'

describe('short dates for table cells', () => {
  it('writes a calendar day with the month as a short word, never shifted', () => {
    expect(formatShortDate('2026-12-01')).toBe('1 Dec 2026')
    expect(formatShortDate('2026-12-31')).toBe('31 Dec 2026')
    expect(formatDate('2026-12-01')).toBe('1 December 2026')
  })

  it('reads an instant on the Dubai clock', () => {
    /* 22:30 UTC on 31 December is 02:30 on 1 January in Dubai. */
    expect(formatShortDate('2026-12-31T22:30:00.000Z')).toBe('1 Jan 2027')
    expect(formatShortDateTime('2026-12-09T06:00:00.000Z')).toBe('9 Dec 2026, 10:00')
  })
})
