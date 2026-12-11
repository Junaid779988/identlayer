import { notFound } from 'next/navigation'
import { consoleScope } from '@/app/console/scope'
import { PolicyScreen } from '@/components/console/screens/PolicyScreen'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { getPageContext } from '@/server/context'
import { sectorPage } from '@/app/console/rail'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function PolicyTopicPage({ params }: { params: Promise<{ topic: string }> }) {
  await sectorPage('/console/policies/[topic]', await params)
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  const render = await PolicyScreen({ scope, params: await params })
  if (render === null) notFound()
  return <RecordSuspense>{render}</RecordSuspense>
}
