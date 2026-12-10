import { PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { getPageContext } from '@/server/context'
import { organisationSettings } from '@/server/usecases'
import { NewDealForm } from '@/components/workspace/NewDealForm'
import { newDealWords } from '@/components/workspace/newDealWords'
import { BackLink, ReadOnlyNote } from '@/components/workspace/parts'
import { checkNewDealStepAction, createDealAction } from '../actions'

export default async function NewDealPage() {
  const page = await getPageContext('workspace')
  if (page === null) return null
  /* Read through a use-case so the page is gated like every other, and so a viewer gets the note, not the form. */
  await organisationSettings(page.ctx)
  const t = await getTranslations('workspace')
  const canWrite = page.user.role !== 'viewer'
  const words = await newDealWords()

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-4">
        <BackLink href="/app/deals">{t('dealNew.back')}</BackLink>
        <PageHeader title={t('dealNew.title')} subtitle={t('dealNew.subtitle')} />
      </div>
      {canWrite ? <NewDealForm words={words} action={createDealAction} checkStep={checkNewDealStepAction} dealHrefBase="/app/deals" /> : <ReadOnlyNote>{t('deal.readOnly')}</ReadOnlyNote>}
    </div>
  )
}
