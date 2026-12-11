/**
 * The managed service desk: how the cross-client queue is ordered and how a
 * client's service is summarised. Pure functions: no clock is read, no store
 * is touched. The caller passes "today" and the items.
 *
 * Deadlines here are the ones the sector pack gives (see the app's
 * DeadlineView). This module never makes one up: an item without a confirmed
 * deadline stays `not_confirmed` and is ordered after every dated item.
 *
 * The service level target is our own service promise to a managed client,
 * set by the owner in config. It is not a regulatory rule and carries no
 * source. Until the owner sets one it is null and shows as "not set".
 */
import { businessDaysBetween, type BusinessCalendar } from '../engine/businessDays'
import { dubaiDateOfInstant } from './dubai-date'

export type DeskDeadline =
  | { kind: 'due'; dueOn: string; businessDaysRemaining: number }
  | { kind: 'without_delay' }
  | { kind: 'not_confirmed' }
  | { kind: 'none' }

export interface DeskOrderable {
  deadline: DeskDeadline
  /** When the item came to exist, as an ISO time. */
  since: string
  /** A stable tie-breaker, for example the client and the item id. */
  key: string
}

const DEADLINE_ORDER: Record<DeskDeadline['kind'], number> = { without_delay: 0, due: 1, not_confirmed: 2, none: 3 }

/**
 * Most urgent first: items to deal with without delay, then dated items by
 * their due date, then items whose deadline is not confirmed, then items with
 * none. Within a group, oldest first, then by key, so the order is stable.
 */
export function compareDeskItems(a: DeskOrderable, b: DeskOrderable): number {
  const byKind = DEADLINE_ORDER[a.deadline.kind] - DEADLINE_ORDER[b.deadline.kind]
  if (byKind !== 0) return byKind
  if (a.deadline.kind === 'due' && b.deadline.kind === 'due' && a.deadline.dueOn !== b.deadline.dueOn) return a.deadline.dueOn < b.deadline.dueOn ? -1 : 1
  if (a.since !== b.since) return a.since < b.since ? -1 : 1
  if (a.key !== b.key) return a.key < b.key ? -1 : 1
  return 0
}

/** A sorted copy. The input is not changed. */
export function orderDeskItems<T extends DeskOrderable>(items: readonly T[]): T[] {
  return [...items].sort(compareDeskItems)
}

/** Past its due date. Only a dated deadline can be overdue: "not confirmed" never is, because we do not know the date. */
export function isDeskItemOverdue(deadline: DeskDeadline): boolean {
  return deadline.kind === 'due' && deadline.businessDaysRemaining < 0
}

/** Must be dealt with now: without delay, due today, or overdue. */
export function isDeskItemUrgent(deadline: DeskDeadline): boolean {
  return deadline.kind === 'without_delay' || (deadline.kind === 'due' && deadline.businessDaysRemaining <= 0)
}

/** The owner's service promise for one client: every open item handled within this many business days of arriving. */
export interface DeskServiceTarget {
  openItemBusinessDays: number
}

export function checkDeskServiceTarget(target: DeskServiceTarget): DeskServiceTarget {
  const days = target.openItemBusinessDays
  if (!Number.isInteger(days) || days < 1 || days > 60) throw new RangeError(`A service target is a whole number of business days from 1 to 60: ${String(days)}`)
  return target
}

export type DeskServiceTargetView =
  | { state: 'not_set' }
  | {
      state: 'set'
      openItemBusinessDays: number
      /** Open items older than the target. */
      outside: number
      /** True when no open item is older than the target. */
      met: boolean
    }

export interface DeskServiceSummary {
  open: number
  overdue: number
  urgent: number
  /** Items whose deadline the sector pack does not confirm. They are counted, never dated. */
  notConfirmed: number
  /** The newest thing that happened on the client's record, or null when nothing has. */
  lastActivityAt: string | null
  target: DeskServiceTargetView
}

/**
 * One client's service at a glance: what is open, what is overdue, when the
 * record last moved, and how the open items stand against the owner's
 * target. `today` is an ISO date (YYYY-MM-DD).
 */
export function deskServiceSummary(input: {
  items: readonly { deadline: DeskDeadline; since: string }[]
  activity: readonly string[]
  target: DeskServiceTarget | null
  today: string
  calendar?: BusinessCalendar
}): DeskServiceSummary {
  const { items, today } = input
  const lastActivityAt = input.activity.reduce<string | null>((latest, at) => (latest === null || at > latest ? at : latest), null)
  let target: DeskServiceTargetView = { state: 'not_set' }
  if (input.target !== null) {
    const days = checkDeskServiceTarget(input.target).openItemBusinessDays
    const outside = items.filter((item) => {
      const arrived = dubaiDateOfInstant(item.since)
      return arrived < today && businessDaysBetween(arrived, today, input.calendar) > days
    }).length
    target = { state: 'set', openItemBusinessDays: days, outside, met: outside === 0 }
  }
  return {
    open: items.length,
    overdue: items.filter((item) => isDeskItemOverdue(item.deadline)).length,
    urgent: items.filter((item) => isDeskItemUrgent(item.deadline)).length,
    notConfirmed: items.filter((item) => item.deadline.kind === 'not_confirmed').length,
    lastActivityAt,
    target,
  }
}

/**
 * Where a desk officer may go once a client is open. The desk keeps the
 * client in the session, not in the address, so a path names only the
 * screen. Anything else is refused and the officer lands on the client's
 * console home.
 */
/* A match review may carry where it was opened from, as `?from=` with one of the desk's own two lists (desk pass, 11 December 2026): the cross-client queue or the client console's home, percent-encoded as encodeURIComponent writes them. The review checks it again (the app's config/return-paths.ts). */
/* Stale pass (11 December 2026): a party page too, with only its `#risk` anchor, where a stale rating's queue item opens (the app's deskConsoleHref); before, /desk/queue sent that item to the console home. */
const DESK_CONSOLE_PATH = /^\/desk\/console(?:\/parties\/[A-Za-z0-9_-]{1,120}(?:#risk)?|\/(?:decisions|reports)\/[A-Za-z0-9_-]{1,120}|\/matches\/[A-Za-z0-9_-]{1,120}\/[A-Za-z0-9_.:%-]{1,200}(?:\?from=%2Fdesk%2F(?:queue|console))?)?$/

export function safeDeskConsolePath(path: unknown): string {
  return typeof path === 'string' && DESK_CONSOLE_PATH.test(path) && !path.includes('..') ? path : '/desk/console'
}
