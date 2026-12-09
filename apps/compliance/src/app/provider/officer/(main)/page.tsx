import { EmptyState, OverlapIllustration, PageHeader, RowCard, SummaryCard } from '@identlayer/ui'
import { Flag, ScanSearch } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { RatingTag, SubjectStatus } from '@/components/console/parts'
import { loadEngagementWorkspace, officerEngagementHref, sectorWords, serviceLabel, Tag, WorkspaceClosed } from '@/components/sectors/engagement'
import { formatDate, formatNumber, plural } from '@/i18n/format'
import { homePathFor } from '@/server/access'
import { getPageContext } from '@/server/context'
import { engagementsForOfficer } from '@/server/usecases'

export const dynamic = 'force-dynamic'

/** The officer's engagement files: every engagement, with the red flags, ratings and matches staff never see. */
export default async function OfficerEngagementsPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  const workspace = await loadEngagementWorkspace(page.ctx)
  if (workspace === null) return <WorkspaceClosed home={homePathFor(page.user)} />
  const view = await engagementsForOfficer(page.ctx)
  const t = await sectorWords(workspace.packId)
  const c = await getTranslations('console')

  return (
    <div className="flex flex-col gap-12" data-testid="officer-engagements" data-pack={workspace.packId}>
      <PageHeader title={t('officer.title')} subtitle={t('officer.subtitle')} />
      {/* 6 + 3 + 3 of twelve columns: summary rows are never identical tiles (brief 6.5). */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard className="md:col-span-6" tone={workspace.sector} label={t('officer.open')} figure={formatNumber(view.counts.open)} />
        <SummaryCard className="md:col-span-3" tone="hold" label={t('officer.flagged')} figure={formatNumber(view.counts.flagged)} />
        <SummaryCard className="md:col-span-3" tone="progress" label={t('officer.matches')} figure={formatNumber(view.counts.matches)} />
      </div>
      {view.engagements.length === 0 ? (
        <EmptyState illustration={<OverlapIllustration sector={workspace.sector} />} message={t('officer.empty')} />
      ) : (
        <ul className="flex flex-col gap-3" aria-label={t('officer.listLabel')} data-testid="officer-engagement-list">
          {view.engagements.map((row) => (
            <li key={row.engagementId}>
              <RowCard asChild status={row.status === 'cleared' ? 'cleared' : row.status === 'declined' ? 'declined' : 'hold'}>
                <NextLink href={officerEngagementHref(row.engagementId)} data-testid="officer-engagement-row">
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
                    <div className="flex min-w-0 flex-col gap-1">
                      <p className="text-label break-words text-ink">{row.title}</p>
                      <p className="text-label font-normal text-ink-2">{serviceLabel(t, row.serviceId)}</p>
                      <p className="text-caption font-normal text-ink-2">
                        {row.client === null ? t('list.noClient') : t('list.client', { name: row.client.name })} · {t('list.opened', { date: formatDate(row.createdAt) })}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Tag tone={row.redFlags > 0 ? 'declined' : 'plain'} icon={<Flag aria-hidden size={16} strokeWidth={1.75} className="shrink-0" />}>
                        {t('officer.redFlags', plural(row.redFlags))}
                      </Tag>
                      <Tag tone={row.undecidedMatches > 0 ? 'hold' : 'plain'} icon={<ScanSearch aria-hidden size={16} strokeWidth={1.75} className="shrink-0" />}>
                        {t('officer.undecided', plural(row.undecidedMatches))}
                      </Tag>
                      <RatingTag t={c} rating={row.rating === 'low' || row.rating === 'medium' || row.rating === 'high' ? row.rating : null} />
                      <SubjectStatus t={c} status={row.status} />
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
