import { Button, EmptyState, IndexCard, Input, OverlapIllustration, PageHeader } from '@identlayer/ui'
import { Search } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { partiesForAgent } from '@/server/usecases'
import { dealTitle, partyHref, StagePill, WaitingTag } from '@/components/workspace/parts'

export default async function PartiesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const raw = (await searchParams)['q']
  const query = ((Array.isArray(raw) ? raw[0] : raw) ?? '').trim().slice(0, 120)
  const { parties, total } = await partiesForAgent(page.ctx, { query })
  const t = await getTranslations('workspace')
  const c = await getTranslations('common')

  return (
    <div className="flex flex-col gap-12">
      <PageHeader title={t('parties.title')} subtitle={t('parties.subtitle', plural(total))} />
      {total === 0 ? (
        <EmptyState
          illustration={<OverlapIllustration sector="lagoon" />}
          message={t('parties.empty')}
          action={
            page.user.role !== 'viewer' ? (
              <Button asChild>
                <NextLink href="/app/deals/new">{t('parties.emptyAction')}</NextLink>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <form role="search" action="/app/parties" method="get" className="flex max-w-reading flex-col gap-2">
            <label htmlFor="party-search" className="text-label text-ink">
              {t('parties.searchLabel')}
            </label>
            <div className="flex gap-3">
              <Input id="party-search" name="q" type="search" defaultValue={query} autoComplete="off" className="min-w-0 flex-1" />
              <Button type="submit" variant="secondary" icon={<Search aria-hidden size={20} strokeWidth={1.75} />}>
                {t('parties.searchButton')}
              </Button>
            </div>
          </form>
          {parties.length === 0 ? (
            <div className="flex flex-col items-start gap-4" data-testid="parties-none">
              <p className="text-body text-ink-2">{t('parties.none')}</p>
              <Button asChild variant="quiet">
                <NextLink href="/app/parties">{t('parties.clear')}</NextLink>
              </Button>
            </div>
          ) : (
            <ul className="grid gap-6 md:grid-cols-2 xl:grid-cols-3" data-testid="party-list">
              {parties.map((party) => (
                <li key={party.partyId} className="min-w-0">
                  <IndexCard asChild tab={t('parties.tab')} sector="lagoon">
                    <NextLink href={partyHref(party.partyId)} className="flex h-full flex-col gap-4">
                      <span className="flex flex-col gap-1">
                        <span className="text-card text-ink">{party.displayName}</span>
                        <span className="text-label font-normal text-ink-2">{t(`kind.${party.kind}`)}</span>
                      </span>
                      <span className="flex flex-wrap gap-2">
                        <StagePill t={t} stage={party.stage} />
                        <WaitingTag t={t} waitingOn={party.waitingOn} />
                      </span>
                      <span className="flex flex-col gap-1 text-label font-normal text-ink-2">
                        {party.deals.map((deal) => (
                          <span key={deal.dealId}>{t('parties.onDeal', { side: c(`side.${deal.side}`), deal: dealTitle(c, deal) })}</span>
                        ))}
                      </span>
                      <span className="text-caption text-ink-2 tabular-nums">{t('ring', { done: plural(party.stepsDone).n, total: plural(party.stepsTotal).n })}</span>
                    </NextLink>
                  </IndexCard>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
