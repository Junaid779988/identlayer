import { ICON_SIZE, Button, EmptyState, Link, OverlapIllustration, StatusPill, cx, statusIcon, type Sector, type Status } from '@identlayer/ui'
import { BookOpenText, CircleDashed, CircleHelp, CircleMinus, ScanSearch, type LucideIcon } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import type { FrameSection } from '@/components/shell/SurfaceFrame'
import { ENGAGEMENT_NAV } from '@/config/nav'
import { engagementWorkspace, UseCaseError, type Ctx, type EngagementWorkspaceView } from '@/server/usecases'

/**
 * The parts every engagement page shares, for corporate service providers
 * and for accountants and auditors alike. The copy comes from the pack's own
 * message file (csp.json or auditors.json), which have the same keys.
 */
export type EngagementPackId = EngagementWorkspaceView['packId']
export type SectorT = Awaited<ReturnType<typeof getTranslations<'csp'>>>

export async function sectorWords(packId: EngagementPackId): Promise<SectorT> {
  if (packId === 'ae.auditors') return (await getTranslations('auditors')) as unknown as SectorT
  return getTranslations('csp')
}

/** The workspace, or null when the organisation's sector has no engagement workspace open to it. */
export async function loadEngagementWorkspace(ctx: Ctx): Promise<EngagementWorkspaceView | null> {
  try {
    return await engagementWorkspace(ctx)
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'not_configured') return null
    throw error
  }
}

/** Reads a use-case, turning "not found" into null so the page can call notFound(). */
export async function orNotFound<T>(work: Promise<T>): Promise<T | null> {
  try {
    return await work
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'not_found') return null
    throw error
  }
}

/** The rail. Its section dot takes the pack's colour. */
export function engagementSections(t: SectorT, sector: Sector | null): FrameSection[] {
  return ENGAGEMENT_NAV.map((group) => ({
    id: group.id,
    label: t(`nav.${group.id}`),
    ...(group.id === 'sectionEngagements' && sector !== null ? { sector } : {}),
    items: group.items.map((item) => ({ id: item.id, href: item.href, icon: item.icon, label: t(`nav.${item.id}`), ...('requires' in item ? { requires: item.requires } : {}) })),
  }))
}

/** Shown to someone whose organisation has no engagement workspace open, with the way back to their own home. */
export async function WorkspaceClosed({ home }: { home: string }) {
  const t = await getTranslations('csp')
  return (
    <div className="flex flex-col gap-16" data-testid="engagement-closed">
      <h1 className="text-section text-ink md:text-page">{t('closed.title')}</h1>
      <EmptyState
        illustration={<OverlapIllustration sector="iris" />}
        message={t('closed.body')}
        action={
          <Button asChild variant="secondary">
            <NextLink href={home}>{t('closed.home')}</NextLink>
          </Button>
        }
      />
    </div>
  )
}

/* Status ----------------------------------------------------------------- */

/** The status an outcome shows as, on the pill and on a row's dot. "With compliance" is in progress, as on the workspace and the dealer. */
export const OUTCOME_STATUS: Record<'with_compliance' | 'cleared' | 'declined', Status> = { with_compliance: 'progress', cleared: 'cleared', declined: 'declined' }

/** The only three outcomes staff are told. */
export function OutcomePill({ t, outcome, size = 'sm' }: { t: SectorT; outcome: 'with_compliance' | 'cleared' | 'declined'; size?: 'sm' | 'md' }) {
  return <StatusPill status={OUTCOME_STATUS[outcome]} label={t(`outcome.${outcome}`)} size={size} />
}

/** A quiet tag: icon plus words. */
export function Tag({ icon, children, tone = 'plain', className, ...rest }: { icon: ReactNode; children: ReactNode; tone?: 'plain' | 'cleared' | 'hold' | 'declined'; className?: string; 'data-testid'?: string }) {
  const tones = { plain: 'bg-mist text-ink-2', cleared: 'bg-cleared-50 text-cleared-700', hold: 'bg-hold-50 text-hold-700', declined: 'bg-declined-50 text-declined-700' } as const
  return (
    <span className={cx('inline-flex h-6 max-w-full items-center gap-1 rounded-full ps-2 pe-3 text-caption whitespace-nowrap', tones[tone], className)} {...rest}>
      {icon}
      <span className="truncate">{children}</span>
    </span>
  )
}

const icon = (Icon: LucideIcon) => <Icon aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />

/**
 * How each step looks (icons pass, 10 December 2026). A step with a status
 * tone takes that status's own icon from `statusIcon` (brief 6.3): "Done" is
 * Cleared with check-circle; "Not confirmed" (`try_again`) keeps its declined
 * tone and now takes x-circle, not the retry arrow it had. "To do" and "Not
 * needed" are not statuses: plain tag, a dashed circle and a minus. "Not
 * needed" drew check-circle before, which brief 6.3 keeps for Cleared.
 */
export const STEP_LOOK = {
  done: { tone: 'cleared', Icon: statusIcon.cleared },
  open: { tone: 'plain', Icon: CircleDashed },
  try_again: { tone: 'declined', Icon: statusIcon.declined },
  not_needed: { tone: 'plain', Icon: CircleMinus },
} as const satisfies Record<string, { tone: 'plain' | 'cleared' | 'hold' | 'declined'; Icon: LucideIcon }>

/** One step of the client's checks. */
export function StepTag({ t, label, step }: { t: SectorT; label: string; step: 'done' | 'open' | 'try_again' | 'not_needed' }) {
  const look = STEP_LOOK
  const { tone, Icon } = look[step]
  return (
    <Tag tone={tone} icon={icon(Icon)} data-testid={`step-${step}`}>
      {label}: {t(`step.${step}`)}
    </Tag>
  )
}

/**
 * Whether a person's identity check passed. Staff see this, as they would see
 * it anyway. A status tint takes that status's own brief 6.3 icon: "Waiting
 * for result" sits on the hold tint, so it draws pause-circle (review of the
 * icons pass; it drew a dashed circle before).
 */
export function IdentityTag({ t, identity }: { t: SectorT; identity: 'not_started' | 'pending' | 'passed' | 'failed' }) {
  const look = { passed: { tone: 'cleared', Icon: statusIcon.cleared }, failed: { tone: 'declined', Icon: statusIcon.declined }, pending: { tone: 'hold', Icon: statusIcon.hold }, not_started: { tone: 'plain', Icon: CircleDashed } } as const
  const { tone, Icon } = look[identity]
  return (
    <Tag tone={tone} icon={icon(Icon)} data-testid={`identity-${identity}`}>
      {t('checks.identity')}: {t(`identity.${identity}`)}
    </Tag>
  )
}

/** Whether screening has run. Never what it found. */
export function ScreenedTag({ t, screened }: { t: SectorT; screened: boolean }) {
  return (
    <Tag icon={icon(ScanSearch)} data-testid={screened ? 'screened-yes' : 'screened-no'}>
      {screened ? t('screened.yes') : t('screened.no')}
    </Tag>
  )
}

/* Source ----------------------------------------------------------------- */

type SourceView =
  | { kind: 'confirmed'; requirementId: string; document: string; section: string; page: number; url: string; quote: string }
  | { kind: 'not_confirmed'; openQuestion: number; note: string }

/** Where a rule comes from. A rule with no confirmed source says "not confirmed". */
export function EngagementSource({ t, source, className }: { t: SectorT; source: SourceView | null; className?: string }) {
  if (source === null) return null
  if (source.kind === 'not_confirmed') {
    return (
      <p className={cx('flex items-start gap-1 text-caption font-normal text-ink-2', className)} data-source="not-confirmed">
        {icon(CircleHelp)}
        <span>{t('source.notConfirmed', { number: String(source.openQuestion) })}</span>
      </p>
    )
  }
  return (
    <p className={cx('flex items-start gap-1 text-caption font-normal text-ink-2', className)} data-source={source.requirementId}>
      {icon(BookOpenText)}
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

export function serviceLabel(t: SectorT, serviceId: string): string {
  return t.has(`services.${serviceId}` as never) ? t(`services.${serviceId}` as never) : serviceId
}

export const engagementHref = (id: string) => `/provider/engagements/${encodeURIComponent(id)}`
export const officerEngagementHref = (id: string) => `/provider/officer/${encodeURIComponent(id)}`
