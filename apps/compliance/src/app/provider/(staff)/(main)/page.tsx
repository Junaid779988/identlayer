import { Button, EmptyState, OverlapIllustration, PageHeader, RowCard, SummaryCard } from '@identlayer/ui'
import { Plus } from 'lucide-react'
import NextLink from 'next/link'
import { formatDate, formatNumber } from '@/i18n/format'
import { engagementHref, loadEngagementWorkspace, OUTCOME_STATUS, OutcomePill, sectorWords, serviceLabel, StepTag, WorkspaceClosed } from '@/components/sectors/engagement'
import { homePathFor } from '@/server/access'
import { getPageContext } from '@/server/context'
import { engagementsForStaff } from '@/server/usecases'

export const dynamic = 'force-dynamic'

/** Staff's engagements. Each says where the client's checks stand and the outcome, nothing more. */
export default async function EngagementsPage() {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const workspace = await loadEngagementWorkspace(page.ctx)
  if (workspace === null) return <WorkspaceClosed home={homePathFor(page.user)} />
  const view = await engagementsForStaff(page.ctx)
  const t = await sectorWords(workspace.packId)

  return (
    <div className="flex flex-col gap-16" data-testid="engagements" data-pack={workspace.packId}>
      <PageHeader
        title={t('list.title')}
        subtitle={t('list.subtitle')}
        action={
          workspace.canWrite ? (
            <Button asChild>
              <NextLink href="/provider/engagements/new" data-testid="open-engagement">
                <Plus aria-hidden size={20} strokeWidth={1.75} />
                {t('list.open')}
              </NextLink>
            </Button>
          ) : undefined
        }
      />

      {/* 6 + 3 + 3 of twelve columns: summary rows are never identical tiles (brief 6.5). */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard className="md:col-span-6" tone={workspace.sector} label={t('list.withCompliance')} figure={formatNumber(view.counts.withCompliance)} />
        <SummaryCard className="md:col-span-3" tone="hold" label={t('list.checksOpen')} figure={formatNumber(view.counts.checksOpen)} />
        <SummaryCard className="md:col-span-3" tone="cleared" label={t('list.finished')} figure={formatNumber(view.counts.finished)} />
      </div>

      {view.engagements.length === 0 ? (
        <EmptyState
          illustration={<OverlapIllustration sector={workspace.sector} />}
          message={t('list.empty')}
          action={
            workspace.canWrite ? (
              <Button asChild variant="secondary">
                <NextLink href="/provider/engagements/new" data-testid="empty-open-engagement">
                  <Plus aria-hidden size={20} strokeWidth={1.75} />
                  {t('list.open')}
                </NextLink>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="flex flex-col gap-6" aria-label={t('list.listLabel')} data-testid="engagement-list">
          {view.engagements.map((item) => (
            <li key={item.engagementId}>
              <RowCard asChild status={OUTCOME_STATUS[item.outcome]} statusLabel={t(`outcome.${item.outcome}`)}>
                <NextLink href={engagementHref(item.engagementId)} data-testid="engagement-row">
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
                    <div className="flex min-w-0 flex-col gap-1">
                      <p className="text-label break-words text-ink">{item.title}</p>
                      <p className="text-label font-normal text-ink-2">{serviceLabel(t, item.serviceId)}</p>
                      <p className="text-caption font-normal text-ink-2">
                        {item.client === null ? t('list.noClient') : t('list.client', { name: item.client.name })}
                      </p>
                      <p className="text-caption font-normal text-ink-2">
                        {t('list.opened', { date: formatDate(item.createdAt) })}
                        {item.reference === null ? null : ` · ${t('list.reference', { reference: item.reference })}`}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {item.checks === null ? null : <StepTag t={t} label={t('checks.ready')} step={item.checks.readyForCompliance ? 'done' : 'open'} />}
                      <OutcomePill t={t} outcome={item.outcome} />
                    </div>
                  </div>
                </NextLink>
              </RowCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
