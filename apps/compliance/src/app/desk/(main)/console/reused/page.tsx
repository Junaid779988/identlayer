import { PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { ReusedIdentities } from '@/components/reuse/ReusedIdentities'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { deskClientInSession } from '@/server/desk-session'
import { reusedIdentitiesForOfficer } from '@/server/usecases'
import { Banner, ConsoleUnavailable, consoleGate } from '@/app/desk/console/parts'
import { deskAssessReusedPartyAction, deskScreenReusedPartyAction } from './actions'

export const dynamic = 'force-dynamic'

/** Reused identities in the client console, for the client's named officer. The same screen as the console's, with the client named at the top. */
export default async function DeskReusedIdentitiesPage() {
  const page = await getPageContext('desk', await deskClientInSession())
  if (page === null) return null
  const d = await getTranslations('desk')
  const gate = await consoleGate(page.ctx)
  if (gate.state !== 'open') return <ConsoleUnavailable t={d} state={gate.state} />
  const view = await reusedIdentitiesForOfficer(page.ctx)
  const t = await getTranslations('reuse')
  const ct = await getTranslations('console')
  const c = await getTranslations('common')
  return (
    <div className="flex flex-col gap-12" data-testid="desk-reused">
      <div className="flex flex-col gap-6">
        <Banner t={d} client={gate.client} />
        <PageHeader title={t('officer.title')} subtitle={t('officer.subtitle', plural(view.items.length))} />
      </div>
      <ReusedIdentities
        view={view}
        t={t}
        ct={ct}
        c={c}
        decisionHref={(dealId) => `/desk/console/decisions/${encodeURIComponent(dealId)}`}
        screenAction={(partyId) => deskScreenReusedPartyAction.bind(null, partyId)}
        assessAction={(partyId, dealId) => deskAssessReusedPartyAction.bind(null, partyId, dealId)}
      />
    </div>
  )
}
