import { consoleScope } from '@/app/console/scope'
import { ReusedScreen } from '@/components/console/screens/ReusedScreen'
import { getPageContext } from '@/server/context'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export const dynamic = 'force-dynamic'

export default async function ReusedIdentitiesPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  return ReusedScreen({ scope })
}
