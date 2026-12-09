import { DecisionsScreen } from '@/components/console/screens/DecisionsScreen'
import { getPageContext } from '@/server/context'
import { consoleScope } from '@/app/console/scope'

export default async function DecisionsPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  return DecisionsScreen({ scope: await consoleScope(page.ctx) })
}
