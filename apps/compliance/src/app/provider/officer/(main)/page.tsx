import { ICON_SIZE, EmptyState, Link, OverlapIllustration, RowCard, SummaryCard } from '@identlayer/ui'
import { Flag, ScanSearch } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { RatingTag, SubjectStatus, subjectStatus } from '@/components/console/parts'
import { ConsoleTable, DenseHeader, DenseModeProvider, type ConsoleRow } from '@/components/console/DenseMode'
import { consoleViewFor, DenseSwitch, saveConsoleView, tableWords } from '@/components/console/dense'
import { loadEngagementWorkspace, officerEngagementHref, sectorWords, serviceLabel, Tag, WorkspaceClosed } from '@/components/sectors/engagement'
import { formatDate, formatNumber, plural } from '@/i18n/format'
import { homePathFor } from '@/server/access'
import { getPageContext } from '@/server/context'
import { engagementsForOfficer } from '@/server/usecases'
import { ReassessTag } from '@/components/console/countryList'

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
  const listView = await consoleViewFor({ ctx: page.ctx })
  const rating = (value: string | null) => (value === 'low' || value === 'medium' || value === 'high' ? value : null)
  /* The dense table: one engagement per row, as the cards (brief 6.7). */
  const rows: ConsoleRow[] = view.engagements.map((row) => ({
    id: row.engagementId,
    cells: {
      title: { node: <span className="font-medium break-words">{row.title}</span>, sort: row.title },
      service: { node: serviceLabel(t, row.serviceId), sort: serviceLabel(t, row.serviceId) },
      client: { node: row.client?.name ?? <span className="text-ink-2">{c('dense.none')}</span>, sort: row.client?.name ?? '' },
      opened: { node: formatDate(row.createdAt), sort: row.createdAt },
      flags: { node: formatNumber(row.redFlags), sort: row.redFlags },
      undecided: { node: formatNumber(row.undecidedMatches), sort: row.undecidedMatches },
      rating: {
        node: (
          <span className="flex flex-wrap items-center gap-2">
            <RatingTag t={c} rating={rating(row.rating)} />
            {row.reassessment !== null ? <ReassessTag t={c} /> : null}
          </span>
        ),
        sort: `${row.reassessment !== null ? '0' : '1'}${rating(row.rating) ?? ''}`,
      },
      status: { node: <SubjectStatus t={c} status={row.status} />, sort: row.status },
      open: {
        node: (
          <Link asChild className="text-label">
            <NextLink href={officerEngagementHref(row.engagementId)}>
              {c('action.open')}
              <span className="sr-only">{c('action.about', { what: row.title })}</span>
            </NextLink>
          </Link>
        ),
      },
    },
  }))

  return (
    <DenseModeProvider initialView={listView} saveView={saveConsoleView({ surface: 'console' })}>
    <div className="flex flex-col gap-16" data-testid="officer-engagements" data-pack={workspace.packId}>
      <DenseHeader title={t('officer.title')} subtitle={t('officer.subtitle')} toggleLabel={c('dense.toggle')} saveFailed={c('dense.notSaved')} />
      {/* 6 + 3 + 3 of twelve columns: summary rows are never identical tiles (brief 6.5). */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard className="md:col-span-6" tone={workspace.sector} label={t('officer.open')} figure={formatNumber(view.counts.open)} />
        <SummaryCard className="md:col-span-3" tone="hold" label={t('officer.flagged')} figure={formatNumber(view.counts.flagged)} />
        <SummaryCard className="md:col-span-3" tone="progress" label={t('officer.matches')} figure={formatNumber(view.counts.matches)} />
      </div>
      {view.engagements.length === 0 ? (
        <EmptyState illustration={<OverlapIllustration sector={workspace.sector} />} message={t('officer.empty')} />
      ) : (
        <DenseSwitch
          view={listView}
          table={
            <ConsoleTable
              testId="officer-engagement-table"
              words={tableWords(c, t('officer.listLabel'))}
              columns={[
                { id: 'title', header: c('dense.provider.title') },
                { id: 'service', header: c('dense.provider.service') },
                { id: 'client', header: c('dense.provider.client') },
                { id: 'opened', header: c('dense.provider.opened'), mono: true },
                { id: 'flags', header: c('dense.provider.flags'), mono: true, align: 'end' },
                { id: 'undecided', header: c('dense.provider.undecided'), mono: true, align: 'end' },
                { id: 'rating', header: c('dense.provider.rating') },
                { id: 'status', header: c('dense.provider.status') },
                { id: 'open', header: c('dense.provider.open'), sortable: false },
              ]}
              rows={rows}
            />
          }
          cards={
        <ul className="flex flex-col gap-6" aria-label={t('officer.listLabel')} data-testid="officer-engagement-list">
          {view.engagements.map((row) => (
            <li key={row.engagementId}>
              <RowCard asChild status={subjectStatus(row.status)}>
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
                      <Tag tone={row.redFlags > 0 ? 'declined' : 'plain'} icon={<Flag aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>
                        {t('officer.redFlags', plural(row.redFlags))}
                      </Tag>
                      <Tag tone={row.undecidedMatches > 0 ? 'hold' : 'plain'} icon={<ScanSearch aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>
                        {t('officer.undecided', plural(row.undecidedMatches))}
                      </Tag>
                      <RatingTag t={c} rating={row.rating === 'low' || row.rating === 'medium' || row.rating === 'high' ? row.rating : null} />
                      {row.reassessment !== null ? <ReassessTag t={c} /> : null}
                      <SubjectStatus t={c} status={row.status} />
                    </div>
                  </div>
                </NextLink>
              </RowCard>
            </li>
          ))}
        </ul>
          }
        />
      )}
    </div>
    </DenseModeProvider>
  )
}
