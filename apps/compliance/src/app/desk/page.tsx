import { EmptyState, IndexCard, OverlapIllustration, PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { plural } from '@/i18n/format'
import { getContext } from '@/server/context'
import { clientsForDesk } from '@/server/usecases'

export default async function DeskHome() {
  const clients = await clientsForDesk(await getContext('desk'))
  const t = await getTranslations('desk')
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('home.title')} subtitle={t('home.subtitle', plural(clients.length))} />
      {clients.length === 0 ? (
        <EmptyState illustration={<OverlapIllustration />} message={t('home.empty')} />
      ) : (
        <ul className="grid gap-6 md:grid-cols-2" data-testid="clients">
          {clients.map((client) => (
            <li key={client.orgId}>
              <IndexCard tab={t('home.tab')} className="flex flex-col gap-2">
                <h2 className="text-card text-ink">{client.name}</h2>
                <p className="text-body text-ink-2">{client.namedAsOfficer ? t('home.named') : t('home.notNamed')}</p>
                <p className="text-caption text-ink-2 tabular-nums">
                  {t('home.waiting', plural(client.waiting))}. {t('home.urgent', plural(client.urgent))}.
                </p>
              </IndexCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
