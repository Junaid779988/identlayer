import { ICON_SIZE, DeadlineChip, FileSpine, Link, StatusPill, cx, focusRing, type Status } from '@identlayer/ui'
import { BookOpenText, CircleHelp } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OpenedRowCard, OpensRecord } from '@/components/shell/OpenedCard'
import type { ReactNode } from 'react'
import { formatDate, formatDateTime, plural } from '@/i18n/format'
import type { ActorView, DeadlineView, DealRef, ListLabel, QueueItem, SourceView } from '@/server/usecases'
import type { FormErrorWords } from './OfficerForm'
import { LevelIcon } from '@/components/shell/LevelIcon'
import { withMatchReturn } from '@/config/return-paths'

export type ConsoleT = Awaited<ReturnType<typeof getTranslations<'console'>>>
export type CommonT = Awaited<ReturnType<typeof getTranslations<'common'>>>

/* Words ----------------------------------------------------------------- */

export function actorName(t: ConsoleT, actor: ActorView): string {
  if (actor.kind === 'person') return actor.name
  return t(`actor.${actor.kind}`)
}

export function listName(t: ConsoleT, list: ListLabel): string {
  if (list.kind === 'pack') return list.name
  if (list.kind === 'provider') return t('list.provider', { provider: list.provider })
  return t(`list.${list.kind}`)
}

export function dealTitle(t: ConsoleT, c: CommonT, deal: DealRef | null): string {
  if (deal === null) return t('item.noDeal')
  if (deal.community !== null && deal.unit !== null) return c('deal.title', { community: deal.community, unit: deal.unit })
  return deal.community ?? c('deal.untitled')
}

export function formErrors(t: ConsoleT): FormErrorWords {
  return {
    invalid_input: t('formError.invalid_input'),
    not_permitted: t('formError.not_permitted'),
    not_found: t('formError.not_found'),
    blocked: t('formError.blocked'),
    conflict: t('formError.conflict'),
    not_configured: t('formError.not_configured'),
    error: t('formError.error'),
  }
}

const REGIONS = new Intl.DisplayNames(['en'], { type: 'region' })

/** A two-letter country code in words ("AE" reads "United Arab Emirates"). Anything else is shown as given. */
export function countryName(value: string): string {
  if (!/^[A-Z]{2}$/.test(value)) return value
  try {
    return REGIONS.of(value) ?? value
  } catch {
    return value
  }
}

/** A possible match's page. `base` is the console's own ('/console') or the desk's client console ('/desk/console'). */
export function matchHref(partyId: string, listEntryReference: string, base = '/console'): string {
  return `${base}/matches/${encodeURIComponent(partyId)}/${encodeURIComponent(listEntryReference)}`
}

/* Layout ---------------------------------------------------------------- */

export function Section({ id, title, description, action, children, className }: { id: string; title: string; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={`${id}-title`} id={id} className={cx('flex scroll-mt-24 flex-col gap-4', className)}>
      <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between md:gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={`${id}-title`} className="text-card text-ink">
            {title}
          </h2>
          {description !== undefined ? <p className="max-w-reading text-body text-ink-2">{description}</p> : null}
        </div>
        {action !== undefined ? <div className="shrink-0">{action}</div> : null}
      </div>
      {children}
    </section>
  )
}

/** Label and value pairs. Values wrap: a name or a reason is never cut short. */
export function Facts({ items, className }: { items: readonly (readonly [string, ReactNode])[]; className?: string }) {
  return (
    <dl className={cx('grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]', className)}>
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-col gap-1 sm:contents">
          <dt className="text-label font-normal text-ink-2">{label}</dt>
          <dd className="min-w-0 text-body break-words text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link asChild quiet className="text-label">
      <NextLink href={href}>{children}</NextLink>
    </Link>
  )
}

/** A quiet tag with an icon and words, for a fact that is not a status. */
export function Tag({ icon, children, tone = 'plain', className, ...rest }: { icon?: ReactNode; children: ReactNode; tone?: 'plain' | 'cleared' | 'hold' | 'declined'; className?: string; 'data-testid'?: string }) {
  const tones = { plain: 'bg-mist text-ink-2', cleared: 'bg-cleared-50 text-cleared-700', hold: 'bg-hold-50 text-hold-700', declined: 'bg-declined-50 text-declined-700' } as const
  return (
    <span className={cx('inline-flex h-6 max-w-full items-center gap-1 rounded-full ps-2 pe-3 text-caption whitespace-nowrap', tones[tone], className)} {...rest}>
      {icon}
      <span className="truncate">{children}</span>
    </span>
  )
}

/* Rating ---------------------------------------------------------------- */

const RATING_TONE = { low: 'cleared', medium: 'hold', high: 'declined' } as const

/** A risk rating as icon plus words. It is the engine's recommendation, not a decision. */
export function RatingTag({ t, rating }: { t: ConsoleT; rating: 'low' | 'medium' | 'high' | null }) {
  if (rating === null) return <Tag icon={<CircleHelp aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>{t('rating.notAssessed')}</Tag>
  return (
    <Tag tone={RATING_TONE[rating]} data-testid={`rating-${rating}`} icon={<LevelIcon level={rating} size={ICON_SIZE.inline} className="shrink-0" />}>
      {t('rating.tag', { rating: t(`rating.${rating}`) })}
    </Tag>
  )
}

/* Status ---------------------------------------------------------------- */

const SUBJECT_STATUS: Record<string, Status> = { cleared: 'cleared', declined: 'declined', on_hold: 'hold' }

/** The status a deal or party shows as, on its pill and on a row's dot. */
export function subjectStatus(status: string): Status {
  return SUBJECT_STATUS[status] ?? 'progress'
}

/** Where a deal or a party stands. */
export function SubjectStatus({ t, status, size = 'sm' }: { t: ConsoleT; status: string; size?: 'sm' | 'md' }) {
  const known = ['open', 'on_hold', 'cleared', 'declined', 'invited', 'in_progress', 'submitted'] as const
  const key = (known as readonly string[]).includes(status) ? (status as (typeof known)[number]) : 'open'
  return <StatusPill status={subjectStatus(status)} label={t(`subjectStatus.${key}`)} size={size} />
}

/* Deadline -------------------------------------------------------------- */

/** The deadline as the sector pack gives it. Where the pack has none, it says so and shows no date. */
export function DeadlineBadge({ t, deadline, align = 'end' }: { t: ConsoleT; deadline: DeadlineView; align?: 'start' | 'end' }) {
  if (deadline.kind === 'none') return null
  if (deadline.kind === 'without_delay') return <DeadlineChip businessDaysRemaining={0} label={t('deadline.without_delay')} />
  if (deadline.kind === 'not_confirmed') {
    return (
      <span className="inline-flex h-6 items-center gap-1 rounded-full bg-mist ps-2 pe-3 text-caption whitespace-nowrap text-ink-2" data-deadline="not-confirmed">
        <CircleHelp aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
        {deadline.openQuestion === null ? t('deadline.not_confirmed') : t('deadline.not_confirmed_question', { number: String(deadline.openQuestion) })}
      </span>
    )
  }
  const days = deadline.businessDaysRemaining
  const label = days === 0 ? t('deadline.due_today') : days < 0 ? t('deadline.overdue', plural(-days)) : t('deadline.due_days', plural(days))
  return (
    <span className={cx('flex flex-col gap-1', align === 'end' ? 'items-start md:items-end' : 'items-start')} data-deadline="due">
      <DeadlineChip businessDaysRemaining={days} label={label} />
      <span className="text-caption font-normal text-ink-2">{t('deadline.dueOn', { date: formatDate(deadline.dueOn) })}</span>
      {deadline.confirmed ? null : <span className="text-caption font-normal text-ink-2">{t('deadline.unconfirmed_rule')}</span>}
    </span>
  )
}

/* Source ---------------------------------------------------------------- */

/** Where a rule comes from. Every rule in a sector pack cites its source, and one that has none yet says "not confirmed". */
export function SourceCite({ t, source, className }: { t: ConsoleT; source: SourceView | null; className?: string }) {
  if (source === null) return null
  if (source.kind === 'not_confirmed') {
    return (
      <p className={cx('flex items-start gap-1 text-caption font-normal text-ink-2', className)} data-source="not-confirmed">
        <CircleHelp aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
        <span>{t('source.notConfirmed', { number: String(source.openQuestion) })}</span>
      </p>
    )
  }
  return (
    <p className={cx('flex items-start gap-1 text-caption font-normal text-ink-2', className)} data-source={source.requirementId}>
      <BookOpenText aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
      <span className="min-w-0 break-words">
        {t('source.label')}{' '}
        <Link href={source.url} inline target="_blank" rel="noreferrer">
          {source.document}
        </Link>
        {t('source.where', { section: source.section, page: String(source.page) })} <span className="font-mono">{source.requirementId}</span>
      </span>
    </p>
  )
}

/* Record ---------------------------------------------------------------- */

/** The file spine: every event about a record, newest first, each with its hash. */
export function RecordSpine({ t, events }: { t: ConsoleT; events: readonly { id: string; at: string; actor: ActorView; summary: string; hash: string }[] }) {
  return (
    <FileSpine
      label={t('spine.title')}
      expandHashLabel={t('spine.expandHash')}
      collapseHashLabel={t('spine.collapseHash')}
      empty={t('spine.empty')}
      entries={events.map((event) => ({ id: event.id, at: event.at, timeLabel: formatDateTime(event.at), actor: actorName(t, event.actor), summary: event.summary, hash: event.hash }))}
    />
  )
}

/* Filters --------------------------------------------------------------- */

export function FilterLinks({ label, items }: { label: string; items: readonly { href: string; label: string; count?: number; current: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {items.map((item) => (
        <NextLink
          key={item.href}
          href={item.href}
          aria-current={item.current ? 'page' : undefined}
          className={cx(
            'inline-flex h-8 items-center gap-2 rounded-full border px-3 text-label whitespace-nowrap transition-colors duration-150 [@media(pointer:coarse)]:min-h-11',
            focusRing,
            item.current ? 'border-cobalt-600 bg-cobalt-50 text-cobalt-700' : 'border-line bg-canvas text-ink-2 hover:border-ink-3 hover:text-ink',
          )}
        >
          {item.label}
          {item.count !== undefined ? <span className="font-normal tabular-nums">{plural(item.count).n}</span> : null}
        </NextLink>
      ))}
    </nav>
  )
}

/* Queue ----------------------------------------------------------------- */

/** `returnPath`: the page the queue is on, carried to a match review for its back link (config/return-paths.ts, sector pass). */
export function queueHref(item: QueueItem, base = '/console', returnPath?: string): string {
  switch (item.kind) {
    case 'match_review':
      return returnPath === undefined ? matchHref(item.partyId ?? '', item.listEntryReference, base) : withMatchReturn(matchHref(item.partyId ?? '', item.listEntryReference, base), returnPath)
    case 'report':
      return `${base}/reports/${encodeURIComponent(item.reportId)}`
    case 'decision_needed':
      return `${base}/decisions/${encodeURIComponent(item.dealId ?? '')}`
    case 'identity_failed':
      return `${base}/parties/${encodeURIComponent(item.partyId ?? '')}`
    case 'reassessment_needed':
      return `${base}/parties/${encodeURIComponent(item.partyId ?? '')}#risk`
  }
}

export function queueWhat(t: ConsoleT, item: QueueItem): string {
  const party = item.partyName ?? t('item.unknownParty')
  switch (item.kind) {
    case 'match_review':
      return t(item.band === 'strong' ? 'item.match_review_strong' : 'item.match_review', { party, list: listName(t, item.list) })
    case 'report':
      return t(item.reportStatus === 'ready' ? 'item.report_ready' : 'item.report_draft', { type: item.reportType })
    case 'decision_needed':
      return t(item.onHold ? 'item.decision_on_hold' : 'item.decision_needed', { party, rating: t(`rating.${item.rating}`) })
    case 'identity_failed':
      return t('item.identity_failed', { party })
    case 'reassessment_needed':
      return t('item.reassessment_needed', { party, rating: t(`rating.${item.rating}`) })
  }
}

export function queueDetail(t: ConsoleT, item: QueueItem): string | null {
  if (item.kind === 'report' && item.gaps > 0) return t('item.report_gaps', plural(item.gaps))
  if (item.kind === 'decision_needed') return t('item.decision_blockers', plural(item.blockers))
  if (item.kind === 'match_review') return t('item.match_entry', { reference: item.listEntryReference })
  if (item.kind === 'reassessment_needed') return t(`item.reassessment_reason.${item.reason}`)
  return null
}

/** Queue items as row cards: where, what, how long is left, and the one next step. */
export function QueueList({ t, c, items, returnPath }: { t: ConsoleT; c: CommonT; items: readonly QueueItem[]; returnPath?: string }) {
  return (
    <ul className="flex flex-col gap-6" data-testid="queue">
      {items.map((item) => {
        const detail = queueDetail(t, item)
        const held = item.kind === 'decision_needed' && item.onHold
        return (
          <li key={item.id}>
            <OpenedRowCard
              openKey={item.id}
              interactive
              className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6"
              data-kind={item.kind}
              {...(held ? { status: 'hold' as const, statusLabel: t('subjectStatus.on_hold') } : {})}
            >
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-label text-ink">{dealTitle(t, c, item.dealId === null ? null : { dealId: item.dealId, community: item.community, unit: item.unit })}</p>
                <p className="text-body text-ink-2">{queueWhat(t, item)}</p>
                {detail !== null ? <p className="text-caption font-normal text-ink-2">{detail}</p> : null}
              </div>
              <div className="flex shrink-0 flex-wrap items-start gap-4 md:justify-end">
                <DeadlineBadge t={t} deadline={item.deadline} />
                <OpensRecord>
                  <Link asChild className="text-label">
                    <NextLink href={queueHref(item, '/console', returnPath)}>
                      {item.kind === 'report' || item.kind === 'identity_failed' || item.kind === 'reassessment_needed' ? t('action.open') : t('action.review')}
                      <span className="sr-only">{t('action.about', { what: queueWhat(t, item) })}</span>
                    </NextLink>
                  </Link>
                </OpensRecord>
              </div>
            </OpenedRowCard>
          </li>
        )
      })}
    </ul>
  )
}
