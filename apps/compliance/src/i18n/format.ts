/**
 * Numbers, money and dates, formatted in one place. Western digits, always
 * (`nu-latn`), and the Dubai time zone, so the server and the browser agree.
 */
const LOCALE_TAG = 'en-AE-u-nu-latn'
export const TIME_ZONE = 'Asia/Dubai'

const numberFormat = new Intl.NumberFormat(LOCALE_TAG, { maximumFractionDigits: 2 })
const dateFormat = new Intl.DateTimeFormat(LOCALE_TAG, { day: 'numeric', month: 'long', year: 'numeric', timeZone: TIME_ZONE })
const dateTimeFormat = new Intl.DateTimeFormat(LOCALE_TAG, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TIME_ZONE })
/* A date with no time ("2026-12-16") is a calendar day, not an instant: format it in UTC so it never shifts. */
const dayFormat = new Intl.DateTimeFormat(LOCALE_TAG, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
/* The short forms, for table cells only (brief 6.7 dense tables, read on a 390 screen): the month as a word, never a number, so "1 Dec 2026" cannot be read as a month-first date. */
const shortDateFormat = new Intl.DateTimeFormat(LOCALE_TAG, { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIME_ZONE })
const shortDayFormat = new Intl.DateTimeFormat(LOCALE_TAG, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const shortDateTimeFormat = new Intl.DateTimeFormat(LOCALE_TAG, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TIME_ZONE })

/** "1,790,000" */
export function formatNumber(value: number): string {
  return numberFormat.format(value)
}

/** The amount alone, for the `common.money.aed` message: "1,790,000". Null means the price is not set. */
export function formatAmount(value: number | null): string | null {
  return value === null ? null : numberFormat.format(value)
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/** "16 December 2026". Accepts an ISO day or a full timestamp. */
export function formatDate(value: string | Date): string {
  if (typeof value === 'string' && ISO_DAY.test(value)) return dayFormat.format(new Date(`${value}T00:00:00.000Z`))
  return dateFormat.format(typeof value === 'string' ? new Date(value) : value)
}

/** "16 Dec 2026", for a table cell. Accepts an ISO day or a full timestamp. */
export function formatShortDate(value: string | Date): string {
  if (typeof value === 'string' && ISO_DAY.test(value)) return shortDayFormat.format(new Date(`${value}T00:00:00.000Z`))
  return shortDateFormat.format(typeof value === 'string' ? new Date(value) : value)
}

/** "9 Dec 2026, 10:00", for a table cell. */
export function formatShortDateTime(value: string | Date): string {
  return shortDateTimeFormat.format(typeof value === 'string' ? new Date(value) : value)
}

/** "9 December 2026 at 10:00" */
export function formatDateTime(value: string | Date): string {
  return dateTimeFormat.format(typeof value === 'string' ? new Date(value) : value)
}

/** The two values a plural message needs: `count` picks the form, `n` is what is printed. */
export function plural(count: number): { count: number; n: string } {
  return { count, n: formatNumber(count) }
}
