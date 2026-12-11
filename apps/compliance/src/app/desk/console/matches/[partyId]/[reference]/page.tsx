import { notFound } from 'next/navigation'
import { openDeskConsole } from '@/app/desk/console/parts'
import { MatchScreen } from '@/components/console/screens/MatchScreen'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { getPageContext } from '@/server/context'
import { deskClientInSession } from '@/server/desk-session'

export const dynamic = 'force-dynamic'

/** The same screen as the console's, for the client in the session, open to its named officer or approved deputy only. */
export default async function DeskMatchReviewPage({ params, searchParams }: { params: Promise<{ partyId: string; reference: string }>; searchParams: Promise<{ from?: string | string[] }> }) {
  const page = await getPageContext('desk', await deskClientInSession())
  if (page === null) return null
  const open = await openDeskConsole(page.ctx, '/desk/console/matches/[partyId]/[reference]')
  if (open.scope === null) return open.unavailable
  const scope = open.scope
  const render = await MatchScreen({ scope, params: await params, from: (await searchParams).from })
  if (render === null) notFound()
  return <RecordSuspense>{render}</RecordSuspense>
}
