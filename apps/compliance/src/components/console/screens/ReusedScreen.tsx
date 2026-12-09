import { PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { ReusedIdentities } from '@/components/reuse/ReusedIdentities'
import { plural } from '@/i18n/format'
import { reusedIdentitiesForOfficer } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'

/** Identities this brokerage received through a share (M10). Reuse covers identity only: the officer screens, assesses and decides here. */
export async function ReusedScreen({ scope }: { scope: ConsoleScope }) {
  const view = await reusedIdentitiesForOfficer(scope.ctx)
  const t = await getTranslations('reuse')
  const ct = await getTranslations('console')
  const c = await getTranslations('common')
  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <PageHeader title={t('officer.title')} subtitle={t('officer.subtitle', plural(view.items.length))} />
      </div>
      <ReusedIdentities
        view={view}
        t={t}
        ct={ct}
        c={c}
        decisionHref={(dealId) => `${scope.base}/decisions/${encodeURIComponent(dealId)}`}
        screenAction={(partyId) => scope.actions.screenReusedParty.bind(null, partyId)}
        assessAction={(partyId, dealId) => scope.actions.assessReusedParty.bind(null, partyId, dealId)}
      />
    </div>
  )
}
