// Calendar helpers. Pure: no clock is read. Dates are ISO calendar dates and
// all arithmetic is done in UTC, so a server's time zone cannot shift a day.

import type { IsoDate } from './types'

/** 0 is Sunday, 6 is Saturday. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

/**
 * Saturday and Sunday. This is an identlayer default, not a sourced fact: no
 * source read defines "working days" or "business days" (open question 27).
 * Pass another set where the working week differs.
 */
export const DEFAULT_WEEKEND: readonly Weekday[] = [6, 0]

export interface BusinessCalendar {
  weekend?: readonly Weekday[]
  /** Public holidays as ISO dates. None are built in: the caller supplies a sourced list. */
  holidays?: readonly IsoDate[]
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const DAY_MS = 86_400_000

export function parseIsoDate(date: IsoDate): Date {
  const match = ISO_DATE.exec(date)
  if (!match) throw new RangeError(`Not an ISO date: ${date}`)
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const parsed = new Date(Date.UTC(year, month - 1, day))
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    throw new RangeError(`Not a real date: ${date}`)
  }
  return parsed
}

export function formatIsoDate(date: Date): IsoDate {
  return date.toISOString().slice(0, 10)
}

export function addDays(date: IsoDate, days: number): IsoDate {
  if (!Number.isInteger(days)) throw new RangeError(`Days must be a whole number: ${days}`)
  return formatIsoDate(new Date(parseIsoDate(date).getTime() + days * DAY_MS))
}

/** Adds whole years. 29 February plus a number of years that is not a leap year gives 1 March. */
export function addYears(date: IsoDate, years: number): IsoDate {
  if (!Number.isInteger(years)) throw new RangeError(`Years must be a whole number: ${years}`)
  const parsed = parseIsoDate(date)
  return formatIsoDate(new Date(Date.UTC(parsed.getUTCFullYear() + years, parsed.getUTCMonth(), parsed.getUTCDate())))
}

/** The later of two ISO dates. */
export function laterDate(a: IsoDate, b: IsoDate): IsoDate {
  return parseIsoDate(a).getTime() >= parseIsoDate(b).getTime() ? a : b
}

/**
 * Throws on a calendar that cannot be trusted. A holiday that is not a real
 * ISO date would never match a day and would be skipped in silence, which
 * shortens a hold. A weekend that is not made of weekdays 0 to 6 would do
 * the same.
 */
function checkCalendar(calendar: BusinessCalendar): void {
  for (const holiday of calendar.holidays ?? []) parseIsoDate(holiday)
  const weekend = calendar.weekend ?? DEFAULT_WEEKEND
  for (const day of weekend) {
    if (!Number.isInteger(day) || day < 0 || day > 6) throw new RangeError(`Not a weekday (0 to 6): ${String(day)}`)
  }
  if (new Set(weekend).size >= 7) throw new RangeError('The weekend cannot cover every day of the week')
}

function isBusinessDayUnchecked(date: IsoDate, calendar: BusinessCalendar): boolean {
  const weekend = calendar.weekend ?? DEFAULT_WEEKEND
  const weekday = parseIsoDate(date).getUTCDay() as Weekday
  if (weekend.includes(weekday)) return false
  return !(calendar.holidays ?? []).includes(date)
}

export function isBusinessDay(date: IsoDate, calendar: BusinessCalendar = {}): boolean {
  checkCalendar(calendar)
  return isBusinessDayUnchecked(date, calendar)
}

/**
 * The date `days` business days after `start`. Counting begins the day after
 * `start`, so one business day after a Friday is the Monday. Zero returns
 * `start` unchanged, even when it is not a business day.
 */
export function addBusinessDays(start: IsoDate, days: number, calendar: BusinessCalendar = {}): IsoDate {
  if (!Number.isInteger(days) || days < 0) throw new RangeError(`Business days must be a whole number of zero or more: ${days}`)
  checkCalendar(calendar)
  let current = start
  parseIsoDate(current)
  let remaining = days
  while (remaining > 0) {
    current = addDays(current, 1)
    if (isBusinessDayUnchecked(current, calendar)) remaining -= 1
  }
  return current
}

/** The number of business days after `start`, up to and including `end`. */
export function businessDaysBetween(start: IsoDate, end: IsoDate, calendar: BusinessCalendar = {}): number {
  checkCalendar(calendar)
  const last = parseIsoDate(end).getTime()
  let current = start
  let count = 0
  while (parseIsoDate(current).getTime() < last) {
    current = addDays(current, 1)
    if (isBusinessDayUnchecked(current, calendar)) count += 1
  }
  return count
}
