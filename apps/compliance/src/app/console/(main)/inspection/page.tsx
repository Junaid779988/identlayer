import { consoleScope } from '@/app/console/scope'
import { InspectionScreen } from '@/components/console/screens/InspectionScreen'
import { getPageContext } from '@/server/context'
import { sectorPage } from '@/app/console/rail'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function InspectionPage() {
  await sectorPage('/console/inspection')
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  return InspectionScreen({ scope })
}
