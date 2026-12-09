import { EmptyState, FilesIllustration, Link, PageHeader, SummaryCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OfficerApprovalNotice } from '@/components/account/OfficerApprovalNotice'
import { FilterLinks, QueueList, Section } from '@/components/console/parts'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { officerApprovalForOrg, queueForOfficer } from '@/server/usecases'

/** How many queue items the home page shows before it points to the full queue. */
const HOME_QUEUE_LENGTH = 6

export default async function ConsoleHome() {
  const page = await getPageContext('console')
  if (page === null) return null
  const queue = await queueForOfficer(page.ctx)
  const approval = await officerApprovalForOrg(page.ctx).catch(() => null)
  const t = await getTranslations('console')
  const c = await getTranslations('common')

  const urgent = queue.filter((item) => item.deadline.kind === 'without_delay' || (item.deadline.kind === 'due' && item.deadline.businessDaysRemaining <= 0)).length
  const reports = queue.filter((item) => item.kind === 'report').length
  const count = (kind: (typeof queue)[number]['kind']) => queue.filter((item) => item.kind === kind).length
  const kinds = (['match_review', 'report', 'decision_needed', 'identity_failed'] as const).filter((kind) => count(kind) > 0)

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('home.greeting', { name: page.user.displayName })} subtitle={t('home.subtitle', plural(queue.length))} />
      <OfficerApprovalNotice status={approval?.status ?? null} />
      {page.user.role === 'owner' ? <p className="text-body text-ink-2">{t('home.readOnly')}</p> : null}
      {/* 6 + 3 + 3 of twelve columns: summary rows are never identical tiles (brief 6.5). */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard className="md:col-span-6" tone="hold" label={t('home.summary.urgent')} figure={plural(urgent).n} data-testid="summary-urgent" />
        <SummaryCard className="md:col-span-3" tone="cobalt" label={t('home.summary.waiting')} figure={plural(queue.length).n} data-testid="summary-waiting" />
        <SummaryCard className="md:col-span-3" tone="lagoon" label={t('home.summary.reports')} figure={plural(reports).n} data-testid="summary-reports" />
      </div>
      <Section
        id="queue"
        title={t('home.queue')}
        description={queue.length > 0 ? t('home.queueOrder') : undefined}
        action={
          queue.length > HOME_QUEUE_LENGTH ? (
            <Link asChild className="text-label">
              <NextLink href="/console/queue">{t('home.seeAll', plural(queue.length))}</NextLink>
            </Link>
          ) : undefined
        }
      >
        {queue.length === 0 ? (
          <EmptyState illustration={<FilesIllustration />} message={t('home.empty')} />
        ) : (
          <>
            <FilterLinks label={t('queue.filterLabel')} items={kinds.map((kind) => ({ href: `/console/queue?kind=${kind}`, label: t(`queue.kind.${kind}`), count: count(kind), current: false }))} />
            <QueueList t={t} c={c} items={queue.slice(0, HOME_QUEUE_LENGTH)} />
          </>
        )}
      </Section>
    </div>
  )
}
