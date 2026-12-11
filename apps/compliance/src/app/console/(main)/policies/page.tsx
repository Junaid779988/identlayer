import { consoleScope } from '@/app/console/scope'
import { PoliciesScreen } from '@/components/console/screens/PoliciesScreen'
import { getPageContext } from '@/server/context'
import { sectorPage } from '@/app/console/rail'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function PoliciesPage() {
  await sectorPage('/console/policies')
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  return PoliciesScreen({ scope })
}
