import { EmptyState, Link, PageHeader, RowCard, StatusPill, TabsIllustration } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { dealTitle, RatingTag, SubjectStatus } from '@/components/console/parts'
import { plural } from '@/i18n/format'
import { partiesForOfficer } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'

const IDENTITY_STATUS = { passed: 'cleared', failed: 'declined', pending: 'progress', not_started: 'progress' } as const

export async function PartiesScreen({ scope }: { scope: ConsoleScope }) {
  const parties = await partiesForOfficer(scope.ctx)
  const t = await getTranslations('console')
  const c = await getTranslations('common')

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <PageHeader title={t('parties.title')} subtitle={t('parties.subtitle', plural(parties.length))} />
      </div>
      {parties.length === 0 ? (
        <EmptyState illustration={<TabsIllustration />} message={t('parties.empty')} />
      ) : (
        <ul className="flex flex-col gap-3" data-testid="parties">
          {parties.map((party) => (
            <li key={party.partyId}>
              <RowCard interactive className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-label text-ink">{party.name}</p>
                  <p className="text-body text-ink-2">
                    {t('parties.row', { kind: t(`partyKind.${party.kind}`), side: party.side ? c(`side.${party.side}`) : t('parties.noSide'), deal: dealTitle(t, c, party.deal) })}
                  </p>
                  {party.matchesWaiting > 0 ? <p className="text-caption font-normal text-ink-2">{t('parties.matchesWaiting', plural(party.matchesWaiting))}</p> : null}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-3 md:justify-end">
                  <StatusPill size="sm" status={IDENTITY_STATUS[party.identity]} label={t(`identity.listState.${party.identity}`)} />
                  <RatingTag t={t} rating={party.rating} />
                  <SubjectStatus t={t} status={party.status} />
                  <Link asChild className="text-label">
                    <NextLink href={`${scope.base}/parties/${encodeURIComponent(party.partyId)}`}>
                      {t('action.open')}
                      <span className="sr-only">{t('action.about', { what: party.name })}</span>
                    </NextLink>
                  </Link>
                </div>
              </RowCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
