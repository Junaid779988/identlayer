import { MatchesScreen } from '@/components/console/screens/MatchesScreen'
import { getPageContext } from '@/server/context'
import { consoleScope } from '@/app/console/scope'
import { sectorPage } from '@/app/console/rail'

export default async function MatchesPage() {
  await sectorPage('/console/matches')
  const page = await getPageContext('console')
  if (page === null) return null
  return MatchesScreen({ scope: await consoleScope(page.ctx) })
}
