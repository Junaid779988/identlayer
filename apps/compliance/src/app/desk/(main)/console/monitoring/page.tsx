import { openDeskConsole } from '@/app/desk/console/parts'
import { MonitoringScreen } from '@/components/console/screens/MonitoringScreen'
import { getPageContext } from '@/server/context'
import { deskClientInSession } from '@/server/desk-session'

export const dynamic = 'force-dynamic'

/** The same screen as the console's, for the client in the session, open to its named officer or approved deputy only. */
export default async function DeskMonitoringPage() {
  const page = await getPageContext('desk', await deskClientInSession())
  if (page === null) return null
  const open = await openDeskConsole(page.ctx, '/desk/console/monitoring')
  if (open.scope === null) return open.unavailable
  const scope = open.scope
  return MonitoringScreen({ scope })
}
