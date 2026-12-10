/**
 * What the console's dense tables sort by, for cells that can be empty.
 * A plain module (not 'use client', not server-only) so server screens can
 * call it. An empty cell sorts by undefined, which ConsoleTable puts after
 * every value whichever way the column is sorted (sortUndefined: 'last').
 * Review of the console pass, 10 December 2026: stand-in numbers (-1 for no
 * rating, 2,000,000 for no deadline, 1 for "None") put empty cells first one
 * way round.
 */
import type { DeadlineView } from '@/server/usecases'

const RATING_ORDER = { low: 0, medium: 1, high: 2 } as const

/** Low, medium, high; no rating is empty. */
export function ratingSort(rating: 'low' | 'medium' | 'high' | null | undefined): number | undefined {
  return rating === null || rating === undefined ? undefined : RATING_ORDER[rating]
}

/** A yes-or-nothing cell (on hold, an open report): "None" is empty. */
export function flagSort(on: boolean): number | undefined {
  return on ? 0 : undefined
}

/**
 * How a deadline sorts, most urgent first: "without delay", then by business
 * days left (overdue first), then "not confirmed". No deadline is empty. The
 * same order as the queue (queueForOfficer).
 */
export function deadlineSort(deadline: DeadlineView): number | undefined {
  switch (deadline.kind) {
    case 'without_delay':
      return -1_000_000
    case 'due':
      return deadline.businessDaysRemaining
    case 'not_confirmed':
      return 1_000_000
    case 'none':
      return undefined
  }
}
