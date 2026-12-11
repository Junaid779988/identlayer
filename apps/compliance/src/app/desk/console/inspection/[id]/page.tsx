import { notFound } from 'next/navigation'
import { openDeskConsole } from '@/app/desk/console/parts'
import { InspectionPackScreen } from '@/components/console/screens/InspectionPackScreen'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { getPageContext } from '@/server/context'
import { deskClientInSession } from '@/server/desk-session'

export const dynamic = 'force-dynamic'

/** The same screen as the console's, for the client in the session, open to its named officer or approved deputy only. */
export default async function DeskInspectionPackPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await getPageContext('desk', await deskClientInSession())
  if (page === null) return null
  const open = await openDeskConsole(page.ctx, '/desk/console/inspection/[id]')
  if (open.scope === null) return open.unavailable
  const scope = open.scope
  const render = await InspectionPackScreen({ scope, params: await params })
  if (render === null) notFound()
  return <RecordSuspense>{render}</RecordSuspense>
}
