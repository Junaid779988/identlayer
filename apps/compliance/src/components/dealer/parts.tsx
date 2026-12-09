import { EmptyState, ArcsIllustration, FilesIllustration, StatusPill, type Status } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import type { FrameSection } from '@/components/shell/SurfaceFrame'
import { DEALER_NAV } from '@/config/nav'
import { formatAmount, formatDateTime } from '@/i18n/format'
import { UseCaseError, type AgentTimelineEntry } from '@/server/usecases'
import { actorName, type WorkspaceT } from '@/components/workspace/parts'
import type { FormErrorWords } from '@/components/console/OfficerForm'

export type DealerT = Awaited<ReturnType<typeof getTranslations<'dealer'>>>
export type CommonT = Awaited<ReturnType<typeof getTranslations<'common'>>>

/* Rails ----------------------------------------------------------------- */

export function dealerSections(t: DealerT, rail: keyof typeof DEALER_NAV): FrameSection[] {
  return DEALER_NAV[rail].map((group) => ({
    id: group.id,
    ...(group.labelled ? { label: t(`nav.${group.id}`) } : {}),
    ...('sector' in group && group.sector ? { sector: group.sector } : {}),
    items: group.items.map((item) => ({ id: item.id, href: item.href, icon: item.icon, label: t(`nav.${item.id}`), ...('requires' in item && item.requires ? { requires: item.requires } : {}) })),
  }))
}

/* Links ----------------------------------------------------------------- */

export const saleHref = (saleId: string): string => `/dealer/sales/${encodeURIComponent(saleId)}`
export const customerHref = (customerId: string): string => `/dealer/customers/${encodeURIComponent(customerId)}`
export const officerSaleHref = (saleId: string): string => `/dealer/officer/sales/${encodeURIComponent(saleId)}`
export const officerCustomerHref = (customerId: string): string => `/dealer/officer/customers/${encodeURIComponent(customerId)}`
export const supplierHref = (supplierId: string): string => `/dealer/officer/suppliers/${encodeURIComponent(supplierId)}`

/* Words ----------------------------------------------------------------- */

export function money(c: CommonT, value: number | null): string {
  const amount = formatAmount(value)
  return amount === null ? c('money.notSet') : c('money.aed', { amount })
}

/** The refusal words, shared with the console's own: the same codes, the same words. */
export function dealerFormErrors(c: Awaited<ReturnType<typeof getTranslations<'console'>>>): FormErrorWords {
  return {
    invalid_input: c('formError.invalid_input'),
    not_permitted: c('formError.not_permitted'),
    not_found: c('formError.not_found'),
    blocked: c('formError.blocked'),
    conflict: c('formError.conflict'),
    not_configured: c('formError.not_configured'),
    error: c('formError.error'),
  }
}

/* Record ---------------------------------------------------------------- */

/** The sale's record in the dealer's own words: a sale and a customer, not a deal and a party. */
export function dealerTimelineEntries(t: DealerT, w: WorkspaceT, entries: readonly AgentTimelineEntry[]) {
  return entries.map((entry) => ({
    id: entry.id,
    at: entry.at,
    timeLabel: formatDateTime(entry.at),
    actor: actorName(w, entry.actor),
    summary:
      entry.kind === 'decision.recorded'
        ? t(entry.outcome === 'declined' ? 'sales.timeline.decision_declined' : 'sales.timeline.decision_cleared')
        : t(`sales.timeline.${entry.kind.replace('.', '_') as 'deal_created'}`),
    hash: entry.hash,
  }))
}

/* Status ---------------------------------------------------------------- */

const SALE_STATUS: Record<'with_compliance' | 'cleared' | 'declined', Status> = { with_compliance: 'progress', cleared: 'cleared', declined: 'declined' }

export function SaleStatusPill({ t, status, size = 'sm' }: { t: DealerT; status: 'with_compliance' | 'cleared' | 'declined'; size?: 'sm' | 'md' }) {
  return <StatusPill status={SALE_STATUS[status]} label={t(`status.${status}`)} size={size} />
}

const IDENTITY: Record<'passed' | 'failed' | 'pending' | 'not_started', Status> = { passed: 'cleared', failed: 'declined', pending: 'progress', not_started: 'hold' }

export function IdentityPill({ t, identity }: { t: DealerT; identity: 'passed' | 'failed' | 'pending' | 'not_started' }) {
  return <StatusPill status={IDENTITY[identity]} label={t(`officer.identity.${identity}`)} size="sm" />
}

const REPORT: Record<'draft' | 'ready' | 'filed', Status> = { draft: 'hold', ready: 'progress', filed: 'cleared' }

export function ReportStatusPill({ t, status }: { t: DealerT; status: 'draft' | 'ready' | 'filed' }) {
  return <StatusPill status={REPORT[status]} label={t(`officer.reportStatus.${status}`)} size="sm" />
}

/* States ---------------------------------------------------------------- */

/** For any organisation the dealer workspace is not open to. Says nothing about what the workspace holds. */
export function NotAvailable({ t }: { t: DealerT }) {
  return (
    <div className="flex flex-col gap-8" data-testid="dealer-not-available">
      <h1 className="text-section text-ink md:text-page">{t('notAvailable.title')}</h1>
      <EmptyState illustration={<ArcsIllustration />} message={t('notAvailable.body')} />
    </div>
  )
}

export function NotFound({ title, body, back, testId }: { title: string; body: string; back: ReactNode; testId: string }) {
  return (
    <div className="flex flex-col gap-8" data-testid={testId}>
      {back}
      <h1 className="text-section text-ink md:text-page">{title}</h1>
      <EmptyState illustration={<FilesIllustration sector="saffron" />} message={body} />
    </div>
  )
}

export type Loaded<T> = { kind: 'ok'; data: T } | { kind: 'not_configured' } | { kind: 'not_found' }

/** Runs a page's read. A workspace that is not open, or a record that is not there, becomes a calm page; anything else is the error page. */
export async function load<T>(work: () => Promise<T>): Promise<Loaded<T>> {
  try {
    return { kind: 'ok', data: await work() }
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'not_configured') return { kind: 'not_configured' }
    if (error instanceof UseCaseError && (error.code === 'not_found' || error.code === 'invalid_input')) return { kind: 'not_found' }
    throw error
  }
}
