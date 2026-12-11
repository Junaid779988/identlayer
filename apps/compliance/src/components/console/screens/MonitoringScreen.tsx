import { ICON_SIZE, ArcsIllustration, EmptyState, Link, RowCard, StatusPill, SummaryCard } from '@identlayer/ui'
import { CircleHelp } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OfficerForm } from '@/components/console/OfficerForm'
import { dealTitle, formErrors, listName, matchHref, Section, SourceCite, Tag } from '@/components/console/parts'
import { formatDateTime, plural } from '@/i18n/format'
import { monitoringForOfficer } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'
import { ProviderAlertsSection } from '@/components/console/ProviderPanel'
import { ConsoleTable, DenseHeader, DenseModeProvider, type ConsoleRow } from '@/components/console/DenseMode'
import { consoleViewFor, DenseSwitch, saveConsoleView, tableWords } from '@/components/console/dense'
import { withMatchReturn } from '@/config/return-paths'

export async function MonitoringScreen({ scope }: { scope: ConsoleScope }) {
  const view = await monitoringForOfficer(scope.ctx)
  const t = await getTranslations('console')
  const c = await getTranslations('common')
  const behind = view.rows.filter((row) => row.behind).length
  const found = view.rows.reduce((sum, row) => sum + row.newMatches.length + row.changedMatches.length, 0)

  const listView = await consoleViewFor(scope)

  /* The dense table: one row per party and list, as the cards (brief 6.7). */
  const rowStatus = (row: (typeof view.rows)[number]) => (row.behind ? 'hold' : row.newMatches.length + row.changedMatches.length > 0 ? 'progress' : 'cleared')
  const rowLabel = (row: (typeof view.rows)[number]) =>
    row.behind ? t('monitoring.rowBehind') : row.newMatches.length + row.changedMatches.length > 0 ? t('monitoring.rowFound') : t('monitoring.rowSame')
  const tableRows: ConsoleRow[] = view.rows.map((row) => {
    const found = row.newMatches.length + row.changedMatches.length
    const about = row.customer ? t('matches.ownerOf', { party: row.partyName, customer: row.customer.name }) : dealTitle(t, c, row.deal)
    const first = [...row.newMatches, ...row.changedMatches][0]
    return {
      id: `${row.partyId}:${row.listId}`,
      cells: {
        party: {
          node: (
            <Link asChild inline>
              <NextLink href={`${scope.base}/parties/${encodeURIComponent(row.partyId)}`}>{row.partyName}</NextLink>
            </Link>
          ),
          sort: row.partyName,
        },
        about: { node: about, sort: about },
        list: { node: listName(t, row.list), sort: listName(t, row.list) },
        screened: { node: formatDateTime(row.screenedAt), sort: row.screenedAt },
        found: { node: plural(found).n, sort: found },
        waiting: { node: plural(row.stillWaiting).n, sort: row.stillWaiting },
        status: { node: <StatusPill size="sm" status={rowStatus(row)} label={rowLabel(row)} />, sort: rowLabel(row) },
        open: {
          node:
            first === undefined ? (
              <span className="text-ink-2">{t('dense.none')}</span>
            ) : (
              <Link asChild className="text-label">
                <NextLink href={withMatchReturn(matchHref(row.partyId, first.listEntryReference, scope.base), `${scope.base}/monitoring`)}>
                  {t('action.review')}
                  <span className="sr-only">{t('action.about', { what: first.entryName })}</span>
                </NextLink>
              </Link>
            ),
        },
      },
    }
  })

  return (
    <DenseModeProvider initialView={listView} saveView={saveConsoleView(scope)}>
    <div className="flex flex-col gap-16">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <DenseHeader title={t('monitoring.title')} subtitle={t('monitoring.subtitle', plural(behind))} toggleLabel={t('dense.toggle')} saveFailed={t('dense.notSaved')} />
      </div>

      {/* 6 + 3 + 3 of twelve columns (brief 6.5). */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard className="md:col-span-6" tone={behind > 0 ? 'hold' : 'cleared'} label={t('monitoring.summary.behind')} figure={plural(behind).n} data-testid="count-behind" />
        <SummaryCard className="md:col-span-3" tone="lagoon" label={t('monitoring.summary.found')} figure={plural(found).n} />
        <SummaryCard className="md:col-span-3" tone="lagoon" label={t('monitoring.summary.lists')} figure={plural(view.lists.length).n} />
      </div>

      {view.rule ? (
        <div className="flex max-w-reading flex-col gap-2">
          <p className="text-body text-ink">{view.rule.text}</p>
          <SourceCite t={t} source={view.rule.source} />
        </div>
      ) : null}

      <Section id="lists" title={t('monitoring.lists')} description={t('monitoring.listsBody')}>
        {!view.ownScreening ? (
          <p className="max-w-reading text-body text-ink-2" data-testid="no-lists">
            {t('monitoring.noLists')}
          </p>
        ) : (
          <ul className="flex flex-col gap-6" data-testid="monitored-lists">
            {view.lists.map((list) => (
              <li key={list.listId} className="flex flex-col gap-3 rounded-row border border-line bg-canvas p-4 md:flex-row md:items-start md:justify-between md:gap-6">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-label text-ink">{listName(t, list.list)}</p>
                  <p className="text-caption font-normal text-ink-2">{t('monitoring.listEntries', plural(list.entries))} {t('monitoring.listFetched', { date: formatDateTime(list.fetchedAt) })}</p>
                  <p className="text-caption font-normal text-ink-2">
                    {t('monitoring.version')} <span className="font-mono break-all">{list.versionHash}</span>
                  </p>
                </div>
                <StatusPill
                  size="sm"
                  status={list.behind > 0 ? 'hold' : 'cleared'}
                  label={list.behind > 0 ? t('monitoring.listBehind', plural(list.behind)) : t('monitoring.listUpToDate', plural(list.upToDate))}
                />
              </li>
            ))}
          </ul>
        )}
        {view.notWatched.length > 0 ? (
          <ul className="flex flex-col gap-6" data-testid="lists-not-watched">
            {view.notWatched.map((list) => (
              <li key={list.listId} className="flex flex-col gap-3 rounded-row border border-line bg-canvas p-4 md:flex-row md:items-start md:justify-between md:gap-6" data-list={list.listId}>
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-label text-ink">{list.name}</p>
                  <p className="max-w-reading text-caption font-normal text-ink-2">
                    {t('monitoring.notWatchedBody')} {list.openQuestion === null ? t('monitoring.notWatchedNoQuestion') : t('monitoring.notWatchedQuestion', { number: String(list.openQuestion) })}
                  </p>
                </div>
                <Tag icon={<CircleHelp aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>{t('monitoring.notWatched')}</Tag>
              </li>
            ))}
          </ul>
        ) : null}
        {view.ownScreening && view.canPrepare ? (
          <OfficerForm
            testId="rescreen-form"
            action={scope.actions.rescreen}
            intro={<p className="max-w-reading text-body text-ink-2">{behind > 0 ? t('monitoring.rescreen.body') : t('monitoring.rescreen.bodyNone')}</p>}
            submit={t('monitoring.rescreen.submit')}
            submitting={t('monitoring.rescreen.submitting')}
            done={t('monitoring.rescreen.done')}
            errors={formErrors(t)}
            buttonVariant="secondary"
            fields={[]}
          />
        ) : null}
      </Section>

      <ProviderAlertsSection scope={scope} />

      <Section id="results" title={t('monitoring.results')} description={t('monitoring.resultsBody')}>
        {view.rows.length === 0 ? (
          <EmptyState illustration={<ArcsIllustration />} message={t('monitoring.empty')} />
        ) : (
          <DenseSwitch
            view={listView}
            table={
              <ConsoleTable
                testId="monitoring-table"
                words={tableWords(t, t('dense.monitoring.caption'))}
                columns={[
                  { id: 'party', header: t('dense.monitoring.party') },
                  { id: 'about', header: t('dense.monitoring.about') },
                  { id: 'list', header: t('dense.monitoring.list') },
                  { id: 'screened', header: t('dense.monitoring.screened'), mono: true },
                  { id: 'found', header: t('dense.monitoring.found'), mono: true, align: 'end' },
                  { id: 'waiting', header: t('dense.monitoring.waiting'), mono: true, align: 'end' },
                  { id: 'status', header: t('dense.monitoring.status') },
                  { id: 'open', header: t('dense.monitoring.open'), sortable: false },
                ]}
                rows={tableRows}
              />
            }
            cards={
          <ul className="flex flex-col gap-6" data-testid="rescreen-rows">
            {view.rows.map((row) => (
              <li key={`${row.partyId}:${row.listId}`} data-behind={row.behind ? 'yes' : 'no'}>
                <RowCard className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-label text-ink">
                      <Link asChild inline>
                        <NextLink href={`${scope.base}/parties/${encodeURIComponent(row.partyId)}`}>{row.partyName}</NextLink>
                      </Link>
                    </p>
                    <p className="text-body text-ink-2">
                      {row.customer ? t('matches.ownerOf', { party: row.partyName, customer: row.customer.name }) : dealTitle(t, c, row.deal)}
                    </p>
                    <p className="text-caption font-normal text-ink-2">{t('monitoring.screened', { list: listName(t, row.list), date: formatDateTime(row.screenedAt) })}</p>
                    {[...row.newMatches.map((match) => ({ match, isNew: true })), ...row.changedMatches.map((match) => ({ match, isNew: false }))].map(({ match, isNew }) => (
                      <p key={`${isNew ? 'new' : 'changed'}:${match.listEntryReference}`} className="text-body text-ink">
                        {isNew ? t('monitoring.newMatch', { entry: match.entryName }) : t('monitoring.changedMatch', { entry: match.entryName })}{' '}
                        <Link asChild inline>
                          <NextLink href={withMatchReturn(matchHref(row.partyId, match.listEntryReference, scope.base), `${scope.base}/monitoring`)}>
                            {t('action.review')}
                            <span className="sr-only">{t('action.about', { what: match.entryName })}</span>
                          </NextLink>
                        </Link>
                      </p>
                    ))}
                    <p className="text-caption font-normal text-ink-2">
                      {t('monitoring.waiting', plural(row.stillWaiting))} {t('monitoring.decided', plural(row.alreadyDecided))} {t('monitoring.gone', plural(row.noLongerMatching))}
                    </p>
                  </div>
                  <StatusPill size="sm" status={rowStatus(row)} label={rowLabel(row)} />
                </RowCard>
              </li>
            ))}
          </ul>
            }
          />
        )}
      </Section>
    </div>
    </DenseModeProvider>
  )
}
