import { consoleScope } from '@/app/console/scope'
import { PartiesScreen } from '@/components/console/screens/PartiesScreen'
import { getPageContext } from '@/server/context'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function PartiesPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  return PartiesScreen({ scope })
}
