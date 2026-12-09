import { Button, EmptyState, FilesIllustration, Input, PageHeader, RowCard, cx, focusRing, type Status } from '@identlayer/ui'
import { Plus, Search } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { formatAmount, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { AGENT_DEAL_FILTERS, dealListForAgent, type AgentDealFilter, type AgentDealStatus } from '@/server/usecases'
import { dealHref, dealTitle, DealStatusPill, WaitingTag, waitingAddsToStatus } from '@/components/workspace/parts'

const DOT: Record<AgentDealStatus, Status> = { with_compliance: 'progress', cleared: 'cleared', declined: 'declined' }

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

function hrefFor(filter: AgentDealFilter, query: string): string {
  const params = new URLSearchParams()
  if (filter !== 'all') params.set('filter', filter)
  if (query !== '') params.set('q', query)
  const text = params.toString()
  return text === '' ? '/app/deals' : `/app/deals?${text}`
}

export default async function DealsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const params = await searchParams
  const rawFilter = one(params['filter'])
  const filter: AgentDealFilter = (AGENT_DEAL_FILTERS as readonly string[]).includes(rawFilter) ? (rawFilter as AgentDealFilter) : 'all'
  const query = one(params['q']).trim().slice(0, 120)
  const list = await dealListForAgent(page.ctx, { filter, query })
  const t = await getTranslations('workspace')
  const c = await getTranslations('common')
  const newDeal = list.canWrite ? (
    <Button asChild icon={<Plus aria-hidden size={20} strokeWidth={1.75} />}>
      <NextLink href="/app/deals/new">{t('home.newDeal')}</NextLink>
    </Button>
  ) : undefined

  return (
    <div className="flex flex-col gap-12">
      <PageHeader title={t('deals.title')} subtitle={t('deals.subtitle', plural(list.total))} action={newDeal} />

      {list.total === 0 ? (
        <EmptyState illustration={<FilesIllustration />} message={t('deals.empty')} action={newDeal} />
      ) : (
        <>
          <div className="flex flex-col gap-6">
            <form role="search" action="/app/deals" method="get" className="flex max-w-reading flex-col gap-2">
              <label htmlFor="deal-search" className="text-label text-ink">
                {t('deals.searchLabel')}
              </label>
              <p id="deal-search-hint" className="text-label font-normal text-ink-2">
                {t('deals.searchHint')}
              </p>
              {filter !== 'all' ? <input type="hidden" name="filter" value={filter} /> : null}
              <div className="flex gap-3">
                <Input id="deal-search" name="q" type="search" defaultValue={query} aria-describedby="deal-search-hint" autoComplete="off" className="min-w-0 flex-1" />
                <Button type="submit" variant="secondary" icon={<Search aria-hidden size={20} strokeWidth={1.75} />}>
                  {t('deals.searchButton')}
                </Button>
              </div>
            </form>
            <nav aria-label={t('deals.filtersLabel')}>
              <ul className="flex flex-wrap gap-2" data-testid="deal-filters">
                {AGENT_DEAL_FILTERS.map((item) => {
                  const active = item === filter
                  return (
                    <li key={item}>
                      <NextLink
                        href={hrefFor(item, query)}
                        aria-current={active ? 'page' : undefined}
                        className={cx(
                          'inline-flex h-10 items-center gap-2 rounded-full border px-4 text-label transition-colors duration-150',
                          active ? 'border-cobalt-500 bg-cobalt-50 text-cobalt-700' : 'border-line bg-canvas text-ink-2 hover:border-ink-3 hover:text-ink',
                          focusRing,
                        )}
                      >
                        {t(`deals.filter.${item}`)}
                        <span className="tabular-nums">{plural(list.counts[item]).n}</span>
                      </NextLink>
                    </li>
                  )
                })}
              </ul>
            </nav>
          </div>

          {list.deals.length === 0 ? (
            <div className="flex flex-col items-start gap-4" data-testid="deals-none">
              <p className="max-w-reading text-body text-ink-2">{t('deals.none')}</p>
              <NextLink href="/app/deals" className={cx('text-label text-cobalt-700 underline underline-offset-4', focusRing)}>
                {t('deals.clear')}
              </NextLink>
            </div>
          ) : (
            <ul className="flex flex-col gap-3" data-testid="deal-list">
              {list.deals.map((deal) => {
                const amount = formatAmount(deal.priceAed)
                return (
                  <li key={deal.dealId}>
                    <RowCard asChild status={DOT[deal.status]} statusLabel={c(`status.${deal.status}`)}>
                      <NextLink href={dealHref(deal.dealId)} className="grid gap-3 md:grid-cols-12 md:items-center md:gap-6">
                        <span className="flex min-w-0 flex-col gap-1 md:col-span-5">
                          <span className="text-body font-medium text-ink">{dealTitle(c, deal)}</span>
                          <span className="truncate text-label font-normal text-ink-2">
                            {deal.parties.map((party) => party.displayName).join(', ') || t('home.parties', plural(0))}
                          </span>
                        </span>
                        <span className="flex flex-col gap-1 md:col-span-4">
                          {waitingAddsToStatus(deal.waitingOn) ? <WaitingTag t={t} waitingOn={deal.waitingOn} className="self-start" /> : null}
                          <span className="text-label font-normal text-ink-2">{t(`next.${deal.next}`)}</span>
                        </span>
                        <span className="flex flex-wrap items-center gap-3 md:col-span-3 md:flex-col md:items-end">
                          <DealStatusPill c={c} status={deal.status} />
                          <span className="text-caption text-ink-2 tabular-nums">{amount === null ? c('money.notSet') : c('money.aed', { amount })}</span>
                        </span>
                      </NextLink>
                    </RowCard>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
