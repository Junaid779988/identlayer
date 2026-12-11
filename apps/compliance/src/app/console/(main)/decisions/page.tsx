import { DecisionsScreen } from '@/components/console/screens/DecisionsScreen'
import { getPageContext } from '@/server/context'
import { consoleScope } from '@/app/console/scope'
import { sectorPage } from '@/app/console/rail'

export default async function DecisionsPage() {
  await sectorPage('/console/decisions')
  const page = await getPageContext('console')
  if (page === null) return null
  return DecisionsScreen({ scope: await consoleScope(page.ctx) })
}
