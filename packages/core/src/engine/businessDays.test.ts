import { describe, expect, it } from 'vitest'
import {
  addBusinessDays,
  addDays,
  addYears,
  businessDaysBetween,
  DEFAULT_WEEKEND,
  isBusinessDay,
  laterDate,
  parseIsoDate,
} from './businessDays'

// 2026-12-04 is a Friday. 2026-12-05 and 06 are Saturday and Sunday.
describe('business days', () => {
  it('defaults to a Saturday and Sunday weekend', () => {
    expect(DEFAULT_WEEKEND).toEqual([6, 0])
    expect(isBusinessDay('2026-12-04')).toBe(true)
    expect(isBusinessDay('2026-12-05')).toBe(false)
    expect(isBusinessDay('2026-12-06')).toBe(false)
    expect(isBusinessDay('2026-12-07')).toBe(true)
  })

  it('skips the weekend when adding days', () => {
    expect(addBusinessDays('2026-12-04', 1)).toBe('2026-12-07')
    expect(addBusinessDays('2026-12-03', 3)).toBe('2026-12-08')
    expect(addBusinessDays('2026-12-07', 5)).toBe('2026-12-14')
    expect(addBusinessDays('2026-12-05', 1)).toBe('2026-12-07')
  })

  it('stays inside the week when no weekend is crossed', () => {
    expect(addBusinessDays('2026-12-07', 3)).toBe('2026-12-10')
  })

  it('returns the start for zero days', () => {
    expect(addBusinessDays('2026-12-05', 0)).toBe('2026-12-05')
  })

  it('takes a different weekend as an argument', () => {
    // Friday and Saturday off: Thursday plus one business day is Sunday.
    expect(addBusinessDays('2026-12-03', 1, { weekend: [5, 6] })).toBe('2026-12-06')
    expect(isBusinessDay('2026-12-06', { weekend: [5, 6] })).toBe(true)
  })

  it('skips holidays that are passed in, and invents none', () => {
    expect(addBusinessDays('2026-12-04', 1, { holidays: ['2026-12-07'] })).toBe('2026-12-08')
    // With no list, an ordinary weekday is always a business day.
    expect(isBusinessDay('2026-12-25')).toBe(true)
    expect(isBusinessDay('2027-01-01')).toBe(true)
  })

  it('crosses a month and a year end', () => {
    expect(addBusinessDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addBusinessDays('2026-12-31', 2)).toBe('2027-01-04')
  })

  it('counts business days between two dates', () => {
    expect(businessDaysBetween('2026-12-04', '2026-12-07')).toBe(1)
    expect(businessDaysBetween('2026-12-04', '2026-12-11')).toBe(5)
    expect(businessDaysBetween('2026-12-07', '2026-12-07')).toBe(0)
  })

  it('rejects bad input', () => {
    expect(() => addBusinessDays('2026-12-04', -1)).toThrow(RangeError)
    expect(() => addBusinessDays('2026-12-04', 1.5)).toThrow(RangeError)
    expect(() => addBusinessDays('04/12/2026', 1)).toThrow(RangeError)
    expect(() => parseIsoDate('2026-02-30')).toThrow(RangeError)
    expect(() => addBusinessDays('2026-12-04', 1, { weekend: [0, 1, 2, 3, 4, 5, 6] })).toThrow(RangeError)
  })

  it('adds days and years on the calendar', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
    expect(addYears('2026-12-08', 5)).toBe('2031-12-08')
    expect(addYears('2024-02-29', 5)).toBe('2029-03-01')
    expect(addYears('2024-02-29', 4)).toBe('2028-02-29')
    expect(laterDate('2026-01-01', '2025-12-31')).toBe('2026-01-01')
  })
})
