import { ICON_SIZE, ArcsIllustration, EmptyState, PageHeader, RowCard } from '@identlayer/ui'
import { Handshake } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { brokersForDeveloper } from '@/server/usecases'

export default async function BrokersPage() {
  const page = await getPageContext('developer')
  if (page === null) return null
  const brokers = await brokersForDeveloper(page.ctx)
  const t = await getTranslations('developer')
  return (
    <div className="flex flex-col gap-16">
      <PageHeader title={t('brokers.title')} subtitle={t('brokers.subtitle')} />
      {brokers.length === 0 ? (
        <EmptyState illustration={<ArcsIllustration sector="lagoon" />} message={t('brokers.empty')} />
      ) : (
        <div className="flex flex-col gap-6">
          <ul className="flex flex-col gap-6" data-testid="brokers">
            {brokers.map((broker) => (
              <li key={broker.orgId}>
                <RowCard className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-6">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-card text-ink">{broker.name}</p>
                    <p className="text-caption text-ink-2">
                      {t('brokers.files', plural(broker.files))}. {t('brokers.latest', { date: formatDate(broker.latestSharedAt) })}.
                    </p>
                  </div>
                  <span className="inline-flex h-6 shrink-0 items-center gap-1 self-start rounded-full bg-mist ps-2 pe-3 text-caption text-ink-2 md:self-center">
                    <Handshake aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
                    {t('brokers.status')}
                  </span>
                </RowCard>
              </li>
            ))}
          </ul>
          <p className="max-w-reading text-caption text-ink-2">{t('brokers.statusNote')}</p>
        </div>
      )}
    </div>
  )
}
