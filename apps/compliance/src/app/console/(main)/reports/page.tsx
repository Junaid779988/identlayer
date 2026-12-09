import { ReportsScreen } from '@/components/console/screens/ReportsScreen'
import { getPageContext } from '@/server/context'
import { consoleScope } from '@/app/console/scope'

export default async function ReportsPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  return ReportsScreen({ scope: await consoleScope(page.ctx) })
}
