/**
 * Business dates are Dubai calendar dates. Every date the product reasons
 * about (a deadline's start, "today", "as of", a period's end, a review due)
 * is the date on a wall calendar in Dubai, never the server's UTC date. UTC
 * stays for stored instants (event `at`, `createdAt`), which are not dates.
 *
 * Source: the IANA time zone database, file `asia`, section "United Arab
 * Emirates" (https://github.com/eggert/tz/blob/main/asia):
 *
 *     Zone	Asia/Dubai	3:41:12 -	LMT	1920
 *     			4:00	-	%z
 *
 * Since 1920 the offset is 4:00 with no rules (the `-` column), so the UAE has
 * no daylight saving and a fixed UTC+4 is exact for every instant this
 * product stores. `dubai-date.test.ts` checks the fixed offset against
 * `Intl.DateTimeFormat` with the IANA zone `Asia/Dubai`.
 *
 * Review, 10 December 2026: `today(ctx)` in the app used the UTC date, so
 * between 00:00 and 04:00 in Dubai every business date was a day behind.
 */
import { formatIsoDate, parseIsoDate } from '../engine/businessDays'
import type { IsoDate } from '../engine/types'

/** The IANA zone of every business date. */
export const BUSINESS_TIME_ZONE = 'Asia/Dubai'

/** UTC+4 all year (IANA tz `asia`, Zone Asia/Dubai, `4:00 -`, since 1920). */
export const DUBAI_OFFSET_MS = 4 * 60 * 60 * 1000

/** The calendar date in Dubai at `now`, `YYYY-MM-DD`. The one source of "today". */
export function dubaiDate(now: Date): IsoDate {
  const time = now.getTime()
  if (Number.isNaN(time)) throw new RangeError('dubaiDate needs a valid instant')
  return formatIsoDate(new Date(time + DUBAI_OFFSET_MS))
}

/**
 * The Dubai date of a stored instant (an ISO timestamp such as an event's
 * `at` or a decision's `decidedAt`). A bare date (`YYYY-MM-DD`) is already a
 * business date and comes back unchanged.
 */
export function dubaiDateOfInstant(value: string): IsoDate {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  return dubaiDate(new Date(value))
}

/** The instant a Dubai calendar date starts (00:00 in Dubai). */
export function dubaiStartOf(date: IsoDate): Date {
  return new Date(parseIsoDate(date).getTime() - DUBAI_OFFSET_MS)
}

/** The part of the day a greeting names. */
export type DubaiPartOfDay = 'morning' | 'afternoon' | 'evening'

/**
 * The part of the day on a wall clock in Dubai at `now`, for the console's
 * greeting (brief 7.1, "Good morning, Sara"). Our own convention, not a rule:
 * morning from 05:00 to 11:59, afternoon from 12:00 to 16:59, evening from
 * 17:00 to 04:59. The server's own time zone never matters.
 */
export function dubaiPartOfDay(now: Date): DubaiPartOfDay {
  const time = now.getTime()
  if (Number.isNaN(time)) throw new RangeError('dubaiPartOfDay needs a valid instant')
  const hour = new Date(time + DUBAI_OFFSET_MS).getUTCHours()
  if (hour >= 5 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 17) return 'afternoon'
  return 'evening'
}
