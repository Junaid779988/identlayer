import { EmptyState, OrbitIllustration, PageHeader, RowCard, SummaryCard } from '@identlayer/ui'
import { ShieldCheck } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { APPROVAL_STATUS, EMERGENCY_STATUS, Note, StatePill } from '@/components/account/parts'
import { PLANS } from '@/config/plans'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { platformOrganisations } from '@/server/usecases'
import { OfficerForm } from '@/components/console/OfficerForm'
import { FormDisclosure } from '@/components/workspace/parts'
import { createOrganisationAction } from '@/app/admin/actions'
import { adminErrors } from '@/app/admin/errors'

export const dynamic = 'force-dynamic'

export default async function AdminHome() {
  const page = await getPageContext('admin')
  if (page === null) return null
  const organisations = (await platformOrganisations(page.ctx)).filter((org) => org.type !== 'platform')
  const t = await getTranslations('admin')
  const waiting = organisations.filter((org) => org.approval.status === 'submitted').length
  const paused = organisations.filter((org) => org.emergency !== 'active').length
  const b = await getTranslations('billing')
  const planName = (id: string) => {
    const plan = PLANS.find((item) => item.id === id)
    return plan === undefined ? id : b(`plans.${plan.nameKey}`)
  }
  return (
    <div className="flex flex-col gap-16">
      <PageHeader title={t('home.title')} subtitle={t('home.subtitle', plural(organisations.length))} />
      <div className="grid gap-6 md:grid-cols-12" data-testid="admin-summary">
        <SummaryCard className="md:col-span-6" tone="cobalt" label={t('home.summaryTotal')} figure={plural(organisations.length).n} />
        <SummaryCard className="md:col-span-3" tone={waiting > 0 ? 'hold' : 'cleared'} label={t('home.summaryWaiting')} figure={plural(waiting).n} />
        <SummaryCard className="md:col-span-3" tone={paused > 0 ? 'declined' : 'cleared'} label={t('home.summaryPaused')} figure={plural(paused).n} />
      </div>
      <Note icon={<ShieldCheck size={20} strokeWidth={1.75} />}>{t('common.privacy')}</Note>
      <FormDisclosure label={t('create.title')} description={t('create.description')} testId="create-organisation">
        <OfficerForm
          testId="create-organisation-form"
          action={createOrganisationAction}
          submit={t('create.submit')}
          submitting={t('create.submitting')}
          done={t('create.done')}
          errors={adminErrors(t)}
          fields={[
            {
              kind: 'radio',
              name: 'type',
              label: t('create.type'),
              defaultValue: 'managed_service',
              options: [
                { value: 'managed_service', label: t('create.typeManaged'), hint: t('create.typeManagedHint') },
                { value: 'developer', label: t('create.typeDeveloper'), hint: t('create.typeDeveloperHint') },
              ],
            },
            { kind: 'text', name: 'name', label: t('create.name'), required: t('create.nameRequired'), maxLength: 160 },
            { kind: 'text', name: 'ownerName', label: t('create.ownerName'), required: t('create.ownerNameRequired'), maxLength: 120 },
            { kind: 'text', name: 'ownerEmail', label: t('create.ownerEmail'), required: t('create.ownerEmailRequired'), maxLength: 254 },
          ]}
        />
      </FormDisclosure>
      {organisations.length === 0 ? (
        <EmptyState illustration={<OrbitIllustration />} message={t('home.empty')} />
      ) : (
        <ul className="flex flex-col gap-6" data-testid="organisations">
          {organisations.map((org) => (
            <li key={org.id}>
              <RowCard asChild interactive className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <NextLink href={`/admin/organisations/${encodeURIComponent(org.id)}`} aria-label={t('home.open', { name: org.name })} data-org={org.name}>
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="text-label text-ink">{org.name}</span>
                    <span className="text-caption text-ink-2 tabular-nums">
                      {t(`home.type.${org.type}`)}. {t('home.members', plural(org.members))}. {org.plan === null ? t('home.noPlan') : t('home.plan', { plan: planName(org.plan) })}.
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
