import { EmptyState, Link, matchStatus, OverlapIllustration, StatusPill } from '@identlayer/ui'
import { OpenedRowCard, OpensRecord } from '@/components/shell/OpenedCard'
import { callStandingView } from '@/components/console/callStanding'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { actorName, DeadlineBadge, listName, matchHref, Section, type ConsoleT } from '@/components/console/parts'
import { sectorNouns, type SectorNouns } from '@/components/console/sectorNouns'
import { formatDate, plural } from '@/i18n/format'
import type { ConsoleScope } from '@/components/console/scope'
import { matchesForOfficer, type MatchSummary } from '@/server/usecases'
import { ConsoleTable, DenseHeader, DenseModeProvider, type ConsoleColumn, type ConsoleRow } from '@/components/console/DenseMode'
import { consoleViewFor, deadlineSort, saveConsoleView, tableWords, DenseSwitch } from '@/components/console/dense'


function who(t: ConsoleT, match: MatchSummary): string {
  return match.customer === null ? match.partyName : t('matches.ownerOf', { party: match.partyName, customer: match.customer.name })
}

/**
 * "Needs a new call" on a waiting card, drawn as a status (icon plus label) as
 * the table, the party page, the dealer files and the review draw it, with the
 * earlier call kept visible beside it (leftovers pass, 11 December 2026; was a
 * caption sentence).
 */
function EarlierCall({ t, match }: { t: ConsoleT; match: MatchSummary }) {
  const view = callStandingView(match.standing, match.decision?.decision ?? null)
  if (view.earlierCall === null) return null
  return (
    <div className="flex flex-col items-start gap-1" data-testid="needs-new-call" data-earlier-call={view.earlierCall}>
      <StatusPill size="sm" status={matchStatus[view.state]} label={t(view.label)} />
      <span className="text-caption font-normal text-ink-2">{t('review.earlierCall', { call: t(`matches.call.${view.earlierCall}`) })}</span>
    </div>
  )
}

/** The call on a decided card, through the same reading (a decided match's call is in force). */
function DecidedCall({ t, match }: { t: ConsoleT; match: MatchSummary }) {
  const view = callStandingView(match.standing, match.decision?.decision ?? null)
  if (view.waiting) return null
  return <StatusPill size="sm" status={matchStatus[view.state]} label={t(view.label)} />
}

/** One match as a dense table row: the same facts as its row card. */
function matchRow(t: ConsoleT, nouns: SectorNouns, base: string, match: MatchSummary, decided: boolean): ConsoleRow {
  const name = who(t, match)
  const view = callStandingView(match.standing, match.decision?.decision ?? null)
  const list = listName(t, match.list)
  const deal = nouns.title(match.deal)
  const strength = match.band === 'strong' ? t('dense.matches.strong') : t('dense.matches.possible')
  return {
    id: `${match.partyId}:${match.listEntryReference}`,
    cells: {
      who: { node: <span className="font-medium">{name}</span>, sort: name },
      list: { node: list, sort: list },
      entry: { node: match.entryName, sort: match.entryName },
      strength: { node: strength, sort: match.band === 'strong' ? 0 : 1 },
      deal: { node: deal, sort: deal },
      deadline: { node: <DeadlineBadge t={t} deadline={match.deadline} align="start" />, sort: deadlineSort(match.deadline) },
      /* Calls pass: one reading of the standing (callStandingView). A match whose entry changed since its call waits again as "Needs a new call", the earlier call named beside it. */
      call: view.earlierCall !== null
        ? {
            node: (
              <span className="flex flex-col items-start gap-1">
                <StatusPill size="sm" status={matchStatus[view.state]} label={t(view.label)} />
                <span className="text-caption font-normal text-ink-2">{t('review.earlierCall', { call: t(`matches.call.${view.earlierCall}`) })}</span>
              </span>
            ),
            sort: 'needs_new_call',
          }
        : !view.waiting
        ? { node: <StatusPill size="sm" status={matchStatus[view.state]} label={t(view.label)} />, sort: view.state }
        : { node: <span className="text-ink-2">{t('dense.none')}</span>, sort: '' },
      decided: match.decision
        ? { node: t('matches.decidedBy', { name: actorName(t, match.decision.decidedBy), date: formatDate(match.decision.decidedAt) }), sort: match.decision.decidedAt }
        : { node: <span className="text-ink-2">{t('dense.none')}</span>, sort: '' },
      open: {
        node: (
          <Link asChild className="text-label">
            <NextLink href={matchHref(match.partyId, match.listEntryReference, base)}>
              {decided ? t('action.open') : t('action.review')}
              <span className="sr-only">{t('action.about', { what: name })}</span>
            </NextLink>
          </Link>
        ),
      },
    },
  }
}

/** The possible matches list: waiting for the named officer's call, and decided. */
export async function MatchesScreen({ scope }: { scope: ConsoleScope }) {
  const { waiting, decided } = await matchesForOfficer(scope.ctx)
  const t = await getTranslations('console')
  /* Sector pass: the record a match is on reads as a deal, a sale or an engagement (components/console/sectorNouns.ts). */
  const nouns = await sectorNouns(scope)

  const column = (id: string, sortable = true): ConsoleColumn => ({ id, header: id === 'deal' ? nouns.record : t(`dense.matches.${id}` as 'dense.matches.who'), sortable })
  const waitingColumns = [column('who'), column('list'), column('entry'), column('strength'), column('deal'), column('deadline'), ...(waiting.some((match) => match.standing.state === 'needs_new_call') ? [column('call')] : []), column('open', false)]
  const decidedColumns = [column('who'), column('list'), column('entry'), column('call'), column('decided'), column('open', false)]

  const listView = await consoleViewFor(scope)
  return (
    <DenseModeProvider initialView={listView} saveView={saveConsoleView(scope)}>
    <div className="flex flex-col gap-16">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <DenseHeader title={t('matches.title')} subtitle={t('matches.subtitle', plural(waiting.length))} toggleLabel={t('dense.toggle')} saveFailed={t('dense.notSaved')} />
      </div>
      {waiting.length === 0 && decided.length === 0 ? (
        <EmptyState illustration={<OverlapIllustration />} message={t('matches.empty')} />
      ) : (
        <>
          <Section id="waiting" title={t('matches.waiting')} description={t('matches.waitingBody')}>
            {waiting.length === 0 ? (
              <p className="text-body text-ink-2">{t('matches.noneWaiting')}</p>
            ) : (
              <DenseSwitch
                view={listView}
                table={<ConsoleTable testId="matches-waiting-table" words={tableWords(t, t('dense.matches.captionWaiting'))} columns={waitingColumns} rows={waiting.map((match) => matchRow(t, nouns, scope.base, match, false))} />}
                cards={
              <ul className="flex flex-col gap-6" data-testid="matches-waiting">
                {waiting.map((match) => (
                  <li key={`${match.partyId}:${match.listEntryReference}`}>
                    <OpenedRowCard openKey={`${match.partyId}:${match.listEntryReference}`} interactive className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
                      <div className="flex min-w-0 flex-col gap-1">
                        <p className="text-label text-ink">{who(t, match)}</p>
                        <p className="text-body text-ink-2">{t(match.band === 'strong' ? 'matches.rowStrong' : 'matches.rowPossible', { list: listName(t, match.list), entry: match.entryName })}</p>
                        <p className="text-caption font-normal text-ink-2">{nouns.title(match.deal)}</p>
                        <EarlierCall t={t} match={match} />
                      </div>
                      <div className="flex shrink-0 flex-wrap items-start gap-4 md:justify-end">
                        <DeadlineBadge t={t} deadline={match.deadline} />
                        <OpensRecord>
                          <Link asChild className="text-label">
                            <NextLink href={matchHref(match.partyId, match.listEntryReference, scope.base)}>
                              {t('action.review')}
                              <span className="sr-only">{t('action.about', { what: who(t, match) })}</span>
                            </NextLink>
                          </Link>
                        </OpensRecord>
                      </div>
                    </OpenedRowCard>
                  </li>
                ))}
              </ul>
                }
              />
            )}
          </Section>
          {decided.length > 0 ? (
            <Section id="decided" title={t('matches.decided')}>
              <DenseSwitch
                view={listView}
                table={<ConsoleTable testId="matches-decided-table" words={tableWords(t, t('dense.matches.captionDecided'))} columns={decidedColumns} rows={decided.map((match) => matchRow(t, nouns, scope.base, match, true))} />}
                cards={
              <ul className="flex flex-col gap-6" data-testid="matches-decided">
                {decided.map((match) => (
                  <li key={`${match.partyId}:${match.listEntryReference}`}>
                    <OpenedRowCard openKey={`${match.partyId}:${match.listEntryReference}`} interactive className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
                      <div className="flex min-w-0 flex-col gap-1">
                        <p className="text-label text-ink">{who(t, match)}</p>
                        <p className="text-body text-ink-2">{t('matches.rowDecided', { list: listName(t, match.list), entry: match.entryName })}</p>
                        {match.decision ? (
                          <p className="text-caption font-normal text-ink-2">{t('matches.decidedBy', { name: actorName(t, match.decision.decidedBy), date: formatDate(match.decision.decidedAt) })}</p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-4 md:justify-end">
                        <DecidedCall t={t} match={match} />
                        <OpensRecord>
                          <Link asChild className="text-label">
                            <NextLink href={matchHref(match.partyId, match.listEntryReference, scope.base)}>
                              {t('action.open')}
                              <span className="sr-only">{t('action.about', { what: who(t, match) })}</span>
                            </NextLink>
                          </Link>
                        </OpensRecord>
                      </div>
                    </OpenedRowCard>
                  </li>
                ))}
              </ul>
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
