import { EmptyState, OverlapIllustration, PageHeader, RowCard } from '@identlayer/ui'
import { ArrowRight, Users } from 'lucide-react'
import { Note } from '@/components/account/parts'
import { getTranslations } from 'next-intl/server'
import { ActionButton, DeskDeadline, deskConsoleHref } from '@/components/desk/parts'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { deskQueue } from '@/server/usecases'
import { openDeskClientAction } from '@/app/desk/actions'

export const dynamic = 'force-dynamic'

/**
 * The cross-client queue: every item at the clients this officer is named
 * for, ordered by deadline. A row names the client, the kind of work and the
 * deal, never a party: the names are in the client's console, one step on.
 */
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
        <EmptyState illustration={<OverlapIllustration sector="lagoon" />} message={t('queue.closed')} />
      ) : view.items.length === 0 ? (
        <EmptyState illustration={<OverlapIllustration sector="lagoon" />} message={t('queue.empty')} />
      ) : (
        <ul className="flex flex-col gap-3" data-testid="desk-queue">
          {view.items.map(({ clientOrgId, clientName, item }) => {
            const what = t(`kind.${item.kind}`)
            return (
              <li key={`${clientOrgId}:${item.id}`} data-client={clientName} data-kind={item.kind} data-deadline-kind={item.deadline.kind}>
                <RowCard className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:gap-6">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-caption text-ink-2">{clientName}</p>
                    <p className="text-label text-ink">{what}</p>
                    <p className="text-caption font-normal text-ink-2">{item.community !== null && item.unit !== null ? t('client.deal', { community: item.community, unit: item.unit }) : t('client.noDeal')}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-4 md:justify-end">
                    <DeskDeadline t={t} deadline={item.deadline} />
                    <ActionButton
                      action={openDeskClientAction.bind(null, clientOrgId, deskConsoleHref(item))}
                      label={t('queue.open')}
                      pendingLabel={t('home.openingConsole')}
                      variant="secondary"
                      ariaLabel={t('queue.openAbout', { what, client: clientName })}
                      icon={<ArrowRight aria-hidden size={20} strokeWidth={1.75} />}
                      testId="open-item"
                    />
                  </div>
                </RowCard>
              </li>
            )
          })}
        </ul>
      )}
      {view.clientsAssisted > 0 ? (
        <div className="max-w-reading">
          <Note icon={<Users size={20} strokeWidth={1.75} />} testId="assisted-count">
            {t('queue.assisted', plural(view.clientsAssisted))}
          </Note>
        </div>
      ) : null}
    </div>
  )
}
