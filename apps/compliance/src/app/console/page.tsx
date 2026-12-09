import { DeadlineChip, EmptyState, FilesIllustration, PageHeader, RowCard, SummaryCard } from '@identlayer/ui'
import { CircleHelp } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { queueForOfficer, type QueueItem } from '@/server/usecases'

export default async function ConsoleHome() {
  const page = await getPageContext('console')
  if (page === null) return null
  const queue = await queueForOfficer(page.ctx)
  const t = await getTranslations('console')
  const c = await getTranslations('common')

  const urgent = queue.filter((item) => item.deadline.kind === 'without_delay' || (item.deadline.kind === 'due' && item.deadline.businessDaysRemaining <= 0)).length
  const reports = queue.filter((item) => item.kind === 'report').length

  const where = (item: QueueItem) =>
    item.community !== null && item.unit !== null ? c('deal.title', { community: item.community, unit: item.unit }) : (item.community ?? t('item.noDeal'))
  const what = (item: QueueItem): string => {
    const party = item.partyName ?? t('item.unknownParty')
    switch (item.kind) {
      case 'match_review':
        return t(item.band === 'strong' ? 'item.match_review_strong' : 'item.match_review', { party, list: item.listId ?? t('item.unknownList'), reference: item.listEntryReference })
      case 'report':
        return t(item.reportStatus === 'ready' ? 'item.report_ready' : 'item.report_draft', { type: item.reportType })
      case 'decision_needed':
        return t('item.decision_needed', { party, rating: t(`rating.${item.rating}`) })
      case 'identity_failed':
        return t('item.identity_failed', { party })
    }
  }
  const detail = (item: QueueItem): string | null => {
    if (item.kind === 'report' && item.gaps > 0) return t('item.report_gaps', plural(item.gaps))
    if (item.kind === 'decision_needed') return t('item.decision_blockers', plural(item.blockers))
    return null
  }
  const deadline = (item: QueueItem) => {
    const d = item.deadline
    if (d.kind === 'none') return null
    if (d.kind === 'without_delay') return <DeadlineChip businessDaysRemaining={0} label={t('deadline.without_delay')} />
    if (d.kind === 'not_confirmed') {
      return (
        <span className="inline-flex h-6 items-center gap-1 rounded-full bg-mist ps-2 pe-3 text-caption whitespace-nowrap text-ink-2" data-deadline="not-confirmed">
          <CircleHelp aria-hidden size={16} strokeWidth={1.75} className="shrink-0" />
          {d.openQuestion === null ? t('deadline.not_confirmed') : t('deadline.not_confirmed_question', { number: String(d.openQuestion) })}
        </span>
      )
    }
    const label =
      d.businessDaysRemaining === 0
        ? t('deadline.due_today')
        : d.businessDaysRemaining < 0
          ? t('deadline.overdue', plural(-d.businessDaysRemaining))
          : t('deadline.due_days', plural(d.businessDaysRemaining))
    return (
      <span className="flex flex-col items-end gap-1">
        <DeadlineChip businessDaysRemaining={d.businessDaysRemaining} label={label} />
        <span className="text-caption text-ink-2">{t('deadline.dueOn', { date: formatDate(d.dueOn) })}</span>
        {d.confirmed ? null : <span className="text-caption text-ink-2">{t('deadline.unconfirmed_rule')}</span>}
      </span>
    )
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('home.greeting', { name: page.user.displayName })} subtitle={t('home.subtitle', plural(queue.length))} />
      {page.user.role === 'owner' ? <p className="text-body text-ink-2">{t('home.readOnly')}</p> : null}
      {/* 6 + 3 + 3 of twelve columns: summary rows are never identical tiles (brief 6.5). */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard className="md:col-span-6" tone="hold" label={t('home.summary.urgent')} figure={plural(urgent).n} />
        <SummaryCard className="md:col-span-3" tone="cobalt" label={t('home.summary.waiting')} figure={plural(queue.length).n} />
        <SummaryCard className="md:col-span-3" tone="lagoon" label={t('home.summary.reports')} figure={plural(reports).n} />
      </div>
      <section className="flex flex-col gap-4" aria-labelledby="queue-title">
        <h2 id="queue-title" className="text-card text-ink">
          {t('home.queue')}
        </h2>
        {queue.length === 0 ? (
          <EmptyState illustration={<FilesIllustration />} message={t('home.empty')} />
        ) : (
          <ul className="flex flex-col gap-3" data-testid="queue">
            {queue.map((item) => (
              <li key={item.id}>
                <RowCard className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between" data-kind={item.kind}>
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-label text-ink">{where(item)}</p>
                    <p className="text-body text-ink-2">{what(item)}</p>
                    {detail(item) !== null ? <p className="text-caption text-ink-2">{detail(item)}</p> : null}
                  </div>
                  <div className="shrink-0">{deadline(item)}</div>
                </RowCard>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
