import { Button, EmptyState, FilesIllustration, IndexCard, Input, PageHeader, cx, focusRing } from '@identlayer/ui'
import { dealViewFor, VIEW_PREFERENCE_COOKIE } from '@identlayer/core'
import { Plus, Search } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { cookies } from 'next/headers'
import NextLink from 'next/link'
import { formatAmount, formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { AGENT_DEAL_FILTERS, dealListForAgent, type AgentDealFilter } from '@/server/usecases'
import { DealsBoard, type DealTableRow } from '@/components/workspace/DealsBoard'
import { dealHref, dealTitle, DealStatusPill, PartyRing, WaitingTag, waitingAddsToStatus } from '@/components/workspace/parts'
import { setDealViewAction } from './actions'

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

  if (list.total === 0) {
    return (
      <div className="flex flex-col gap-12">
        <PageHeader title={t('deals.title')} subtitle={t('deals.subtitle', plural(list.total))} action={newDeal} />
        <EmptyState illustration={<FilesIllustration />} message={t('deals.empty')} action={newDeal} />
      </div>
    )
  }

  const view = dealViewFor((await cookies()).get(VIEW_PREFERENCE_COOKIE)?.value, page.user.userId)
  const rows: DealTableRow[] = list.deals.map((deal) => {
    const amount = formatAmount(deal.priceAed)
    return {
      dealId: deal.dealId,
      href: dealHref(deal.dealId),
      title: dealTitle(c, deal),
      reference: deal.reference,
      parties: deal.parties.map((party) => party.displayName).join(', ') || t('home.parties', plural(0)),
      next: t(`next.${deal.next}`),
      waiting: waitingAddsToStatus(deal.waitingOn) ? t(`waiting.${deal.waitingOn}`) : null,
      status: deal.status,
      statusLabel: c(`status.${deal.status}`),
      priceAed: deal.priceAed,
      priceText: amount === null ? c('money.notSet') : c('money.aed', { amount }),
      startedAt: deal.createdAt,
      startedText: formatDate(deal.createdAt),
    }
  })

  const filters = (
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
  )

  const cards = (
    <ul className="grid gap-6 md:grid-cols-2 2xl:grid-cols-3" data-testid="deal-list">
      {list.deals.map((deal) => {
        const amount = formatAmount(deal.priceAed)
        const first = deal.parties[0]
        return (
          <li key={deal.dealId} className="min-w-0">
            <IndexCard asChild interactive tab={t('home.tab')} sector="lagoon" wrapperClassName="h-full" className="h-full">
              <NextLink href={dealHref(deal.dealId)} className="flex h-full flex-col gap-4">
                <span className="flex flex-col items-start gap-3 sm:flex-row sm:justify-between">
                  <span className="min-w-0 text-card text-ink">{dealTitle(c, deal)}</span>
                  <DealStatusPill c={c} status={deal.status} />
                </span>
                <span className="line-clamp-2 text-body text-ink-2">{deal.parties.map((party) => party.displayName).join(', ') || t('home.parties', plural(0))}</span>
                <span className="flex flex-wrap items-center gap-3">
                  {waitingAddsToStatus(deal.waitingOn) ? <WaitingTag t={t} waitingOn={deal.waitingOn} /> : null}
                  <span className="text-label font-normal text-ink-2">{t(`next.${deal.next}`)}</span>
                </span>
                <span className="mt-auto flex flex-wrap items-center justify-between gap-4">
                  <span className="flex flex-wrap gap-x-6 gap-y-1 text-caption text-ink-2">
                    <span className="font-mono tabular-nums">{amount === null ? c('money.notSet') : c('money.aed', { amount })}</span>
                    {deal.reference !== null ? <span className="font-mono">{deal.reference}</span> : null}
                    <span>{t('home.started', { date: formatDate(deal.createdAt) })}</span>
                  </span>
                  {first !== undefined && deal.parties.length === 1 ? <PartyRing t={t} party={first} /> : null}
                </span>
              </NextLink>
            </IndexCard>
          </li>
        )
      })}
    </ul>
  )

  const none =
    list.deals.length === 0 ? (
      <div className="flex flex-col items-start gap-4" data-testid="deals-none">
        <p className="max-w-reading text-body text-ink-2">{t('deals.none')}</p>
        <NextLink href="/app/deals" className={cx('text-label text-cobalt-700 underline underline-offset-4', focusRing)}>
          {t('deals.clear')}
        </NextLink>
      </div>
    ) : null

  return (
    <DealsBoard
      words={{
        title: t('deals.title'),
        subtitle: t('deals.subtitle', plural(list.total)),
        dense: t('deals.dense'),
        saveFailed: t('deals.viewNotSaved'),
        table: {
          caption: t('deals.table.caption'),
          deal: t('deals.table.deal'),
          reference: t('deals.table.reference'),
          parties: t('deals.table.parties'),
          next: t('deals.table.next'),
          status: t('deals.table.status'),
          price: t('deals.table.price'),
          started: t('deals.table.started'),
          sort: t('deals.table.sort'),
          sortedAscending: t('deals.table.sortedAscending'),
          sortedDescending: t('deals.table.sortedDescending'),
          noReference: t('deals.table.noReference'),
        },
      }}
      action={newDeal}
      initialView={view}
      filters={filters}
      cards={cards}
      rows={rows}
      empty={none}
      saveView={setDealViewAction}
    />
  )
}
