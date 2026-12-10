import { CONSOLE_VIEW_COOKIE, dealViewFor, type DealView } from '@identlayer/core'
import { cookies } from 'next/headers'
import type { DeadlineView } from '@/server/usecases'
import type { ConsoleT } from './parts'
import type { ConsoleScope } from './scope'
import type { ConsoleTableWords } from './DenseMode'
import { setConsoleViewAction } from './view-actions'

/** The view this person chose last on the console's lists: row cards until they choose the dense table. */
export async function consoleViewFor(scope: ConsoleScope): Promise<DealView> {
  const caller = scope.ctx.caller
  if (caller.kind !== 'user') return 'cards'
  return dealViewFor((await cookies()).get(CONSOLE_VIEW_COOKIE)?.value, caller.userId)
}

/** The save action, bound to the surface the screen is on, so the right gate runs. */
export function saveConsoleView(scope: ConsoleScope): (view: DealView) => Promise<{ ok: boolean }> {
  return setConsoleViewAction.bind(null, scope.surface)
}

export function tableWords(t: ConsoleT, caption: string): ConsoleTableWords {
  return { caption, sort: t('dense.sort'), sortedAscending: t('dense.sortedAscending'), sortedDescending: t('dense.sortedDescending') }
}

/**
 * How a deadline sorts in the dense table, most urgent first: "without delay",
 * then by business days left (overdue first), then "not confirmed", then none.
 * The same order as the queue (queueForOfficer).
 */
export function deadlineSort(deadline: DeadlineView): number {
  switch (deadline.kind) {
    case 'without_delay':
      return -1_000_000
    case 'due':
      return deadline.businessDaysRemaining
    case 'not_confirmed':
      return 1_000_000
    case 'none':
      return 2_000_000
  }
}
