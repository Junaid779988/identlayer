import { EmptyState, FilesIllustration, Link, RowCard, SummaryCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { dealerQueue } from '@/server/usecases'
import { DeadlineBadge, RatingTag, Section } from '@/components/console/parts'
import { ReassessTag } from '@/components/console/countryList'
import { flagSort } from '@/components/console/sort-values'
import { ConsoleTable, DenseHeader, DenseModeProvider, type ConsoleRow } from '@/components/console/DenseMode'
import { consoleViewFor, deadlineSort, DenseSwitch, saveConsoleView, tableWords } from '@/components/console/dense'
import { IdentityPill, load, money, NotAvailable, officerCustomerHref, officerSaleHref, ReportStatusPill, SaleStatusPill } from '@/components/dealer/parts'

export default async function DealerQueuePage() {
  const page = await getPageContext('console')
  if (page === null) return null
  const t = await getTranslations('dealer')
  const k = await getTranslations('console')
  const c = await getTranslations('common')
  const loaded = await load(() => dealerQueue(page.ctx))
  if (loaded.kind !== 'ok') return <NotAvailable t={t} />
  const queue = loaded.data
  const listView = await consoleViewFor({ ctx: page.ctx })
  const open = (href: string, what: string) => (
    <Link asChild className="text-label">
      <NextLink href={href}>
        {k('action.open')}
        <span className="sr-only">{k('action.about', { what })}</span>
      </NextLink>
    </Link>
  )

  /* The dense tables: the same items as the cards, one per row (brief 6.7). */
  const reportRows: ConsoleRow[] = queue.reports.map((report) => {
    const what = t('officer.queue.draftOn', { type: report.type, goods: report.sale?.goods ?? '' })
    return {
      id: report.reportId,
      cells: {
        type: { node: report.type, sort: report.type },
        goods: { node: report.sale?.goods ?? <span className="text-ink-2">{k('dense.none')}</span>, sort: report.sale?.goods ?? '' },
        customer: { node: report.customerName ?? <span className="text-ink-2">{k('dense.none')}</span>, sort: report.customerName ?? '' },
        amount: { node: money(c, report.sale?.amountAed ?? null), sort: report.sale?.amountAed ?? '' },
        status: { node: <ReportStatusPill t={t} status={report.status} />, sort: t(`officer.reportStatus.${report.status}`) },
        deadline: { node: <DeadlineBadge t={k} deadline={report.deadline} align="start" />, sort: deadlineSort(report.deadline) },
        open: { node: open(report.sale === null ? '/dealer/officer' : officerSaleHref(report.sale.saleId), what) },
      },
    }
  })
  const saleRows: ConsoleRow[] = queue.salesWaiting.map((item) => ({
    id: item.sale.saleId,
    cells: {
      goods: { node: item.sale.goods, sort: item.sale.goods },
      customer: { node: item.customerName ?? <span className="text-ink-2">{k('dense.none')}</span>, sort: item.customerName ?? '' },
      amount: { node: money(c, item.sale.amountAed), sort: item.sale.amountAed ?? '' },
      methods: { node: item.methods.map((method) => t(`method.${method as 'cash'}`)).join(', '), sort: item.methods.join(',') },
      report: { node: item.hasOpenReport ? t('officer.queue.hasReport') : <span className="text-ink-2">{k('dense.none')}</span>, sort: flagSort(item.hasOpenReport) },
      open: { node: open(officerSaleHref(item.sale.saleId), item.sale.goods) },
    },
  }))
  const customerRows: ConsoleRow[] = queue.customersWaiting.map((item) => ({
    id: item.customerId,
    cells: {
      name: { node: item.name, sort: item.name },
      kind: { node: t(`kind.${item.kind}`), sort: t(`kind.${item.kind}`) },
      matches: { node: plural(item.matchesWaiting).n, sort: item.matchesWaiting },
      identity: { node: <IdentityPill t={t} identity={item.identity} />, sort: String(item.identity) },
      rating: {
        node: (
          <span className="flex flex-wrap items-center gap-2">
            <RatingTag t={k} rating={item.rating} />
            {item.reassessment !== null ? <ReassessTag t={k} /> : null}
          </span>
        ),
        sort: `${item.reassessment !== null ? '0' : '1'}${item.rating ?? ''}`,
      },
      open: { node: open(officerCustomerHref(item.customerId), item.name) },
    },
  }))

  return (
    <DenseModeProvider initialView={listView} saveView={saveConsoleView({ surface: 'console' })}>
    <div className="flex flex-col gap-16" data-testid="dealer-queue">
      <DenseHeader title={t('officer.queue.title')} subtitle={t('officer.queue.subtitle')} toggleLabel={k('dense.toggle')} saveFailed={k('dense.notSaved')} />
      {/* 6 + 3 + 3 of twelve columns (brief 6.5): the reports lead, the rest follow. */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard
          className="md:col-span-6"
          tone={queue.counts.reportsOpen > 0 ? 'saffron' : 'cobalt'}
          label={t('officer.queue.counts.reports')}
          figure={plural(queue.counts.reportsOpen).n}
          note={t('officer.queue.counts.decidedNote', plural(queue.counts.decidedThisWeek))}
          data-testid="count-reports"
        />
        <SummaryCard className="md:col-span-3" tone="cobalt" label={t('officer.queue.counts.sales')} figure={plural(queue.counts.salesWaiting).n} data-testid="count-sales" />
        <SummaryCard className="md:col-span-3" tone="cobalt" label={t('officer.queue.counts.customers')} figure={plural(queue.counts.customersWaiting).n} data-testid="count-customers" />
      </div>

      <Section id="reports" title={t('officer.queue.reportsTitle')} description={t('officer.queue.reportsDescription')}>
        {queue.reports.length === 0 ? (
          <EmptyState illustration={<FilesIllustration sector="saffron" />} message={t('officer.queue.reportsEmpty')} />
        ) : (
          <DenseSwitch
            view={listView}
            table={
              <ConsoleTable
                testId="dealer-reports-table"
                words={tableWords(k, k('dense.dealer.reportsCaption'))}
                columns={[
                  { id: 'type', header: k('dense.dealer.type') },
                  { id: 'goods', header: k('dense.dealer.goods') },
                  { id: 'customer', header: k('dense.dealer.customer') },
                  { id: 'amount', header: k('dense.dealer.amount'), mono: true, align: 'end' },
                  { id: 'status', header: k('dense.dealer.status') },
                  { id: 'deadline', header: k('dense.dealer.deadline') },
                  { id: 'open', header: k('dense.dealer.open'), sortable: false },
                ]}
                rows={reportRows}
              />
            }
            cards={
          <ul className="flex flex-col gap-6" data-testid="dealer-reports">
            {queue.reports.map((report) => (
              <li key={report.reportId} data-testid="dealer-report" data-type={report.type} data-sale={report.sale?.saleId ?? ''}>
                <RowCard asChild status="hold" statusLabel={t(`officer.reportStatus.${report.status}`)}>
                  <NextLink href={report.sale === null ? '/dealer/officer' : officerSaleHref(report.sale.saleId)} className="grid gap-3 md:grid-cols-12 md:items-center md:gap-6">
                    <span className="flex min-w-0 flex-col gap-1 md:col-span-6">
                      <span className="text-body font-medium text-ink">{t('officer.queue.draftOn', { type: report.type, goods: report.sale?.goods ?? '' })}</span>
                      <span className="text-label font-normal text-ink-2">
                        {t('officer.queue.customerLine', { customer: report.customerName ?? '', amount: money(c, report.sale?.amountAed ?? null) })}
                      </span>
                    </span>
                    <span className="md:col-span-2">
                      <ReportStatusPill t={t} status={report.status} />
                    </span>
                    <span className="flex min-w-0 md:col-span-4 md:justify-end">
                      <DeadlineBadge t={k} deadline={report.deadline} />
                    </span>
                  </NextLink>
                </RowCard>
              </li>
            ))}
          </ul>
            }
          />
        )}
      </Section>

      <Section id="sales" title={t('officer.queue.salesTitle')}>
        {queue.salesWaiting.length === 0 ? (
          <p className="text-body text-ink-2">{t('officer.queue.salesEmpty')}</p>
        ) : (
          <DenseSwitch
            view={listView}
            table={
              <ConsoleTable
                testId="dealer-sales-table"
                words={tableWords(k, k('dense.dealer.salesCaption'))}
                columns={[
                  { id: 'goods', header: k('dense.dealer.goods') },
                  { id: 'customer', header: k('dense.dealer.customer') },
                  { id: 'amount', header: k('dense.dealer.amount'), mono: true, align: 'end' },
                  { id: 'methods', header: k('dense.dealer.methods') },
                  { id: 'report', header: k('dense.dealer.report') },
                  { id: 'open', header: k('dense.dealer.open'), sortable: false },
                ]}
                rows={saleRows}
              />
            }
            cards={
          <ul className="flex flex-col gap-6" data-testid="sales-waiting">
            {queue.salesWaiting.map((item) => (
              <li key={item.sale.saleId}>
                <RowCard asChild>
                  <NextLink href={officerSaleHref(item.sale.saleId)} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="text-body font-medium text-ink">{item.sale.goods}</span>
                      <span className="text-label font-normal text-ink-2">
                        {t('officer.queue.customerLine', { customer: item.customerName ?? '', amount: money(c, item.sale.amountAed) })}, {item.methods.map((method) => t(`method.${method as 'cash'}`)).join(', ')}
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-2">
                      {item.hasOpenReport ? <span className="text-label text-ink-2">{t('officer.queue.hasReport')}</span> : null}
                      <SaleStatusPill t={t} status="with_compliance" />
                    </span>
                  </NextLink>
                </RowCard>
              </li>
            ))}
          </ul>
            }
          />
        )}
      </Section>

      <Section id="customers" title={t('officer.queue.customersTitle')}>
        {queue.customersWaiting.length === 0 ? (
          <p className="text-body text-ink-2">{t('officer.queue.customersEmpty')}</p>
        ) : (
          <DenseSwitch
            view={listView}
            table={
              <ConsoleTable
                testId="dealer-customers-table"
                words={tableWords(k, k('dense.dealer.customersCaption'))}
                columns={[
                  { id: 'name', header: k('dense.dealer.name') },
                  { id: 'kind', header: k('dense.dealer.kind') },
                  { id: 'matches', header: k('dense.dealer.matches'), mono: true, align: 'end' },
                  { id: 'identity', header: k('dense.dealer.identity') },
                  { id: 'rating', header: k('dense.dealer.rating') },
                  { id: 'open', header: k('dense.dealer.open'), sortable: false },
                ]}
                rows={customerRows}
              />
            }
            cards={
          <ul className="flex flex-col gap-6" data-testid="dealer-customers">
            {queue.customersWaiting.map((item) => (
              <li key={item.customerId}>
                <RowCard asChild>
                  <NextLink href={officerCustomerHref(item.customerId)} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="text-body font-medium text-ink">{item.name}</span>
                      <span className="text-label font-normal text-ink-2">
                        {t(`kind.${item.kind}`)}
                        {item.matchesWaiting > 0 ? `, ${t('officer.queue.matches', plural(item.matchesWaiting))}` : ''}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <IdentityPill t={t} identity={item.identity} />
                      <RatingTag t={k} rating={item.rating} />
                      {item.reassessment !== null ? <ReassessTag t={k} /> : null}
                    </span>
                  </NextLink>
                </RowCard>
              </li>
            ))}
          </ul>
            }
          />
        )}
      </Section>
    </div>
    </DenseModeProvider>
  )
}
