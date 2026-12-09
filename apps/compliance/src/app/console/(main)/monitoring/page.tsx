import { consoleScope } from '@/app/console/scope'
import { MonitoringScreen } from '@/components/console/screens/MonitoringScreen'
import { getPageContext } from '@/server/context'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function MonitoringPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  return MonitoringScreen({ scope })
}
