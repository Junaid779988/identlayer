import { ICON_SIZE, DeadlineChip, Link, StatusPill } from '@identlayer/ui'
import { withMatchReturn } from '@/config/return-paths'
import { ArrowLeft, Building2, CircleCheck, CircleHelp, CircleMinus, Clock } from 'lucide-react'
import type { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { formatDate, formatDateTime, plural } from '@/i18n/format'
import type { DeskActivity, DeskClientService, DeskConsoleClient, QueueItem } from '@/server/usecases'
import { SubmitButton } from './SubmitButton'

export type DeskT = Awaited<ReturnType<typeof getTranslations<'desk'>>>

/** Where a queue item opens in the client console. The client itself is in the session, never in the address. */
/** `returnPath`: on the client console home, '/desk/console', carried to a match review for its back link (config/return-paths.ts, sector pass). */
export function deskConsoleHref(item: QueueItem, returnPath?: '/desk/console' | '/desk/queue'): string {
  switch (item.kind) {
    case 'match_review': {
      if (item.partyId === null) return '/desk/console'
      const review = `/desk/console/matches/${encodeURIComponent(item.partyId)}/${encodeURIComponent(item.listEntryReference)}`
      /* The page it was opened from, checked against the allowlist (config/return-paths.ts): the client console home or, desk pass, the cross-client queue. */
      return returnPath === undefined ? review : withMatchReturn(review, returnPath)
    }
    case 'report':
      return `/desk/console/reports/${encodeURIComponent(item.reportId)}`
    case 'decision_needed':
    case 'identity_failed':
      return item.dealId === null ? '/desk/console' : `/desk/console/decisions/${encodeURIComponent(item.dealId)}`
    case 'reassessment_needed':
      return item.partyId === null ? '/desk/console' : `/desk/console/parties/${encodeURIComponent(item.partyId)}#risk`
  }
}

/**
 * A deadline as the sector pack gives it, icon plus words. "Not confirmed" is
 * marked as such and carries no date: the desk never makes one up.
 */
export function DeskDeadline({ t, deadline }: { t: DeskT; deadline: QueueItem['deadline'] }) {
  if (deadline.kind === 'without_delay') return <DeadlineChip businessDaysRemaining={0} label={t('deadline.without_delay')} />
  if (deadline.kind === 'not_confirmed') {
    return (
      <span className="inline-flex h-6 items-center gap-1 rounded-full bg-mist ps-2 pe-3 text-caption whitespace-nowrap text-ink-2" data-deadline="not-confirmed">
        <CircleHelp aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
        {t('deadline.not_confirmed')}
      </span>
    )
  }
  if (deadline.kind === 'none') {
    return (
      <span className="inline-flex h-6 items-center gap-1 text-caption whitespace-nowrap text-ink-2" data-deadline="none">
        <CircleMinus aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
        {t('deadline.none')}
      </span>
    )
  }
  const days = deadline.businessDaysRemaining
  const label = days === 0 ? t('deadline.due_today') : days < 0 ? t('deadline.overdue_days', plural(-days)) : t('deadline.due_days', plural(days))
  return (
    <span className="flex flex-col items-start gap-1 md:items-end" data-deadline="due">
      <DeadlineChip businessDaysRemaining={days} label={label} />
      <span className="text-caption font-normal text-ink-2 tabular-nums">{t('deadline.dueOn', { date: formatDate(deadline.dueOn) })}</span>
    </span>
  )
}

/** A plain form with one button: posts to a server action that redirects. Works without script. */
export function ActionButton({ action, label, pendingLabel, variant = 'primary', icon, ariaLabel, testId }: { action: () => Promise<void>; label: string; pendingLabel: string; variant?: 'primary' | 'secondary' | 'quiet'; icon?: ReactNode; ariaLabel?: string; testId?: string }) {
  return (
    <form action={action} data-testid={testId}>
      <SubmitButton variant={variant} pendingLabel={pendingLabel} icon={icon} {...(ariaLabel === undefined ? {} : { 'aria-label': ariaLabel })}>
        {label}
      </SubmitButton>
    </form>
  )
}

/**
 * The band at the top of every client console page: which client is in
 * hand, that the work is recorded under the officer's own name, and the one
 * way back to the desk.
 */
export function ClientBanner({ t, client, backAction }: { t: DeskT; client: DeskConsoleClient; backAction: () => Promise<void> }) {
  return (
    <section aria-label={t('console.bannerLabel')} className="flex flex-col gap-4 rounded-index bg-lagoon-50 p-6 text-lagoon-700 md:flex-row md:items-center md:justify-between md:gap-6" data-testid="client-banner" data-client={client.orgId}>
      <div className="flex min-w-0 items-start gap-3">
        <Building2 aria-hidden size={20} strokeWidth={1.75} className="mt-0.5 shrink-0" />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-card break-words">{t('console.banner', { client: client.name })}</p>
          <p className="max-w-reading text-label font-normal">
            {client.officerName === null ? t('console.bannerBodyUnnamed', { client: client.name }) : t('console.bannerBody', { client: client.name, officer: client.officerName })}
          </p>
        </div>
      </div>
      <div className="shrink-0">
        <ActionButton action={backAction} label={t('console.back')} pendingLabel={t('console.leaving')} variant="secondary" icon={<ArrowLeft aria-hidden size={20} strokeWidth={1.75} />} testId="back-to-desk" />
      </div>
    </section>
  )
}

/** A back link at the top of a page, quiet, with its arrow. */
export function DeskBackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link asChild quiet className="text-label">
      <NextLink href={href} className="inline-flex items-center gap-2 self-start">
        <ArrowLeft aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
        {children}
      </NextLink>
    </Link>
  )
}

/** The service target in words: "Not set" until the owner sets one. */
export function targetWords(t: DeskT, target: DeskClientService['target']): { value: string; note: string | null; tone: 'cleared' | 'hold' | 'progress' } {
  if (target.state === 'not_set') return { value: t('service.targetNotSet'), note: t('service.targetHint'), tone: 'progress' }
  const value = t('service.targetDays', plural(target.openItemBusinessDays))
  if (target.met === null) return { value, note: null, tone: 'progress' }
  return target.met ? { value, note: t('service.targetMet'), tone: 'cleared' } : { value, note: t('service.targetOutside', plural(target.outside)), tone: 'hold' }
}

/** One client's service as label and value pairs: open, overdue, not confirmed, last activity, target. */
export function ServiceFacts({ t, service, testId }: { t: DeskT; service: DeskClientService; testId?: string }) {
  const closed = <span className="text-ink-2">{t('service.closed')}</span>
  const count = (value: number | null) => (value === null ? closed : <span className="tabular-nums">{plural(value).n}</span>)
  const target = targetWords(t, service.target)
  const queue: [string, ReactNode][] = service.open === null ? [[t('service.queue'), closed]] : [[t('service.open'), count(service.open)], [t('service.overdue'), count(service.overdue)]]
  const items: [string, ReactNode][] = [
    ...queue,
    ...(service.notConfirmed !== null && service.notConfirmed > 0 ? ([[t('service.notConfirmed'), count(service.notConfirmed)]] as [string, ReactNode][]) : []),
    [t('service.lastActivity'), service.lastActivityAt === null ? <span className="text-ink-2">{t('service.noActivity')}</span> : <span className="tabular-nums">{formatDateTime(service.lastActivityAt)}</span>],
    [
      t('service.target'),
      <span key="target" className="flex flex-col gap-1" data-testid="service-target" data-state={service.target.state}>
        <span>{target.value}</span>
        {target.note === null ? null : <span className="text-caption text-ink-2">{target.note}</span>}
      </span>,
    ],
  ]
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]" data-testid={testId}>
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-col gap-1 sm:contents">
          <dt className="text-label font-normal text-ink-2">{label}</dt>
          <dd className="min-w-0 text-body break-words text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Whether this officer is the client's named officer or assists: icon plus label. */
export function RolePill({ t, named }: { t: DeskT; named: boolean }) {
  return (
    <span className="inline-flex self-start" data-testid="role">
      <StatusPill size="sm" status={named ? 'cleared' : 'progress'} label={named ? t('home.roleNamed') : t('home.roleAssisting')} />
    </span>
  )
}

/** What the desk did for a client, newest first, each with the officer's own name. */
export function ActivityList({ t, activity, empty }: { t: DeskT; activity: readonly DeskActivity[]; empty: string }) {
  if (activity.length === 0) return <p className="text-body text-ink-2">{empty}</p>
  return (
    <ol className="flex flex-col gap-6" data-testid="desk-activity">
      {activity.map((row) => (
        <li key={row.id} className="flex items-start gap-3 rounded-evidence bg-mist p-4">
          {row.action === 'console_opened' ? <Clock aria-hidden size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-ink-2" /> : <CircleCheck aria-hidden size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-cleared-700" />}
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-label text-ink">{t(`activity.${row.action}`)}</p>
            <p className="text-caption text-ink-2 tabular-nums">{t('activity.line', { name: row.officerName ?? t('client.someone'), when: formatDateTime(row.at) })}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}
