import { CONSOLE_VIEW_COOKIE, dealViewFor, type DealView } from '@identlayer/core'
import { getTranslations } from 'next-intl/server'
import { cookies } from 'next/headers'
import type { ReactNode } from 'react'
import type { ConsoleT } from './parts'
import type { ConsoleScope } from './scope'
import { DenseSlot, type ConsoleTableWords } from './DenseMode'
import { setConsoleViewAction } from './view-actions'

/** The view this person chose last on the console's lists: row cards until they choose the dense table. */
export async function consoleViewFor(scope: Pick<ConsoleScope, 'ctx'>): Promise<DealView> {
  const caller = scope.ctx.caller
  if (caller.kind !== 'user') return 'cards'
  return dealViewFor((await cookies()).get(CONSOLE_VIEW_COOKIE)?.value, caller.userId)
}

/** The save action, bound to the surface the screen is on, so the right gate runs. */
export function saveConsoleView(scope: Pick<ConsoleScope, 'surface'>): (view: DealView) => Promise<{ ok: boolean }> {
  return setConsoleViewAction.bind(null, scope.surface)
}

export function tableWords(t: ConsoleT, caption: string): ConsoleTableWords {
  return { caption, sort: t('dense.sort'), sortedAscending: t('dense.sortedAscending'), sortedDescending: t('dense.sortedDescending'), moreColumns: t('dense.moreColumns') }
}

/**
 * The row cards or the dense table, whichever `view` the person chose. A
 * server component: only the chosen one is rendered, so each row is sent to
 * the browser once (console pass, 10 December 2026). `view` is the screen's
 * consoleViewFor(scope); when the person switches, the page is rendered
 * again in the new view (DenseModeProvider).
 */
export async function DenseSwitch({ view, cards, table }: { view: DealView; cards: ReactNode; table: ReactNode }) {
  const t = await getTranslations('console')
  return (
    <DenseSlot shown={view} switching={t('dense.switching')}>
      {view === 'table' ? table : cards}
    </DenseSlot>
  )
}

/* Moved to ./sort-values.ts (plain module); kept here for the screens that import it from this file. */
export { deadlineSort } from './sort-values'
