import { PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { ReusedIdentities } from '@/components/reuse/ReusedIdentities'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { reusedIdentitiesForOfficer } from '@/server/usecases'
import { assessReusedPartyAction, screenReusedPartyAction } from './actions'

export const dynamic = 'force-dynamic'

/** Identities this brokerage received through a share (M10). Reuse covers identity only: the officer screens, assesses and decides here. */
export default async function ReusedIdentitiesPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  const view = await reusedIdentitiesForOfficer(page.ctx)
  const t = await getTranslations('reuse')
  const ct = await getTranslations('console')
  const c = await getTranslations('common')
  return (
    <div className="flex flex-col gap-12">
      <PageHeader title={t('officer.title')} subtitle={t('officer.subtitle', plural(view.items.length))} />
      <ReusedIdentities
        view={view}
        t={t}
        ct={ct}
        c={c}
        decisionHref={(dealId) => `/console/decisions/${encodeURIComponent(dealId)}`}
        screenAction={(partyId) => screenReusedPartyAction.bind(null, partyId)}
        assessAction={(partyId, dealId) => assessReusedPartyAction.bind(null, partyId, dealId)}
      />
    </div>
  )
}
