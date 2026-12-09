import { MatchesScreen } from '@/components/console/screens/MatchesScreen'
import { getPageContext } from '@/server/context'
import { consoleScope } from '@/app/console/scope'

export default async function MatchesPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  return MatchesScreen({ scope: await consoleScope(page.ctx) })
}
