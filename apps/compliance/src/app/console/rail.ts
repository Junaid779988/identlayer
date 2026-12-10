import { cache } from 'react'
import type { ConsoleRailKind } from '@/config/nav'
import { consoleRailKindFor } from '@/server/access'
import { getPageContext } from '@/server/context'
import { requireRole } from '@/server/session'
import { inDealerWorkspace } from '@/server/usecases'

/**
 * Whether the organisation in hand works in the dealer workspace, so every
 * console page is drawn with the dealer officer rail (dealer pass). Read from
 * the session's sector first, as homePathFor does; only a session that does
 * not know it asks the store. Anyone not let in gets no rail at all
 * (SurfaceFrame's gate), so the answer there does not matter. Shared by the
 * console layout and the match review, which follows a dealer file's return
 * path and draws the dealer colour only for a dealer (review of the dealer
 * pass). Read once per request.
 */
export const consoleRailKind = cache(async (): Promise<ConsoleRailKind> => {
  const gate = await requireRole('console')
  if (!gate.ok) return 'brokerage'
  const known = consoleRailKindFor(gate.user)
  if (known !== null) return known
  try {
    const page = await getPageContext('console')
    if (page === null) return 'brokerage'
    return (await inDealerWorkspace(page.ctx)) ? 'dealer' : 'brokerage'
  } catch {
    /* A refusal here (emergency access) is the page's to show, under console/error.tsx, not the layout's. */
    return 'brokerage'
  }
})
