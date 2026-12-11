import { ReportsScreen } from '@/components/console/screens/ReportsScreen'
import { getPageContext } from '@/server/context'
import { consoleScope } from '@/app/console/scope'
import { sectorPage } from '@/app/console/rail'

export default async function ReportsPage() {
  await sectorPage('/console/reports')
  const page = await getPageContext('console')
  if (page === null) return null
  return ReportsScreen({ scope: await consoleScope(page.ctx) })
}
