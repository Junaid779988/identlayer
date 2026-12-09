import { CHECKLIST_ORDER, Link, ProgressRing, StatusPill, cx, type Status } from '@identlayer/ui'
import { CircleUser, Clock, Inbox, Send } from 'lucide-react'
import type { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { formatDateTime, plural } from '@/i18n/format'
import type { AgentTimelineEntry, AgentActor, AgentDealStatus, AgentPartyCard, AgentPartyStage, AgentWaitingOn } from '@/server/usecases'
import type { FormErrorWords } from '@/components/console/OfficerForm'

export type WorkspaceT = Awaited<ReturnType<typeof getTranslations<'workspace'>>>
export type CommonT = Awaited<ReturnType<typeof getTranslations<'common'>>>

/* Words ------------------------------------------------------------------ */

export function dealTitle(c: CommonT, deal: { community: string | null; unit: string | null }): string {
  if (deal.community !== null && deal.unit !== null) return c('deal.title', { community: deal.community, unit: deal.unit })
  return deal.community ?? c('deal.untitled')
}

export function actorName(t: WorkspaceT, actor: AgentActor): string {
  return actor.kind === 'person' ? actor.name : t(`actor.${actor.kind}`)
}

export function formErrors(t: WorkspaceT): FormErrorWords {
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

export function dealHref(dealId: string): string {
  return `/app/deals/${encodeURIComponent(dealId)}`
}

export function partyHref(partyId: string): string {
  return `/app/parties/${encodeURIComponent(partyId)}`
}

/* Status ----------------------------------------------------------------- */

const DEAL_PILL: Record<AgentDealStatus, Status> = { with_compliance: 'progress', cleared: 'cleared', declined: 'declined' }

/** The only three things an agent is told about a deal's outcome. */
export function DealStatusPill({ c, status, size = 'sm' }: { c: CommonT; status: AgentDealStatus; size?: 'sm' | 'md' }) {
  return <StatusPill status={DEAL_PILL[status]} label={c(`status.${status}`)} size={size} />
}

const STAGE_PILL: Record<AgentPartyStage, Status> = {
  needs_link: 'hold',
  link_expired: 'hold',
  try_again: 'hold',
  with_party: 'progress',
  with_compliance: 'progress',
}

/** Where a party stands: built only from their link and their own steps. */
export function StagePill({ t, stage, size = 'sm' }: { t: WorkspaceT; stage: AgentPartyStage; size?: 'sm' | 'md' }) {
  return (
    <span data-testid="stage" data-stage={stage}>
      <StatusPill status={STAGE_PILL[stage]} label={t(`stage.${stage}`)} size={size} />
    </span>
  )
}

const WAITING_ICON = { you: CircleUser, party: Send, compliance: Inbox, nobody: Clock } as const

/** Who the deal waits on, as icon plus words. Not a status colour: it is a fact, not an outcome. */
export function WaitingTag({ t, waitingOn, className }: { t: WorkspaceT; waitingOn: AgentWaitingOn; className?: string }) {
  const Icon = WAITING_ICON[waitingOn]
  return (
    <span
      data-testid="waiting"
      data-waiting={waitingOn}
      className={cx(
        'inline-flex h-6 max-w-full items-center gap-1 rounded-full ps-2 pe-3 text-caption whitespace-nowrap',
        waitingOn === 'you' ? 'bg-cobalt-50 text-cobalt-700' : 'bg-mist text-ink-2',
        className,
      )}
    >
      <Icon aria-hidden size={16} strokeWidth={1.75} className="shrink-0" />
      <span className="truncate">{t(`waiting.${waitingOn}`)}</span>
    </span>
  )
}

/** The four-part ring of a party's own steps. */
export function PartyRing({ t, party, size = 48, showList = false }: { t: WorkspaceT; party: AgentPartyCard; size?: 48 | 64; showList?: boolean }) {
  const parts = Object.fromEntries(
    CHECKLIST_ORDER.map((key) => {
      const state = party.steps[key]
      const label = state === 'not_needed' ? `${t(`step.${key}`)}: ${t('stepState.not_needed')}` : `${t(`step.${key}`)}: ${t(`stepState.${state}`)}`
      return [key, { label, done: state === 'done' || state === 'not_needed' }]
    }),
  ) as Parameters<typeof ProgressRing>[0]['parts']
  return (
    <ProgressRing
      parts={parts}
      size={size}
      showList={showList}
      center={plural(party.stepsDone).n}
      summary={t('ring', { done: plural(party.stepsDone).n, total: plural(party.stepsTotal).n })}
    />
  )
}

/* Layout ----------------------------------------------------------------- */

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

/** Label and value pairs. Values wrap: nothing is cut short. */
export function Facts({ items, className }: { items: readonly (readonly [string, ReactNode])[]; className?: string }) {
  return (
    <dl className={cx('grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]', className)}>
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-label font-normal text-ink-2">{label}</dt>
          <dd className="min-w-0 text-body break-words text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link asChild quiet className="self-start text-label">
      <NextLink href={href}>{children}</NextLink>
    </Link>
  )
}

/** A short note for people who may read but not change. */
export function ReadOnlyNote({ children }: { children: ReactNode }) {
  return (
    <p className="max-w-reading rounded-evidence bg-mist p-4 text-label font-normal text-ink-2" data-testid="read-only">
      {children}
    </p>
  )
}

export function linkLine(t: WorkspaceT, link: AgentPartyCard['link']): string | null {
  if (link === null) return null
  return `${t('deal.linkSent', { date: formatDateTime(link.sentAt) })}. ${link.open ? t('deal.linkOpenUntil', { date: formatDateTime(link.expiresAt) }) : t('deal.linkExpiredOn', { date: formatDateTime(link.expiresAt) })}`
}

/* Timeline ---------------------------------------------------------------- */

function timelineSummary(t: WorkspaceT, entry: AgentTimelineEntry): string {
  if (entry.kind === 'decision.recorded') return t(entry.outcome === 'declined' ? 'timeline.decision_declined' : 'timeline.decision_cleared')
  return t(`timeline.${entry.kind.replace('.', '_') as 'deal_created'}`)
}

export function timelineEntries(t: WorkspaceT, entries: readonly AgentTimelineEntry[]) {
  return entries.map((entry) => ({
    id: entry.id,
    at: entry.at,
    timeLabel: formatDateTime(entry.at),
    actor: actorName(t, entry.actor),
    summary: timelineSummary(t, entry),
    hash: entry.hash,
  }))
}

