import { consoleScope } from '@/app/console/scope'
import { ReusedScreen } from '@/components/console/screens/ReusedScreen'
import { getPageContext } from '@/server/context'
import { sectorPage } from '@/app/console/rail'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export const dynamic = 'force-dynamic'

export default async function ReusedIdentitiesPage() {
  await sectorPage('/console/reused')
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  return ReusedScreen({ scope })
}
