import { consoleScope } from '@/app/console/scope'
import { PoliciesScreen } from '@/components/console/screens/PoliciesScreen'
import { getPageContext } from '@/server/context'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function PoliciesPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  return PoliciesScreen({ scope })
}
