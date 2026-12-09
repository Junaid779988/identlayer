import { consoleScope } from '@/app/console/scope'
import { TrainingScreen } from '@/components/console/screens/TrainingScreen'
import { getPageContext } from '@/server/context'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function TrainingPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  return TrainingScreen({ scope })
}
