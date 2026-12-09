import { EmptyState, OverlapIllustration, PageHeader, RowCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { dealerCustomersForOfficer } from '@/server/usecases'
import { RatingTag } from '@/components/console/parts'
import { IdentityPill, load, NotAvailable, officerCustomerHref } from '@/components/dealer/parts'

export default async function DealerOfficerCustomersPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  const t = await getTranslations('dealer')
  const k = await getTranslations('console')
  const loaded = await load(() => dealerCustomersForOfficer(page.ctx))
  if (loaded.kind !== 'ok') return <NotAvailable t={t} />
  const rows = loaded.data
  return (
    <div className="flex flex-col gap-12" data-testid="dealer-officer-customers">
      <PageHeader title={t('officer.customers.title')} subtitle={t('officer.customers.subtitle', plural(rows.length))} />
      {rows.length === 0 ? (
        <EmptyState illustration={<OverlapIllustration sector="saffron" />} message={t('officer.customers.empty')} />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.customerId}>
              <RowCard asChild>
                <NextLink href={officerCustomerHref(row.customerId)} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="text-body font-medium text-ink">{row.name}</span>
                    <span className="text-label font-normal text-ink-2">
                      {t(`kind.${row.kind}`)}, {t('officer.customers.sales', plural(row.sales))}
                      {row.decision !== null ? `, ${t(`officer.decision.${row.decision as 'proceed'}`)}` : ''}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <IdentityPill t={t} identity={row.identity} />
                    <RatingTag t={k} rating={row.rating} />
                  </span>
                </NextLink>
              </RowCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
