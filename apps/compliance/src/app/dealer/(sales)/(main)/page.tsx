import { Button, EmptyState, FilesIllustration, PageHeader, RowCard, type Status } from '@identlayer/ui'
import { Plus } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { dealerSalesHome, type DealerSaleStatus } from '@/server/usecases'
import { FilterLinks } from '@/components/console/parts'
import { load, money, NotAvailable, SaleStatusPill, saleHref } from '@/components/dealer/parts'

const DOT: Record<DealerSaleStatus, Status> = { with_compliance: 'progress', cleared: 'cleared', declined: 'declined' }
const FILTERS = ['all', 'with_compliance', 'cleared', 'declined'] as const

export default async function DealerSalesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const t = await getTranslations('dealer')
  const c = await getTranslations('common')
  const loaded = await load(() => dealerSalesHome(page.ctx))
  if (loaded.kind !== 'ok') return <NotAvailable t={t} />
  const home = loaded.data
  const raw = (await searchParams)['filter']
  const filter = FILTERS.find((item) => item === raw) ?? 'all'
  const shown = filter === 'all' ? home.sales : home.sales.filter((sale) => sale.status === filter)
  const record = home.canWrite ? (
    <Button asChild icon={<Plus aria-hidden size={20} strokeWidth={1.75} />}>
      <NextLink href="/dealer/sales/new">{t('sales.home.record')}</NextLink>
    </Button>
  ) : undefined

  return (
    <div className="flex flex-col gap-16" data-testid="dealer-sales">
      <PageHeader title={t('sales.home.title')} subtitle={t('sales.home.subtitle', plural(home.counts.all))} action={record} />
      {home.counts.all === 0 ? (
        <EmptyState illustration={<FilesIllustration sector="saffron" />} message={t('sales.home.empty')} action={record} />
      ) : (
        <div className="flex flex-col gap-6">
          <FilterLinks
            label={t('sales.home.filtersLabel')}
            items={FILTERS.map((item) => ({ href: item === 'all' ? '/dealer' : `/dealer?filter=${item}`, label: t(`sales.home.filter.${item}`), count: home.counts[item], current: item === filter }))}
          />
          {shown.length === 0 ? (
            <p className="text-body text-ink-2">{t('sales.home.none')}</p>
          ) : (
            <ul className="flex flex-col gap-6" aria-label={t('sales.home.listLabel')} data-testid="sale-list">
              {shown.map((sale) => (
                <li key={sale.saleId} data-testid="sale-row" data-sale={sale.saleId}>
                  <RowCard asChild status={DOT[sale.status]} statusLabel={t(`status.${sale.status}`)}>
                    <NextLink href={saleHref(sale.saleId)} className="grid gap-3 md:grid-cols-12 md:items-center md:gap-6">
                      <span className="flex min-w-0 flex-col gap-1 md:col-span-6">
                        <span className="text-body font-medium text-ink">{sale.goods}</span>
                        <span className="truncate text-label font-normal text-ink-2">{sale.customer?.displayName ?? t('sales.home.noCustomer')}</span>
                      </span>
                      <span className="text-label font-normal text-ink-2 md:col-span-3">{sale.methods.map((method) => t(`method.${method}`)).join(', ')}</span>
                      <span className="flex flex-wrap items-center gap-3 md:col-span-3 md:flex-col md:items-end">
                        <SaleStatusPill t={t} status={sale.status} />
                        <span className="text-caption text-ink-2 tabular-nums">{t('sales.home.paid', { amount: money(c, sale.paidAed) })}</span>
                      </span>
                    </NextLink>
                  </RowCard>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
