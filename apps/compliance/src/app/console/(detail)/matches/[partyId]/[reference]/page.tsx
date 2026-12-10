import { notFound } from 'next/navigation'
import { consoleScope } from '@/app/console/scope'
import { MatchScreen } from '@/components/console/screens/MatchScreen'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { getPageContext } from '@/server/context'
import { consoleRailKind } from '@/app/console/rail'

/** The body is shared with the desk's client console: see src/components/console/screens. */
export default async function MatchReviewPage({ params, searchParams }: { params: Promise<{ partyId: string; reference: string }>; searchParams: Promise<{ from?: string | string[] }> }) {
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  /* A dealer file's return path and the dealer colour are for a dealer organisation only: no brokerage officer came from a dealer file (review of the dealer pass). */
  const dealer = (await consoleRailKind()) === 'dealer'
  const render = await MatchScreen({ scope, params: await params, from: dealer ? (await searchParams).from : undefined, recordSector: dealer ? 'saffron' : 'lagoon' })
  if (render === null) notFound()
  return <RecordSuspense>{render}</RecordSuspense>
}
