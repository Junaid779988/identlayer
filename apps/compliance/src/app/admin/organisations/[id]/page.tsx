import { ICON_SIZE, Link, PageHeader } from '@identlayer/ui'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { APPROVAL_STATUS, EMERGENCY_STATUS, Facts, Note, Section, StatePill } from '@/components/account/parts'
import { PLANS } from '@/config/plans'
import { formatDate, formatDateTime, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { platformOrganisation, UseCaseError } from '@/server/usecases'
import { RecordSuspense } from '@/components/shell/RecordSuspense'
import { recordId } from '@/components/shell/record'

export const dynamic = 'force-dynamic'

const KINDS = [
  'organisation_created',
  'membership_added',
  'onboarding_organisation_saved',
  'onboarding_sector_chosen',
  'onboarding_team_done',
  'onboarding_completed',
  'onboarding_sample_deal_added',
  'officer_approval_recorded',
  'officer_approval_submitted',
  'officer_approval_approved',
  'officer_approval_returned',
  'organisation_suspended',
  'organisation_read_only',
  'organisation_reinstated',
  'plan_chosen',
] as const
type Kind = (typeof KINDS)[number] | 'other'

function kindKey(kind: string): Kind {
  const key = kind.startsWith('officer_approval.returned') ? 'officer_approval_returned' : kind.replaceAll('.', '_')
  return (KINDS as readonly string[]).includes(key) ? (key as Kind) : 'other'
}

/** Kinds only the platform team records on an organisation. */
const PLATFORM_ACTS = /^(officer_approval\.(approved|returned)|organisation\.(suspended|read_only|reinstated))/

const ROLE_ORDER = ['owner', 'admin', 'officer', 'deputy_officer', 'agent', 'viewer'] as const

export default async function AdminOrganisation({ params }: { params: Promise<{ id: string }> }) {
  const page = await getPageContext('admin')
  if (page === null) return null
  const { id } = await params
  let view: Awaited<ReturnType<typeof platformOrganisation>>
  try {
    view = await platformOrganisation(page.ctx, { orgId: recordId(id) })
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'not_found') notFound()
    throw error
  }

  return (
    <RecordSuspense>
      {async () => {
        const t = await getTranslations('admin')
        const org = view.organisation
        const notSet = t('common.notSet')
        const b = await getTranslations('billing')
        const planName = (planId: string) => {
          const plan = PLANS.find((item) => item.id === planId)
          return plan === undefined ? planId : b(`plans.${plan.nameKey}`)
        }
        return (
          <div className="flex flex-col gap-16" data-testid="admin-organisation">
            <div className="flex flex-col gap-4">
              <Link asChild quiet>
                <NextLink href="/admin" className="inline-flex items-center gap-2">
                  <ArrowLeft aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
                  {t('common.back')}
                </NextLink>
              </Link>
              <PageHeader title={org.name} subtitle={t('organisation.subtitle', { type: t(`home.type.${org.type}`), date: formatDate(org.createdAt) })} />
              <div className="flex flex-wrap gap-2">
                {org.type === 'brokerage' ? <StatePill status={APPROVAL_STATUS[org.approval.status]} label={t(`approval.${org.approval.status}`)} testId="org-approval" /> : null}
                <StatePill status={EMERGENCY_STATUS[org.emergency]} label={t(`emergencyState.${org.emergency}`)} testId="org-emergency" />
              </div>
            </div>
            <Note icon={<ShieldCheck size={20} strokeWidth={1.75} />}>{t('common.privacy')}</Note>

            <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
              <Section id="setup" title={t('organisation.setup')} className="lg:col-span-7">
                <Facts
                  items={[
                    [t('organisation.licence'), org.tradeLicenceNumber ?? notSet],
                    [t('organisation.authority'), org.licensingAuthority ?? notSet],
                    [t('organisation.jurisdiction'), org.jurisdictionKind === null ? notSet : org.jurisdictionKind === 'mainland' ? t('organisation.mainland') : t('organisation.freeZone')],
                    [t('organisation.packs'), org.sectorPackIds.length === 0 ? notSet : org.sectorPackIds.map((pack) => t(`packs.names.${pack.replace('.', '_') as 'ae_real_estate'}`)).join(', ')],
                    [t('organisation.plan'), org.plan === null ? notSet : planName(org.plan)],
                    [t('organisation.onboarding'), org.onboardingCompleted ? t('organisation.onboardingDone') : t('organisation.onboardingOpen')],
                    [t('organisation.officer'), t(`approval.${org.approval.status}`)],
                    [t('organisation.state'), t(`emergencyState.${org.emergency}`)],
                  ]}
                />
              </Section>
              <div className="flex flex-col gap-16 lg:col-span-5">
                <Section id="people" title={t('organisation.people')}>
                  <Facts items={ROLE_ORDER.filter((role) => (org.roles[role] ?? 0) > 0).map((role) => [t(`organisation.roles.${role}`), plural(org.roles[role] ?? 0).n] as const)} />
                </Section>
                <Section id="usage" title={t('organisation.usage')}>
                  <Facts
                    items={[
                      [t('organisation.verifications'), view.usage === null ? '0' : plural(view.usage.verifications).n],
                      [t('organisation.screenings'), view.usage === null ? '0' : plural(view.usage.screenings).n],
                    ]}
                  />
                </Section>
              </div>
            </div>

            <Section id="history" title={t('organisation.history')} description={t('organisation.historyBody')}>
              {view.history.length === 0 ? (
                <p className="text-body text-ink-2">{t('organisation.historyEmpty')}</p>
              ) : (
                <ol className="flex flex-col divide-y divide-line rounded-index border border-line bg-canvas" data-testid="org-history">
                  {view.history.map((event) => (
                    <li key={event.id} className="flex flex-col gap-1 p-4 md:flex-row md:items-center md:justify-between">
                      <span className="text-label text-ink">{t(`organisation.kinds.${kindKey(event.kind)}`)}</span>
                      <span className="text-caption text-ink-2 tabular-nums">
                        {formatDateTime(event.at)}. {event.actor.startsWith('system') ? t('organisation.bySystem') : PLATFORM_ACTS.test(event.kind) ? t('organisation.byPlatform') : t('organisation.byOrganisation')}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </Section>
          </div>
        )
      }}
    </RecordSuspense>
  )
}
