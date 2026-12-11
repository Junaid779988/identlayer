import { consoleScope } from '@/app/console/scope'
import { AuditScreen, type AuditSearch } from '@/components/console/screens/AuditScreen'
import { getPageContext } from '@/server/context'
import { sectorPage } from '@/app/console/rail'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function AuditPage({ searchParams }: { searchParams: Promise<AuditSearch> }) {
  await sectorPage('/console/audit')
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  return AuditScreen({ scope, searchParams: await searchParams })
}
