import { EmptyState, OrbitIllustration, PageHeader, RowCard } from '@identlayer/ui'
import { ShieldCheck } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { APPROVAL_STATUS, EMERGENCY_STATUS, Note, StatePill } from '@/components/account/parts'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { platformOrganisations } from '@/server/usecases'

export const dynamic = 'force-dynamic'

export default async function AdminHome() {
  const page = await getPageContext('admin')
  if (page === null) return null
  const organisations = (await platformOrganisations(page.ctx)).filter((org) => org.type !== 'platform')
  const t = await getTranslations('admin')
  const waiting = organisations.filter((org) => org.approval.status === 'submitted').length
  const paused = organisations.filter((org) => org.emergency !== 'active').length
  const summary = [
    [t('home.summaryTotal'), organisations.length, 'md:col-span-6 bg-cobalt-50'],
    [t('home.summaryWaiting'), waiting, 'md:col-span-3 bg-mist'],
    [t('home.summaryPaused'), paused, 'md:col-span-3 bg-mist'],
  ] as const
  return (
    <div className="flex flex-col gap-12">
      <PageHeader title={t('home.title')} subtitle={t('home.subtitle', plural(organisations.length))} />
      <dl className="grid gap-6 md:grid-cols-12" data-testid="admin-summary">
        {summary.map(([label, value, className]) => (
          <div key={label} className={`flex flex-col gap-2 rounded-summary p-8 ${className}`}>
            <dt className="text-label text-ink-2">{label}</dt>
            <dd className="text-page text-ink tabular-nums">{plural(value).n}</dd>
          </div>
        ))}
      </dl>
      <Note icon={<ShieldCheck size={20} strokeWidth={1.75} />}>{t('common.privacy')}</Note>
      {organisations.length === 0 ? (
        <EmptyState illustration={<OrbitIllustration />} message={t('home.empty')} />
      ) : (
        <ul className="flex flex-col gap-3" data-testid="organisations">
          {organisations.map((org) => (
            <li key={org.id}>
              <RowCard asChild interactive className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <NextLink href={`/admin/organisations/${encodeURIComponent(org.id)}`} aria-label={t('home.open', { name: org.name })} data-org={org.name}>
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="text-label text-ink">{org.name}</span>
                    <span className="text-caption text-ink-2 tabular-nums">
                      {t(`home.type.${org.type}`)}. {t('home.members', plural(org.members))}. {org.plan === null ? t('home.noPlan') : t('home.plan', { plan: org.plan })}.
                      {org.type === 'brokerage' && !org.onboardingCompleted ? ` ${t('home.setupOpen')}.` : ''}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    {org.type === 'brokerage' ? <StatePill status={APPROVAL_STATUS[org.approval.status]} label={t(`approval.${org.approval.status}`)} /> : null}
                    {org.emergency !== 'active' ? <StatePill status={EMERGENCY_STATUS[org.emergency]} label={t(`emergencyState.${org.emergency}`)} /> : null}
                  </span>
                </NextLink>
              </RowCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
