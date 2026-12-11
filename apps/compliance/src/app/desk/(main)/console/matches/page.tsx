import { openDeskConsole } from '@/app/desk/console/parts'
import { MatchesScreen } from '@/components/console/screens/MatchesScreen'
import { getPageContext } from '@/server/context'
import { deskClientInSession } from '@/server/desk-session'

export const dynamic = 'force-dynamic'

/** The same screen as the console's, for the client in the session, open to its named officer or approved deputy only. */
export default async function DeskMatchesPage() {
  const page = await getPageContext('desk', await deskClientInSession())
  if (page === null) return null
  const open = await openDeskConsole(page.ctx, '/desk/console/matches')
  if (open.scope === null) return open.unavailable
  return MatchesScreen({ scope: open.scope })
}
