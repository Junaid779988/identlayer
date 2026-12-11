import { cache } from 'react'
import { redirect } from 'next/navigation'
import { consoleSectorFor, sectorRouteFor, type ConsoleRoute, type ConsoleSector } from '@/config/console-sector'
import type { ConsoleRailKind } from '@/config/nav'
import { consoleRailKindFor } from '@/server/access'
import { getPageContext } from '@/server/context'
import { requireRole } from '@/server/session'
import { organisation } from '@/server/usecases'

/**
 * The console the organisation in hand gets, by its sector pack (dealer pass;
 * sector pass): the rail, the nouns, the colour and which console pages send
 * its officer to their sector's own page (config/console-sector.ts). Read from
 * the session's sector first, as homePathFor does; only a session that does
 * not know it asks the store. Anyone not let in gets no rail at all
 * (SurfaceFrame's gate), so the answer there does not matter. Read once per
 * request, shared by the console layout and every console page.
 */
export const consoleSector = cache(async (): Promise<ConsoleSector> => {
  const gate = await requireRole('console')
  if (!gate.ok) return consoleSectorFor(null, '')
  if (consoleRailKindFor(gate.user) !== null) return consoleSectorFor(gate.user.sectorPackId, gate.user.orgId)
  try {
    const page = await getPageContext('console')
    if (page === null) return consoleSectorFor(null, '')
    const org = await organisation(page.ctx)
    return consoleSectorFor(org.sectorPackIds[0], org.id)
  } catch {
    /* A refusal here (emergency access) is the page's to show, under console/error.tsx, not the layout's. */
    return consoleSectorFor(null, '')
  }
})

export const consoleRailKind = async (): Promise<ConsoleRailKind> => (await consoleSector()).kind

/**
 * Called first on every console page: sends a dealer or provider officer to
 * their sector's own page where config/console-sector.ts CONSOLE_ROUTES says
 * so, and does nothing for a brokerage or on a page shared by every sector.
 */
export async function sectorPage(route: ConsoleRoute, params: Readonly<Record<string, string>> = {}): Promise<ConsoleSector> {
  const sector = await consoleSector()
  const target = sectorRouteFor(route, sector.kind, params)
  if (target !== null) redirect(target)
  return sector
}
