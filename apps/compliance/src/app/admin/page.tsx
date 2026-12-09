import { EmptyState, OrbitIllustration, PageHeader, RowCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { organisationsForPlatform } from '@/server/usecases'

export default async function AdminHome() {
  const page = await getPageContext('admin')
  if (page === null) return null
  const organisations = await organisationsForPlatform(page.ctx)
  const t = await getTranslations('admin')
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('home.title')} subtitle={t('home.subtitle', plural(organisations.length))} />
      <p className="text-body text-ink-2">{t('home.privacy')}</p>
      {organisations.length === 0 ? (
        <EmptyState illustration={<OrbitIllustration />} message={t('home.empty')} />
      ) : (
        <ul className="flex flex-col gap-3" data-testid="organisations">
          {organisations.map((org) => (
            <li key={org.id}>
              <RowCard className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <p className="text-label text-ink">{org.name}</p>
                  <p className="text-caption text-ink-2">{t(`home.type.${org.type}`)}</p>
                </div>
                <p className="text-caption text-ink-2 tabular-nums">
                  {t('home.members', plural(org.members))}. {org.plan === null ? t('home.noPlan') : t('home.plan', { plan: org.plan })}.
                </p>
              </RowCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
