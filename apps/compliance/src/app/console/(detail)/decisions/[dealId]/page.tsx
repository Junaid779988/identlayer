import { notFound } from 'next/navigation'
import { consoleScope } from '@/app/console/scope'
import { DecisionScreen } from '@/components/console/screens/DecisionScreen'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { getPageContext } from '@/server/context'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function DecisionPage({ params }: { params: Promise<{ dealId: string }> }) {
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  const render = await DecisionScreen({ scope, params: await params })
  if (render === null) notFound()
  return <RecordSuspense>{render}</RecordSuspense>
}
