import { PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { DeskBackLink } from '@/components/desk/parts'
import { NewDealForm } from '@/components/workspace/NewDealForm'
import { newDealWords } from '@/components/workspace/newDealWords'
import { getPageContext } from '@/server/context'
import { deskClientInSession } from '@/server/desk-session'
import { openDeskConsole } from '@/app/desk/console/parts'
import { deskCheckNewDealStepAction, deskCreateDealAction } from '@/app/desk/console/actions'

export const dynamic = 'force-dynamic'

/**
 * "New deal" for the client in hand (brief 5: our managed officer creates
 * deals and sends links for an assigned client). The workspace's wizard and
 * its server checks, posting to the desk's actions, which run in the client
 * in the session through deskStartDeal and deskCheckNewDealStep: open to the
 * client's named officer or approved deputy, like the rest of the client
 * console. The new deal opens on the client console's deal page, where its
 * parties are sent their links.
 */
export default async function DeskNewDealPage() {
  const page = await getPageContext('desk', await deskClientInSession())
  if (page === null) return null
  const open = await openDeskConsole(page.ctx, '/desk/console/deals/new')
  if (open.scope === null) return open.unavailable
  const t = await getTranslations('desk')
  const w = await getTranslations('workspace')
  const words = await newDealWords()
  return (
    <div className="flex flex-col gap-16" data-testid="desk-new-deal">
      <div className="flex flex-col gap-6">
        {open.scope.banner}
        <div className="flex flex-col gap-4">
          <DeskBackLink href="/desk/console">{t('console.home')}</DeskBackLink>
          <PageHeader title={t('console.newDealTitle', { name: open.client.name })} subtitle={w('dealNew.subtitle')} />
        </div>
      </div>
      <NewDealForm words={words} action={deskCreateDealAction} checkStep={deskCheckNewDealStepAction} dealHrefBase="/desk/console/decisions" />
    </div>
  )
}
