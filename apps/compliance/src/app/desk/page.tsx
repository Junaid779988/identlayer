import { EmptyState, IndexCard, Link, OverlapIllustration, PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { clientsForDesk } from '@/server/usecases'

export const dynamic = 'force-dynamic'

export default async function DeskHome() {
  const page = await getPageContext('desk')
  if (page === null) return null
  const clients = await clientsForDesk(page.ctx)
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
                <h2 className="text-card text-ink">
                  <Link asChild quiet>
                    <NextLink href={`/desk/clients/${encodeURIComponent(client.orgId)}`} aria-label={t('home.open', { name: client.name })}>
                      {client.name}
                    </NextLink>
                  </Link>
                </h2>
                <p className="text-body text-ink-2">{client.namedAsOfficer ? t('home.named') : t('home.notNamed')}</p>
                <p className="text-caption text-ink-2 tabular-nums">
                  {client.waiting === null || client.urgent === null
                    ? t('home.queueClosed')
                    : `${t('home.waiting', plural(client.waiting))}. ${t('home.urgent', plural(client.urgent))}.`}
                </p>
              </IndexCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
