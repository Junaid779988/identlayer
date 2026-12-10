import { ICON_SIZE, CHECKLIST_ORDER, Link, ProgressRing, StatusPill, cx, type Status } from '@identlayer/ui'
import { ChevronDown, CircleUser, Clock, Eye, Inbox, Plus, Send } from 'lucide-react'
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
    name_refused: t('formError.name_refused'),
    goods_refused: t('formError.goods_refused'),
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

/** True when the waiting tag says more than the status pill beside it ("With compliance" and "Finished" repeat the pill). */
export function waitingAddsToStatus(waitingOn: AgentWaitingOn): boolean {
  return waitingOn === 'you' || waitingOn === 'party'
}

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
      <Icon aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />
      <span className="truncate">{t(`waiting.${waitingOn}`)}</span>
    </span>
  )
}

/**
 * The four-part ring of a party's own steps. A step that is not needed is
 * passed as `notNeeded`: its quarter is left out, not filled, so the ring's
 * cobalt arcs always equal the count in its centre (`stepsDone`, which counts
 * done steps only). Before the icons pass "Not needed" filled its quarter, so
 * a party with nothing done drew a partial arc around a 0.
 */
export function PartyRing({ t, party, size = 48, showList = false }: { t: WorkspaceT; party: AgentPartyCard; size?: 48 | 64; showList?: boolean }) {
  const parts = Object.fromEntries(
    CHECKLIST_ORDER.map((key) => {
      const state = party.steps[key]
      const label = state === 'not_needed' ? `${t(`step.${key}`)}: ${t('stepState.not_needed')}` : `${t(`step.${key}`)}: ${t(`stepState.${state}`)}`
      return [key, { label, done: state === 'done', notNeeded: state === 'not_needed' }]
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

/**
 * A form the agent opens when they need it: "Add a party", "Record a payment".
 * Closed, it is one quiet control under the list it adds to, so the file reads
 * first and the forms do not take over the page. Works without script.
 */
export function FormDisclosure({
  label,
  description,
  testId,
  id,
  inEmptyState = false,
  plain = false,
  className,
  children,
}: {
  label: string
  description?: string
  testId?: string
  /** For an empty state's button to jump to and open (`EmptyStateJump`). */
  id?: string
  /**
   * The one button of an empty state (brief 6.7): the toggle sits centred
   * under the empty state's sentence and the form opens full width beneath
   * it, so an empty list shows one "Make a key", not two.
   */
  inEmptyState?: boolean
  /** Inside a card already: no second card around the form. */
  plain?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <details id={id} className={cx('group', inEmptyState && 'self-stretch text-center', className)} data-testid={testId}>
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control border border-line bg-canvas px-4 text-label font-medium text-ink hover:border-ink-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500 md:min-h-10 [&::-webkit-details-marker]:hidden">
        <Plus aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-ink-2 group-open:hidden" />
        <ChevronDown aria-hidden size={20} strokeWidth={1.75} className="hidden shrink-0 rotate-180 text-ink-2 group-open:block" />
        {label}
      </summary>
      <div className={cx('mt-4 flex flex-col gap-6', inEmptyState && 'text-start', plain ? 'max-w-sm' : 'rounded-index border border-line bg-canvas p-5 md:p-7')}>
        {description !== undefined ? <p className="max-w-reading text-body text-ink-2">{description}</p> : null}
        {children}
      </div>
    </details>
  )
}

/** A short note for people who may read but not change. */
export function ReadOnlyNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex max-w-reading items-start gap-3 self-start rounded-evidence border border-line bg-canvas p-4 text-label font-normal text-ink-2" data-testid="read-only">
      <Eye aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-ink-2" />
      <span>{children}</span>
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
