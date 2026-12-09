import { consoleScope } from '@/app/console/scope'
import { InspectionScreen } from '@/components/console/screens/InspectionScreen'
import { getPageContext } from '@/server/context'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function InspectionPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  return InspectionScreen({ scope })
}
