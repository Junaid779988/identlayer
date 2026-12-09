import { ArcsIllustration, EmptyState, Hash, Link, PageHeader, StatusPill, SummaryCard } from '@identlayer/ui'
import { Lock } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { actorName, FilterLinks, Section, Tag } from '@/components/console/parts'
import { formatDateTime, plural } from '@/i18n/format'
import { eventsForOfficer } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'

const VISIBILITY = ['all', 'officer_only', 'everyone'] as const
const ACTORS = ['all', 'people', 'links', 'system'] as const
const SUBJECTS = ['party', 'deal', 'report', 'report_filing', 'payment', 'membership', 'officer_approval', 'organisation', 'managed_assignment', 'share', 'client', 'file'] as const

export type AuditSearch = { subject?: string | string[]; visibility?: string | string[]; actor?: string | string[]; page?: string | string[] }
const one = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? '') : (value ?? ''))
const pick = <T extends string>(options: readonly T[], value: string): T => (options as readonly string[]).includes(value) ? (value as T) : (options[0] as T)

export async function AuditScreen({ scope, searchParams }: { scope: ConsoleScope; searchParams: AuditSearch }) {
  const search = searchParams
  const subject = one(search.subject).slice(0, 60)
  const visibility = pick(VISIBILITY, one(search.visibility))
  const actor = pick(ACTORS, one(search.actor))
  const number = Math.max(1, Math.min(100_000, Number.parseInt(one(search.page), 10) || 1))
  const view = await eventsForOfficer(scope.ctx, { ...(subject === '' ? {} : { subjectType: subject }), visibility, actor, page: number })
  const t = await getTranslations('console')

  const href = (next: { subject?: string; visibility?: string; actor?: string; page?: number }): string => {
    const query = new URLSearchParams()
    const s = next.subject ?? subject
    const v = next.visibility ?? visibility
    const a = next.actor ?? actor
    if (s !== '') query.set('subject', s)
    if (v !== 'all') query.set('visibility', v)
    if (a !== 'all') query.set('actor', a)
    if (next.page !== undefined && next.page > 1) query.set('page', String(next.page))
    const text = query.toString()
    return text === '' ? `${scope.base}/audit` : `${scope.base}/audit?${text}`
  }
  const subjectName = (value: string): string => ((SUBJECTS as readonly string[]).includes(value) ? t(`audit.subject.${value as (typeof SUBJECTS)[number]}`) : t('audit.subject.other'))

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <PageHeader title={t('audit.title')} subtitle={t('audit.subtitle', plural(view.chain.events))} />
      </div>

      {/* 6 + 3 + 3 of twelve columns (brief 6.5). */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard
          className="md:col-span-6"
          tone={view.chain.ok ? 'cleared' : 'declined'}
          label={t('audit.chain.label')}
          note={t('audit.chain.checked', { date: formatDateTime(view.chain.checkedAt) })}
          data-testid="chain-status"
          data-chain={view.chain.ok ? 'ok' : 'broken'}
        >
          <div className="flex flex-col gap-2">
            <StatusPill status={view.chain.ok ? 'cleared' : 'declined'} label={view.chain.ok ? t('audit.chain.ok') : t('audit.chain.broken')} />
            <p className="text-body">
              {view.chain.ok ? t('audit.chain.okBody') : view.chain.firstBrokenSeq === null ? t('audit.chain.brokenBody') : t('audit.chain.brokenAt', { number: String(view.chain.firstBrokenSeq) })}
            </p>
          </div>
        </SummaryCard>
        <SummaryCard className="md:col-span-3" tone="lagoon" label={t('audit.summary.events')} figure={plural(view.chain.events).n} />
        <SummaryCard className="md:col-span-3" tone="lagoon" label={t('audit.summary.matching')} figure={plural(view.matching).n} data-testid="count-matching" />
      </div>

      <Section id="events" title={t('audit.events')} description={t('audit.eventsBody')}>
        <div className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] md:items-center">
          <p className="text-label font-normal text-ink-2" aria-hidden>
            {t('audit.filter.subject')}
          </p>
          <FilterLinks
            label={t('audit.filter.subject')}
            items={[
              { href: href({ subject: '', page: 1 }), label: t('audit.filter.allSubjects'), current: subject === '' },
              ...view.subjectTypes.map((item) => ({ href: href({ subject: item.value, page: 1 }), label: subjectName(item.value), count: item.count, current: subject === item.value })),
            ]}
          />
          <p className="mt-3 text-label font-normal text-ink-2 md:mt-0" aria-hidden>
            {t('audit.filter.visibility')}
          </p>
          <FilterLinks label={t('audit.filter.visibility')} items={VISIBILITY.map((value) => ({ href: href({ visibility: value, page: 1 }), label: t(`audit.visibility.${value}`), current: visibility === value }))} />
          <p className="mt-3 text-label font-normal text-ink-2 md:mt-0" aria-hidden>
            {t('audit.filter.actor')}
          </p>
          <FilterLinks label={t('audit.filter.actor')} items={ACTORS.map((value) => ({ href: href({ actor: value, page: 1 }), label: t(`audit.actor.${value}`), current: actor === value }))} />
        </div>

        {view.events.length === 0 ? (
          <EmptyState illustration={<ArcsIllustration />} message={view.chain.events === 0 ? t('audit.empty') : t('audit.emptyFilter')} />
        ) : (
          <ol className="flex flex-col gap-3" data-testid="audit-events">
            {view.events.map((event) => (
              <li key={event.seq} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4" data-seq={event.seq} data-officer-only={event.officerOnly ? 'yes' : 'no'}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-caption font-normal text-ink-2">
                    <span className="font-mono">{t('audit.seq', { number: String(event.seq) })}</span> <time dateTime={event.at}>{formatDateTime(event.at)}</time>
                  </p>
                  {event.officerOnly ? (
                    <Tag icon={<Lock aria-hidden size={16} strokeWidth={1.75} className="shrink-0" />}>{t('audit.officerOnly')}</Tag>
                  ) : null}
                </div>
                <p className="text-body break-words text-ink">{event.summary}</p>
                <p className="text-caption font-normal text-ink-2">
                  {t('audit.by', { name: actorName(t, event.actor), subject: subjectName(event.subjectType) })} <span className="font-mono">{event.kind}</span>
                </p>
                <Hash hash={event.hash} expandLabel={t('spine.expandHash')} collapseLabel={t('spine.collapseHash')} />
              </li>
            ))}
          </ol>
        )}

        {view.pages > 1 ? (
          <nav aria-label={t('audit.pages.label')} className="flex flex-wrap items-center justify-between gap-4">
            {view.page > 1 ? (
              <Link asChild className="text-label">
                <NextLink href={href({ page: view.page - 1 })}>{t('audit.pages.newer')}</NextLink>
              </Link>
            ) : (
              <span />
            )}
            <p className="text-caption font-normal text-ink-2">{t('audit.pages.position', { page: String(view.page), pages: String(view.pages) })}</p>
            {view.page < view.pages ? (
              <Link asChild className="text-label">
                <NextLink href={href({ page: view.page + 1 })}>{t('audit.pages.older')}</NextLink>
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </Section>
    </div>
  )
}
