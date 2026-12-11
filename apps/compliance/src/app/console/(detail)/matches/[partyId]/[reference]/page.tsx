import { notFound } from 'next/navigation'
import { consoleScope } from '@/app/console/scope'
import { MatchScreen } from '@/components/console/screens/MatchScreen'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { getPageContext } from '@/server/context'
import { sectorPage } from '@/app/console/rail'

/** The body is shared with the desk's client console: see src/components/console/screens. Shared by every sector (config/console-sector.ts). */
export default async function MatchReviewPage({ params, searchParams }: { params: Promise<{ partyId: string; reference: string }>; searchParams: Promise<{ from?: string | string[] }> }) {
  await sectorPage('/console/matches/[partyId]/[reference]')
  const page = await getPageContext('console')
  if (page === null) return null
  const scope = await consoleScope(page.ctx)
  /* MatchScreen follows `from` only when it is on the allowlist for this base and, for a dealer file, only for a dealer organisation (config/return-paths.ts). */
  const render = await MatchScreen({ scope, params: await params, from: (await searchParams).from })
  if (render === null) notFound()
  return <RecordSuspense>{render}</RecordSuspense>
}
