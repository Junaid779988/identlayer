import { EmptyState, Link, OverlapIllustration, RowCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { dealerCustomersForOfficer } from '@/server/usecases'
import { RatingTag } from '@/components/console/parts'
import { ConsoleTable, DenseHeader, DenseModeProvider, type ConsoleRow } from '@/components/console/DenseMode'
import { consoleViewFor, DenseSwitch, saveConsoleView, tableWords } from '@/components/console/dense'
import { IdentityPill, load, NotAvailable, officerCustomerHref } from '@/components/dealer/parts'

export default async function DealerOfficerCustomersPage() {
  const page = await getPageContext('console')
  if (page === null) return null
  const t = await getTranslations('dealer')
  const k = await getTranslations('console')
  const loaded = await load(() => dealerCustomersForOfficer(page.ctx))
  if (loaded.kind !== 'ok') return <NotAvailable t={t} />
  const rows = loaded.data
  const listView = await consoleViewFor({ ctx: page.ctx })
  /* The dense table: one customer per row, as the cards (brief 6.7). */
  const tableRows: ConsoleRow[] = rows.map((row) => {
    const decision = row.decision === null ? null : t(`officer.decision.${row.decision as 'proceed'}`)
    return {
      id: row.customerId,
      cells: {
        name: { node: <span className="font-medium">{row.name}</span>, sort: row.name },
        kind: { node: t(`kind.${row.kind}`), sort: t(`kind.${row.kind}`) },
        sales: { node: plural(row.sales).n, sort: row.sales },
        decision: { node: decision ?? <span className="text-ink-2">{k('dense.none')}</span>, sort: decision ?? '' },
        identity: { node: <IdentityPill t={t} identity={row.identity} />, sort: row.identity },
        rating: { node: <RatingTag t={k} rating={row.rating} />, sort: row.rating ?? '' },
        open: {
          node: (
            <Link asChild className="text-label">
              <NextLink href={officerCustomerHref(row.customerId)}>
                {k('action.open')}
                <span className="sr-only">{k('action.about', { what: row.name })}</span>
              </NextLink>
            </Link>
          ),
        },
      },
    }
  })
  return (
    <DenseModeProvider initialView={listView} saveView={saveConsoleView({ surface: 'console' })}>
    <div className="flex flex-col gap-12" data-testid="dealer-officer-customers">
      <DenseHeader title={t('officer.customers.title')} subtitle={t('officer.customers.subtitle', plural(rows.length))} toggleLabel={k('dense.toggle')} saveFailed={k('dense.notSaved')} />
      {rows.length === 0 ? (
        <EmptyState illustration={<OverlapIllustration sector="saffron" />} message={t('officer.customers.empty')} />
      ) : (
        <DenseSwitch
          view={listView}
          table={
            <ConsoleTable
              testId="dealer-officer-customers-table"
              words={tableWords(k, k('dense.dealer.customersCaption'))}
              columns={[
                { id: 'name', header: k('dense.dealer.name') },
                { id: 'kind', header: k('dense.dealer.kind') },
                { id: 'sales', header: k('dense.dealer.sales'), mono: true, align: 'end' },
                { id: 'decision', header: k('dense.dealer.decision') },
                { id: 'identity', header: k('dense.dealer.identity') },
                { id: 'rating', header: k('dense.dealer.rating') },
                { id: 'open', header: k('dense.dealer.open'), sortable: false },
              ]}
              rows={tableRows}
            />
          }
          cards={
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
          }
        />
      )}
    </div>
    </DenseModeProvider>
  )
}
