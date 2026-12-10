import { CONSOLE_VIEW_COOKIE, dealViewFor, type DealView } from '@identlayer/core'
import { cookies } from 'next/headers'
import type { Ctx } from '@/server/usecases'
import { setConsoleViewAction } from '@/components/console/view-actions'

/**
 * The view this person chose last, read from the same cookie as the console
 * (core workspace-settings.ts), so the desk's queues open the way the person
 * left any console list. Row cards until they choose the table.
 */
export async function deskViewFor(ctx: Ctx): Promise<DealView> {
  if (ctx.caller.kind !== 'user') return 'cards'
  return dealViewFor((await cookies()).get(CONSOLE_VIEW_COOKIE)?.value, ctx.caller.userId)
}

/** The save action bound to the desk, so the desk's gate runs before the choice is kept. */
export const saveDeskView: (view: DealView) => Promise<{ ok: boolean }> = setConsoleViewAction.bind(null, 'desk')
