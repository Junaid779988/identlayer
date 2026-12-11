import { notFound } from 'next/navigation'
import { consoleScope } from '@/app/console/scope'
import { ReportScreen } from '@/components/console/screens/ReportScreen'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { getPageContext } from '@/server/context'
import { sectorPage } from '@/app/console/rail'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  await sectorPage('/console/reports/[id]', await params)
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  const render = await ReportScreen({ scope, params: await params })
  if (render === null) notFound()
  return <RecordSuspense>{render}</RecordSuspense>
}
