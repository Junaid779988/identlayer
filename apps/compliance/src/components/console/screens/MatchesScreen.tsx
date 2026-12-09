import { EmptyState, Link, OverlapIllustration, PageHeader, RowCard, StatusPill } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { actorName, DeadlineBadge, dealTitle, listName, matchHref, Section, type ConsoleT } from '@/components/console/parts'
import { formatDate, plural } from '@/i18n/format'
import type { ConsoleScope } from '@/components/console/scope'
import { matchesForOfficer, type MatchSummary } from '@/server/usecases'

const CALL_STATUS = { false_positive: 'cleared', partial: 'hold', confirmed: 'declined' } as const

function who(t: ConsoleT, match: MatchSummary): string {
  return match.customer === null ? match.partyName : t('matches.ownerOf', { party: match.partyName, customer: match.customer.name })
}

/** The possible matches list: waiting for the named officer's call, and decided. */
export async function MatchesScreen({ scope }: { scope: ConsoleScope }) {
  const { waiting, decided } = await matchesForOfficer(scope.ctx)
  const t = await getTranslations('console')
  const c = await getTranslations('common')

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <PageHeader title={t('matches.title')} subtitle={t('matches.subtitle', plural(waiting.length))} />
      </div>
      {waiting.length === 0 && decided.length === 0 ? (
        <EmptyState illustration={<OverlapIllustration />} message={t('matches.empty')} />
      ) : (
        <>
          <Section id="waiting" title={t('matches.waiting')} description={t('matches.waitingBody')}>
            {waiting.length === 0 ? (
              <p className="text-body text-ink-2">{t('matches.noneWaiting')}</p>
            ) : (
              <ul className="flex flex-col gap-3" data-testid="matches-waiting">
                {waiting.map((match) => (
                  <li key={`${match.partyId}:${match.listEntryReference}`}>
                    <RowCard interactive className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
                      <div className="flex min-w-0 flex-col gap-1">
                        <p className="text-label text-ink">{who(t, match)}</p>
                        <p className="text-body text-ink-2">{t(match.band === 'strong' ? 'matches.rowStrong' : 'matches.rowPossible', { list: listName(t, match.list), entry: match.entryName })}</p>
                        <p className="text-caption font-normal text-ink-2">{dealTitle(t, c, match.deal)}</p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-start gap-4 md:justify-end">
                        <DeadlineBadge t={t} deadline={match.deadline} />
                        <Link asChild className="text-label">
                          <NextLink href={matchHref(match.partyId, match.listEntryReference, scope.base)}>
                            {t('action.review')}
                            <span className="sr-only">{t('action.about', { what: who(t, match) })}</span>
                          </NextLink>
                        </Link>
                      </div>
                    </RowCard>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          {decided.length > 0 ? (
            <Section id="decided" title={t('matches.decided')}>
              <ul className="flex flex-col gap-3" data-testid="matches-decided">
                {decided.map((match) => (
                  <li key={`${match.partyId}:${match.listEntryReference}`}>
                    <RowCard interactive className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
                      <div className="flex min-w-0 flex-col gap-1">
                        <p className="text-label text-ink">{who(t, match)}</p>
                        <p className="text-body text-ink-2">{t('matches.rowDecided', { list: listName(t, match.list), entry: match.entryName })}</p>
                        {match.decision ? (
                          <p className="text-caption font-normal text-ink-2">{t('matches.decidedBy', { name: actorName(t, match.decision.decidedBy), date: formatDate(match.decision.decidedAt) })}</p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-4 md:justify-end">
                        {match.decision ? <StatusPill size="sm" status={CALL_STATUS[match.decision.decision]} label={t(`matches.call.${match.decision.decision}`)} /> : null}
                        <Link asChild className="text-label">
                          <NextLink href={matchHref(match.partyId, match.listEntryReference, scope.base)}>
                            {t('action.open')}
                            <span className="sr-only">{t('action.about', { what: who(t, match) })}</span>
                          </NextLink>
                        </Link>
                      </div>
                    </RowCard>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </>
      )}
    </div>
  )
}
