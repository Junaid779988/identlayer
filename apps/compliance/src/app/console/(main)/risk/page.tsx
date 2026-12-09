import { consoleScope } from '@/app/console/scope'
import { RiskScreen } from '@/components/console/screens/RiskScreen'
import { getPageContext } from '@/server/context'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function RiskPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  return RiskScreen({ scope })
}
