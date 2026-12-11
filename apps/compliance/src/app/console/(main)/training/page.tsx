import { consoleScope } from '@/app/console/scope'
import { TrainingScreen } from '@/components/console/screens/TrainingScreen'
import { getPageContext } from '@/server/context'
import { sectorPage } from '@/app/console/rail'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function TrainingPage() {
  await sectorPage('/console/training')
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  return TrainingScreen({ scope })
}
