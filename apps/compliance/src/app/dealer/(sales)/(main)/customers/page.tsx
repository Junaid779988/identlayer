import { EmptyState, OverlapIllustration, PageHeader, RowCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { dealerCustomersForSales } from '@/server/usecases'
import { customerHref, load, NotAvailable } from '@/components/dealer/parts'
import { StagePill } from '@/components/workspace/parts'

export default async function DealerCustomersPage() {
  const page = await getPageContext('workspace')
  if (page === null) return null
  const t = await getTranslations('dealer')
  const w = await getTranslations('workspace')
  const loaded = await load(() => dealerCustomersForSales(page.ctx))
  if (loaded.kind !== 'ok') return <NotAvailable t={t} />
  const { customers, total } = loaded.data
  return (
    <div className="flex flex-col gap-16" data-testid="dealer-customers">
      <PageHeader title={t('sales.customers.title')} subtitle={t('sales.customers.subtitle', plural(total))} />
      {customers.length === 0 ? (
        <EmptyState illustration={<OverlapIllustration sector="saffron" />} message={t('sales.customers.empty')} />
      ) : (
        <ul className="flex flex-col gap-6">
          {customers.map((customer) => (
            <li key={customer.partyId}>
              <RowCard asChild>
                <NextLink href={customerHref(customer.partyId)} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="text-body font-medium text-ink">{customer.displayName}</span>
                    <span className="text-label font-normal text-ink-2">
                      {t(`kind.${customer.kind}`)}, {t('sales.customers.onSales', plural(customer.deals.length))}
                    </span>
                  </span>
                  <StagePill t={w} stage={customer.stage} />
                </NextLink>
              </RowCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
