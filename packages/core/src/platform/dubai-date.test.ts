/** Business dates are Dubai dates (dates and webhooks pass, 10 December 2026). */
import { describe, expect, it } from 'vitest'
import { deskServiceSummary } from './desk'
import { BUSINESS_TIME_ZONE, dubaiDate, dubaiDateOfInstant, dubaiPartOfDay, dubaiStartOf } from './dubai-date'
import { withinPeriod } from './inspection'

/** The date in the IANA zone, read by the runtime's own time zone data. */
const intlDate = (at: Date): string => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: BUSINESS_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at)
  const part = (type: string): string => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

describe('dubaiDate', () => {
  it('is the next day from 20:00 to 23:59 UTC, and the same day before', () => {
    for (const time of ['20:00:00.000', '21:30:00.000', '23:00:00.000', '23:59:59.999']) {
      expect(dubaiDate(new Date(`2026-12-10T${time}Z`)), time).toBe('2026-12-11')
    }
    expect(dubaiDate(new Date('2026-12-10T19:59:59.999Z'))).toBe('2026-12-10')
    expect(dubaiDate(new Date('2026-12-10T00:00:00.000Z'))).toBe('2026-12-10')
    /* Across a month and a year end. */
    expect(dubaiDate(new Date('2026-12-31T20:00:00.000Z'))).toBe('2027-01-01')
    expect(dubaiDate(new Date('2028-02-28T22:00:00.000Z'))).toBe('2028-02-29')
    expect(() => dubaiDate(new Date('not a date'))).toThrow(RangeError)
  })

  it('agrees with the IANA zone Asia/Dubai every half hour for two years (no daylight saving)', () => {
    const start = Date.parse('2026-01-01T00:00:00.000Z')
    for (let at = start; at < start + 2 * 366 * 86_400_000; at += 30 * 60 * 1000) {
      const instant = new Date(at)
      if (dubaiDate(instant) !== intlDate(instant)) throw new Error(`differs at ${instant.toISOString()}`)
    }
  })

  it('reads a stored instant as its Dubai date and leaves a bare date alone', () => {
    expect(dubaiDateOfInstant('2026-12-10T21:30:00.000Z')).toBe('2026-12-11')
    expect(dubaiDateOfInstant('2026-12-10T21:30:00+00:00')).toBe('2026-12-11')
    expect(dubaiDateOfInstant('2026-12-11T01:30:00+04:00')).toBe('2026-12-11')
    expect(dubaiDateOfInstant('2026-12-10')).toBe('2026-12-10')
    /* A date column stored as a timestamp at UTC midnight is still that date. */
    expect(dubaiDateOfInstant('2026-12-10T00:00:00.000Z')).toBe('2026-12-10')
    expect(dubaiStartOf('2026-12-11').toISOString()).toBe('2026-12-10T20:00:00.000Z')
  })

  it('puts an event at 21:00 UTC on the last day of a month into the next month of an inspection period', () => {
    const april = { from: '2026-04-01', to: '2026-04-30' }
    expect(withinPeriod('2026-03-31T21:00:00.000Z', april)).toBe(true)
    expect(withinPeriod('2026-04-30T21:00:00.000Z', april)).toBe(false)
    expect(withinPeriod('2026-04-30T19:59:59.000Z', april)).toBe(true)
  })

  it('counts a desk item that arrived at 22:00 UTC from its Dubai date', () => {
    /* Arrived 22:00 UTC Monday 7 December = Tuesday 8 December in Dubai. Two business days to Thursday 10th: inside a target of 2. */
    const summary = deskServiceSummary({
      items: [{ deadline: { kind: 'none' }, since: '2026-12-07T22:00:00.000Z' }],
      activity: [],
      target: { openItemBusinessDays: 2 },
      today: '2026-12-10',
    })
    expect(summary.target).toMatchObject({ state: 'set', outside: 0 })
  })

  it('names the part of the day by the clock in Dubai, not the server', () => {
    /* 04:59 Dubai is 00:59 UTC: still evening. 05:00 Dubai is 01:00 UTC: morning. */
    expect(dubaiPartOfDay(new Date('2026-12-10T00:59:00.000Z'))).toBe('evening')
    expect(dubaiPartOfDay(new Date('2026-12-10T01:00:00.000Z'))).toBe('morning')
    expect(dubaiPartOfDay(new Date('2026-12-10T07:59:59.000Z'))).toBe('morning')
    expect(dubaiPartOfDay(new Date('2026-12-10T08:00:00.000Z'))).toBe('afternoon')
    expect(dubaiPartOfDay(new Date('2026-12-10T12:59:59.000Z'))).toBe('afternoon')
    expect(dubaiPartOfDay(new Date('2026-12-10T13:00:00.000Z'))).toBe('evening')
    /* 21:30 UTC is 01:30 the next day in Dubai. */
    expect(dubaiPartOfDay(new Date('2026-12-10T21:30:00.000Z'))).toBe('evening')
    expect(() => dubaiPartOfDay(new Date('nope'))).toThrow(RangeError)
  })
})
