import { notFound } from 'next/navigation'
import { consoleScope } from '@/app/console/scope'
import { PartyScreen } from '@/components/console/screens/PartyScreen'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { getPageContext } from '@/server/context'
import { sectorPage } from '@/app/console/rail'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function PartyPage({ params }: { params: Promise<{ id: string }> }) {
  await sectorPage('/console/parties/[id]', await params)
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  const render = await PartyScreen({ scope, params: await params })
  if (render === null) notFound()
  return <RecordSuspense>{render}</RecordSuspense>
}
