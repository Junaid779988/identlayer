import { Link, PageHeader, RowCard, SummaryCard, type Status } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { Section } from '@/components/console/parts'
import { personName, PolicyStatus, Sources, type ProgrammeT } from '@/components/programme/parts'
import { formatDate, plural } from '@/i18n/format'
import { policiesForOfficer, type PolicyRowView } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'

const ROW_STATUS: Record<PolicyRowView['status'], Status> = {
  missing: 'declined',
  review_overdue: 'declined',
  awaiting_approval: 'progress',
  review_due_soon: 'hold',
  approved: 'cleared',
}

function PolicyRow({ t, base, row }: { t: ProgrammeT; base: string; row: PolicyRowView }) {
  const topic = t(`policies.topic.${row.topicId}.title`)
  const days = row.daysToReview
  const details: string[] = []
  if (row.approvedVersion !== null) details.push(t('policies.row.version', { version: String(row.approvedVersion) }))
  if (row.owner !== null) details.push(t('policies.row.owner', { name: personName(t, row.owner) }))
  if (row.reviewDue !== null) details.push(days !== null && days < 0 ? `${t('policies.row.review', { date: formatDate(row.reviewDue) })}, ${t('policies.row.overdueDays', plural(-days))}` : t('policies.row.review', { date: formatDate(row.reviewDue) }))
  if (row.pendingVersion !== null && row.status !== 'awaiting_approval') details.push(t('policies.row.pending', { version: String(row.pendingVersion) }))
  return (
    <RowCard status={ROW_STATUS[row.status]} statusLabel={t(`policies.status.${row.status}`)} className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6" data-topic={row.topicId}>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-label text-ink">{topic}</p>
        <p className="text-body text-ink-2">{row.title ?? t(`policies.topic.${row.topicId}.body`)}</p>
        {details.length > 0 ? <p className="text-caption font-normal text-ink-2">{details.join('. ')}</p> : null}
        {!row.always ? <p className="text-caption font-normal text-ink-2">{t('policies.ifUsed')}</p> : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-4">
        <PolicyStatus t={t} status={row.status} />
        <Link asChild>
          <NextLink href={`${base}/policies/${row.topicId}`}>
            {row.status === 'missing' ? t('policies.row.start') : t('policies.row.open')}
            <span className="sr-only"> {t('policies.row.about', { topic })}</span>
          </NextLink>
        </Link>
      </div>
    </RowCard>
  )
}

export async function PoliciesScreen({ scope }: { scope: ConsoleScope }) {
  const view = await policiesForOfficer(scope.ctx)
  const t = await getTranslations('programme')
  const ct = await getTranslations('console')
  const attention = view.counts.missing + view.counts.overdue + view.counts.awaiting

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <PageHeader title={t('policies.title')} subtitle={t('policies.subtitle')} />
      </div>

      {/* 6 + 3 + 3 of twelve columns (brief 6.5). */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard className="md:col-span-6" tone={attention > 0 ? 'hold' : 'cleared'} label={t('policies.summary.attention')} figure={String(attention)} note={t('policies.summary.attentionNote')} data-testid="policies-attention" />
        <SummaryCard className="md:col-span-3" tone="lagoon" label={t('policies.summary.approved')} figure={String(view.counts.approved)} />
        <SummaryCard className="md:col-span-3" tone={view.counts.overdue > 0 ? 'declined' : 'lagoon'} label={t('policies.summary.overdue')} figure={String(view.counts.overdue)} data-testid="policies-overdue" />
      </div>

      <div className="flex max-w-reading flex-col gap-3">
        <p className="text-body text-ink">{t('policies.why')}</p>
        <Sources t={t} ct={ct} sources={[...view.rules.approval, ...view.rules.review]} />
      </div>

      <Section id="register" title={t('policies.register')} description={t('policies.registerBody')}>
        <ul className="flex flex-col gap-3" data-testid="policy-register">
          {view.rows.map((row) => (
            <li key={row.topicId}>
              <PolicyRow t={t} base={scope.base} row={row} />
            </li>
          ))}
        </ul>
      </Section>
    </div>
  )
}
