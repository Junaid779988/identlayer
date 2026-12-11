import { consoleScope } from '@/app/console/scope'
import { PartiesScreen } from '@/components/console/screens/PartiesScreen'
import { getPageContext } from '@/server/context'
import { sectorPage } from '@/app/console/rail'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function PartiesPage() {
  await sectorPage('/console/parties')
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  return PartiesScreen({ scope })
}
