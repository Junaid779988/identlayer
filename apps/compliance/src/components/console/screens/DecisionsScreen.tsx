import { ArcsIllustration, EmptyState, Link, RowCard, StatusPill } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { actorName, dealTitle, RatingTag, Section, SubjectStatus } from '@/components/console/parts'
import { formatDateTime, plural } from '@/i18n/format'
import type { ConsoleScope } from '@/components/console/scope'
import { decisionsForOfficer } from '@/server/usecases'
import { flagSort, ratingSort } from '@/components/console/sort-values'
import { ConsoleTable, DenseHeader, DenseModeProvider, type ConsoleRow } from '@/components/console/DenseMode'
import { consoleViewFor, saveConsoleView, tableWords, DenseSwitch } from '@/components/console/dense'


const DECISION_STATUS = { proceed: 'cleared', proceed_after_enhanced_checks: 'cleared', decline: 'declined', exit_relationship: 'declined', hold: 'hold' } as const

/** The decisions list: deals waiting for the named officer's decision, and the decisions on record. */
export async function DecisionsScreen({ scope }: { scope: ConsoleScope }) {
  const { waiting, recorded } = await decisionsForOfficer(scope.ctx)
  const t = await getTranslations('console')
  const c = await getTranslations('common')
  const ready = waiting.filter((item) => item.ready)

  const none = <span className="text-ink-2">{t('dense.none')}</span>
  const recommendation = (item: (typeof waiting)[number]): string =>
    !item.ready ? t('decisions.notReady') : item.recommendation === 'blocked' && item.blockers > 0 ? t('decisions.blockedCount', plural(item.blockers)) : t(`decisions.recommendation.${item.recommendation}`)
  /* The dense tables: the same facts as the row cards (brief 6.7). */
  const waitingRows: ConsoleRow[] = waiting.map((item) => {
    const deal = dealTitle(t, c, item.deal)
    const names = item.parties.map((party) => party.name).join(', ')
    const advice = recommendation(item)
    return {
      id: item.deal.dealId,
      cells: {
        deal: { node: <span className="font-medium">{deal}</span>, sort: deal },
        parties: { node: names === '' ? t('decisions.noParties') : <span className="block max-w-64 truncate">{names}</span>, sort: names },
        recommendation: { node: advice, sort: advice },
        rating: { node: <RatingTag t={t} rating={item.rating} />, sort: ratingSort(item.rating) },
        status: { node: item.onHold ? <SubjectStatus t={t} status="on_hold" /> : none, sort: flagSort(item.onHold) },
        open: {
          node: (
            <Link asChild className="text-label">
              <NextLink href={`${scope.base}/decisions/${encodeURIComponent(item.deal.dealId)}`}>
                {item.ready ? t('action.decide') : t('action.open')}
                <span className="sr-only">{t('action.about', { what: deal })}</span>
              </NextLink>
            </Link>
          ),
        },
      },
    }
  })
  const recordedRows: ConsoleRow[] = recorded.map((row) => {
    const subject = row.deal ? dealTitle(t, c, row.deal) : (row.partyName ?? t('item.unknownParty'))
    const officer = actorName(t, row.officer)
    return {
      id: row.id,
      cells: {
        deal: { node: <span className="font-medium">{subject}</span>, sort: subject },
        decision: { node: <StatusPill size="sm" status={DECISION_STATUS[row.decision]} label={t(`decisions.kind.${row.decision}`)} />, sort: row.decision },
        reason: { node: <span className="block max-w-reading break-words whitespace-normal">{row.reason}</span>, sort: row.reason },
        officer: { node: officer, sort: officer },
        at: { node: formatDateTime(row.at), sort: row.at },
      },
    }
  })

  const listView = await consoleViewFor(scope)
  return (
    <DenseModeProvider initialView={listView} saveView={saveConsoleView(scope)}>
    <div className="flex flex-col gap-16">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <DenseHeader title={t('decisions.title')} subtitle={t('decisions.subtitle', plural(ready.length))} toggleLabel={t('dense.toggle')} saveFailed={t('dense.notSaved')} />
      </div>
      {waiting.length === 0 && recorded.length === 0 ? (
        <EmptyState illustration={<ArcsIllustration />} message={t('decisions.empty')} />
      ) : (
        <>
          <Section id="waiting" title={t('decisions.waiting')} description={t('decisions.waitingBody')}>
            {waiting.length === 0 ? (
              <p className="text-body text-ink-2">{t('decisions.noneWaiting')}</p>
            ) : (
              <DenseSwitch
                view={listView}
                table={
                  <ConsoleTable
                    testId="decisions-waiting-table"
                    words={tableWords(t, t('dense.decisions.captionWaiting'))}
                    columns={[
                      { id: 'deal', header: t('dense.decisions.deal') },
                      { id: 'parties', header: t('dense.decisions.parties'), sortable: false },
                      { id: 'recommendation', header: t('dense.decisions.recommendation') },
                      { id: 'rating', header: t('dense.decisions.rating') },
                      { id: 'status', header: t('dense.decisions.status') },
                      { id: 'open', header: t('dense.decisions.open'), sortable: false },
                    ]}
                    rows={waitingRows}
                  />
                }
                cards={
              <ul className="flex flex-col gap-6" data-testid="decisions-waiting">
                {waiting.map((item) => (
                  <li key={item.deal.dealId}>
                    <RowCard interactive className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6" {...(item.onHold ? { status: 'hold' as const, statusLabel: t('subjectStatus.on_hold') } : {})}>
                      <div className="flex min-w-0 flex-col gap-1">
                        <p className="text-label text-ink">{dealTitle(t, c, item.deal)}</p>
                        <p className="text-body text-ink-2">{item.parties.map((party) => party.name).join(', ') || t('decisions.noParties')}</p>
                        <p className="text-caption font-normal text-ink-2">
                          {!item.ready
                            ? t('decisions.notReady')
                            : item.recommendation === 'blocked' && item.blockers > 0
                              ? t('decisions.blockedCount', plural(item.blockers))
                              : t(`decisions.recommendation.${item.recommendation}`)}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-3 md:justify-end">
                        {item.onHold ? <SubjectStatus t={t} status="on_hold" /> : null}
                        <RatingTag t={t} rating={item.rating} />
                        <Link asChild className="text-label">
                          <NextLink href={`${scope.base}/decisions/${encodeURIComponent(item.deal.dealId)}`}>
                            {item.ready ? t('action.decide') : t('action.open')}
                            <span className="sr-only">{t('action.about', { what: dealTitle(t, c, item.deal) })}</span>
                          </NextLink>
                        </Link>
                      </div>
                    </RowCard>
                  </li>
                ))}
              </ul>
                }
              />
            )}
          </Section>
          {recorded.length > 0 ? (
            <Section id="recorded" title={t('decisions.recorded')} description={t('decisions.recordedBody')}>
              <DenseSwitch
                view={listView}
                table={
                  <ConsoleTable
                    testId="decisions-recorded-table"
                    words={tableWords(t, t('dense.decisions.captionRecorded'))}
                    columns={[
                      { id: 'deal', header: t('dense.decisions.deal') },
                      { id: 'decision', header: t('dense.decisions.decision') },
                      { id: 'reason', header: t('dense.decisions.reason'), sortable: false },
                      { id: 'officer', header: t('dense.decisions.officer') },
                      { id: 'at', header: t('dense.decisions.at'), mono: true },
                    ]}
                    rows={recordedRows}
                  />
                }
                cards={
              <ol className="flex flex-col gap-6" data-testid="decisions-recorded">
                {recorded.map((row) => (
                  <li key={row.id} className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-label text-ink">{row.deal ? dealTitle(t, c, row.deal) : (row.partyName ?? t('item.unknownParty'))}</p>
                      <StatusPill size="sm" status={DECISION_STATUS[row.decision]} label={t(`decisions.kind.${row.decision}`)} />
                    </div>
                    <p className="max-w-reading text-body break-words text-ink-2">{row.reason}</p>
                    <p className="text-caption font-normal text-ink-2">{t('decisions.by', { name: actorName(t, row.officer), date: formatDateTime(row.at) })}</p>
                  </li>
                ))}
              </ol>
                }
              />
            </Section>
          ) : null}
        </>
      )}
    </div>
    </DenseModeProvider>
  )
}
