import { EmptyState, OverlapIllustration, PageHeader, RowCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { deskQueue } from '@/server/usecases'
import { DeskQueueRow } from '../parts'

export const dynamic = 'force-dynamic'

export default async function DeskQueue() {
  const page = await getPageContext('desk')
  if (page === null) return null
  const view = await deskQueue(page.ctx)
  const t = await getTranslations('desk')
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('queue.title')} subtitle={t('queue.subtitle', plural(view.items.length))} />
      <p className="max-w-reading text-body text-ink-2">{t('queue.body')}</p>
      {view.clientsNamed === 0 ? (
        <EmptyState illustration={<OverlapIllustration />} message={t('queue.closed')} />
      ) : view.items.length === 0 ? (
        <EmptyState illustration={<OverlapIllustration />} message={t('queue.empty')} />
      ) : (
        <ul className="flex flex-col gap-3" data-testid="desk-queue">
          {view.items.map(({ clientOrgId, clientName, item }) => (
            <li key={`${clientOrgId}:${item.id}`}>
              <RowCard>
                <DeskQueueRow item={item} t={t} client={clientName} />
              </RowCard>
            </li>
          ))}
        </ul>
      )}
      {view.clientsAssisted > 0 ? <p className="text-caption text-ink-2">{t('queue.assisted', plural(view.clientsAssisted))}</p> : null}
    </div>
  )
}
