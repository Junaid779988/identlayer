import { StatusPill, cx, focusRing, type Status } from '@identlayer/ui'
import { ChevronDown, CircleHelp, SignalHigh, SignalLow, SignalMedium } from 'lucide-react'
import type { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { SourceCite, Tag, type ConsoleT } from '@/components/console/parts'
import type { FormErrorWords } from '@/components/console/OfficerForm'
import { plural } from '@/i18n/format'
import type { ActorView, SourceView } from '@/server/usecases'

export type ProgrammeT = Awaited<ReturnType<typeof getTranslations<'programme'>>>

/* Words ------------------------------------------------------------------- */

export function personName(t: ProgrammeT, actor: ActorView | null): string {
  if (actor === null) return t('shared.unnamed')
  if (actor.kind === 'person') return actor.name
  return t('shared.unnamed')
}

export function programmeErrors(t: ProgrammeT): FormErrorWords {
  return {
    invalid_input: t('shared.error.invalid_input'),
    not_permitted: t('shared.error.not_permitted'),
    not_found: t('shared.error.not_found'),
    blocked: t('shared.error.blocked'),
    conflict: t('shared.error.conflict'),
    not_configured: t('shared.error.not_configured'),
    error: t('shared.error.error'),
  }
}

/* Sources ----------------------------------------------------------------- */

/**
 * The rows behind a rule, folded away under one quiet line so the page stays
 * calm. Every row opens to its document, section and page.
 */
export function Sources({ t, ct, sources: given, className }: { t: ProgrammeT; ct: ConsoleT; sources: readonly SourceView[]; className?: string }) {
  /* The same row can back two rules shown together: cite it once. */
  const sources = given.filter((source, index) => source.kind !== 'confirmed' || given.findIndex((other) => other.kind === 'confirmed' && other.requirementId === source.requirementId) === index)
  if (sources.length === 0) return null
  return (
    <details className={cx('group flex flex-col gap-2', className)} data-sources={sources.map((source) => (source.kind === 'confirmed' ? source.requirementId : 'unconfirmed')).join(' ')}>
      <summary className={cx('inline-flex w-fit cursor-pointer list-none items-center gap-1 rounded-control text-caption text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden', focusRing)}>
        <ChevronDown aria-hidden size={16} strokeWidth={1.75} className="shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
        {t('shared.sources')}
        <span className="font-normal">({t('shared.sourcesCount', plural(sources.length))})</span>
      </summary>
      <div className="mt-2 flex flex-col gap-2 border-s border-line ps-4">
        {sources.map((source, index) => (
          <SourceCite key={source.kind === 'confirmed' ? source.requirementId : `q${index}`} t={ct} source={source} />
        ))}
      </div>
    </details>
  )
}

export function NotConfirmed({ children, ...rest }: { children: ReactNode; 'data-testid'?: string }) {
  return (
    <Tag icon={<CircleHelp aria-hidden size={16} strokeWidth={1.75} className="shrink-0" />} {...rest}>
      {children}
    </Tag>
  )
}

/* Ratings ----------------------------------------------------------------- */

const LEVEL_ICON = { low: SignalLow, medium: SignalMedium, high: SignalHigh } as const
const LEVEL_TONE = { low: 'cleared', medium: 'hold', high: 'declined' } as const

/** A business risk rating, icon plus words. */
export function LevelTag({ t, level }: { t: ProgrammeT; level: 'low' | 'medium' | 'high' | null }) {
  if (level === null) return <Tag icon={<CircleHelp aria-hidden size={16} strokeWidth={1.75} className="shrink-0" />}>{t('shared.notRated')}</Tag>
  const Icon = LEVEL_ICON[level]
  return (
    <Tag tone={LEVEL_TONE[level]} data-testid={`level-${level}`} icon={<Icon aria-hidden size={16} strokeWidth={1.75} className="shrink-0" />}>
      {t('shared.levelTag', { level: t(`shared.level.${level}`) })}
    </Tag>
  )
}

/** The same rating, large, for a summary card: words first, the icon beside them. */
export function LevelHeadline({ t, level }: { t: ProgrammeT; level: 'low' | 'medium' | 'high' }) {
  const Icon = LEVEL_ICON[level]
  return (
    <p className="flex items-center gap-2 text-card" data-testid={`level-${level}`}>
      <Icon aria-hidden size={24} strokeWidth={1.75} className="shrink-0" />
      {t('shared.levelTag', { level: t(`shared.level.${level}`) })}
    </p>
  )
}

/* Status ------------------------------------------------------------------ */

const POLICY_STATUS: Record<'missing' | 'review_overdue' | 'awaiting_approval' | 'review_due_soon' | 'approved', Status> = {
  missing: 'declined',
  review_overdue: 'declined',
  awaiting_approval: 'progress',
  review_due_soon: 'hold',
  approved: 'cleared',
}

export function PolicyStatus({ t, status, size = 'sm' }: { t: ProgrammeT; status: keyof typeof POLICY_STATUS; size?: 'sm' | 'md' }) {
  return (
    <span data-policy-status={status} className="inline-flex">
      <StatusPill status={POLICY_STATUS[status]} label={t(`policies.status.${status}`)} size={size} />
    </span>
  )
}

const TRAINING_STATUS: Record<'overdue' | 'outstanding' | 'complete', Status> = { overdue: 'declined', outstanding: 'hold', complete: 'cleared' }

export function TrainingStatus({ t, status, size = 'sm' }: { t: ProgrammeT; status: 'overdue' | 'outstanding' | 'complete' | 'not_required'; size?: 'sm' | 'md' }) {
  if (status === 'not_required') {
    return (
      <span data-training-status={status} className="inline-flex">
        <NotConfirmed>{t('training.status.not_required')}</NotConfirmed>
      </span>
    )
  }
  return (
    <span data-training-status={status} className="inline-flex">
      <StatusPill status={TRAINING_STATUS[status]} label={t(`training.status.${status}`)} size={size} />
    </span>
  )
}
