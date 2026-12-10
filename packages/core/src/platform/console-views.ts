/**
 * The console home's views (brief 7.1: "Cleared this week", and the queue's
 * "Today", "This week" and "Waiting on client"). Pure functions; the
 * definitions are ours, since the brief names the views and nothing more.
 * Each is stated here, in docs/APP_GUIDE.md and on the page, and pinned by
 * console-views.test.ts.
 *
 * The week is the calendar week in Dubai time (UTC+4, no daylight saving),
 * Monday 00:00 to Sunday 24:00. Monday is its first day because the UAE's
 * working week runs Monday to Friday (the engine's DEFAULT_WEEKEND, Saturday
 * and Sunday, ../engine/businessDays.ts). Dates are ISO dates (YYYY-MM-DD).
 *
 *  - Today: an item whose deadline is "without delay", or due today (in
 *    Dubai) or already past (no business days left). Items with no deadline,
 *    or a deadline shown as not confirmed, are never in Today: no date is
 *    invented for them. A date that rests on an unconfirmed rule is in it.
 *  - This week: everything in Today, and every item due on or before the
 *    Sunday that ends this week.
 *  - Waiting on client: a buyer or seller on an open deal who was sent their
 *    link and has not sent their steps (status `invited` or `in_progress`).
 *    The officer can do nothing on these until the person sends; they are
 *    not queue items and never count towards "need you".
 *  - Cleared this week: deals whose latest decision is to proceed (or to
 *    proceed after enhanced checks), recorded this week. A deal cleared and
 *    then put on hold or declined is not counted; a deal decided twice
 *    counts once.
 *
 * Open questions 168 (the week), 169 (cleared) and 170 (waiting on client).
 */
import { addDays, parseIsoDate } from '../engine/businessDays'
import { dubaiDate, dubaiPartOfDay, dubaiStartOf, type DubaiPartOfDay } from './dubai-date'
import type { IsoDate } from '../engine/types'

/** The queue views of the console home, in the order the page shows them. */
export const CONSOLE_QUEUE_VIEWS = ['today', 'this_week', 'waiting_on_client'] as const
export type ConsoleQueueView = (typeof CONSOLE_QUEUE_VIEWS)[number]

/** The date in Dubai at `now` (the core `dubaiDate`, ./dubai-date.ts). */
export function dubaiDateOf(now: Date): IsoDate {
  return dubaiDate(now)
}

export interface ConsoleWeek {
  /** Monday of this week, in Dubai. */
  monday: IsoDate
  /** Sunday that ends this week, in Dubai. */
  sunday: IsoDate
  /** Monday 00:00 in Dubai, as an instant. */
  start: Date
}

/** The calendar week (Monday to Sunday, Dubai time) that holds `now`. */
export function consoleWeek(now: Date): ConsoleWeek {
  const today = dubaiDateOf(now)
  const weekday = parseIsoDate(today).getUTCDay()
  const monday = addDays(today, -((weekday + 6) % 7))
  return { monday, sunday: addDays(monday, 6), start: dubaiStartOf(monday) }
}

/** The part of a deadline the views read (the app's DeadlineView). */
export type ViewDeadline =
  | { kind: 'due'; dueOn: IsoDate; businessDaysRemaining: number }
  | { kind: 'without_delay' }
  | { kind: 'not_confirmed' }
  | { kind: 'none' }

/**
 * Today: without delay, or due today or earlier. "Today" is the date in Dubai
 * at `now`, as the week is: a deadline view built from the server's UTC date
 * still counts a business day left between 00:00 and 04:00 in Dubai, so the
 * due date is compared with Dubai's date as well (review, 10 December 2026).
 */
export function dueToday(deadline: ViewDeadline, now: Date): boolean {
  if (deadline.kind === 'without_delay') return true
  return deadline.kind === 'due' && (deadline.businessDaysRemaining <= 0 || deadline.dueOn <= dubaiDateOf(now))
}

/** This week: Today, or due on or before the Sunday that ends the week of `now`. */
export function dueThisWeek(deadline: ViewDeadline, now: Date): boolean {
  if (dueToday(deadline, now)) return true
  return deadline.kind === 'due' && deadline.dueOn <= consoleWeek(now).sunday
}

/** Party statuses that mean the person has their link and has not sent their steps. */
export const WAITING_ON_CLIENT_STATUSES: readonly string[] = ['invited', 'in_progress']

/** Deal statuses a deal is open under, as the officer reads them. */
export const OPEN_DEAL_STATUSES: readonly string[] = ['open', 'on_hold']

/** True for a party on an open deal who still has to send their steps. */
export function waitingOnClient(partyStatus: string, dealStatus: string): boolean {
  return WAITING_ON_CLIENT_STATUSES.includes(partyStatus) && OPEN_DEAL_STATUSES.includes(dealStatus)
}

const PROCEED: readonly string[] = ['proceed', 'proceed_after_enhanced_checks']

/**
 * Cleared this week: deals whose latest decision is to proceed and was
 * recorded in this week (from Monday 00:00 Dubai time up to `now`). The
 * latest decision of a deal is the one written last; among decisions written
 * at the same moment, the later in the list.
 */
export function clearedThisWeek(decisions: ReadonlyArray<{ subjectType: string; subjectId: string; decision: string; createdAt: string }>, now: Date): number {
  const latest = new Map<string, { decision: string; createdAt: string }>()
  for (const row of decisions) {
    if (row.subjectType !== 'deal') continue
    const seen = latest.get(row.subjectId)
    if (seen === undefined || row.createdAt >= seen.createdAt) latest.set(row.subjectId, row)
  }
  const from = consoleWeek(now).start.getTime()
  let count = 0
  for (const row of latest.values()) {
    const at = Date.parse(row.createdAt)
    if (PROCEED.includes(row.decision) && at >= from && at <= now.getTime()) count += 1
  }
  return count
}

/**
 * The console home's greeting (brief 7.1, "Good morning, Sara"): the part of
 * the day on a wall clock in Dubai (dubaiPartOfDay, ./dubai-date.ts, our own
 * convention), and the name of the person reading. A name that is blank after
 * trimming is not shown, so the greeting never ends in a comma. The console
 * home and the desk's client console home both read it from here.
 */
export interface ConsoleGreeting {
  part: DubaiPartOfDay
  name: string | null
}

export function consoleGreeting(now: Date, displayName: string | null): ConsoleGreeting {
  const name = displayName === null ? '' : displayName.trim()
  return { part: dubaiPartOfDay(now), name: name === '' ? null : name }
}

/**
 * "Reports ready" (brief 7.1, the third summary card): its figure counts the
 * reports in the queue that are ready to file; drafts are counted apart and
 * named under the figure. Filed reports are not queue items. The console home
 * and the desk's client console home both count with this.
 */
export interface ReportsReadyCount {
  ready: number
  drafts: number
}

export function reportsReady(queue: ReadonlyArray<{ kind: string; reportStatus?: string | null }>): ReportsReadyCount {
  let ready = 0
  let drafts = 0
  for (const item of queue) {
    if (item.kind !== 'report') continue
    if (item.reportStatus === 'ready') ready += 1
    else if (item.reportStatus === 'draft') drafts += 1
  }
  return { ready, drafts }
}
