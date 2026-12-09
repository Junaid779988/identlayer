import { EmptyState, FilesIllustration, PageHeader, RowCard, SummaryCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { dealerQueue } from '@/server/usecases'
import { DeadlineBadge, RatingTag, Section } from '@/components/console/parts'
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

  return (
    <div className="flex flex-col gap-12" data-testid="dealer-queue">
      <PageHeader title={t('officer.queue.title')} subtitle={t('officer.queue.subtitle')} />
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
          <ul className="flex flex-col gap-3" data-testid="dealer-reports">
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
        )}
      </Section>

      <Section id="sales" title={t('officer.queue.salesTitle')}>
        {queue.salesWaiting.length === 0 ? (
          <p className="text-body text-ink-2">{t('officer.queue.salesEmpty')}</p>
        ) : (
          <ul className="flex flex-col gap-3" data-testid="sales-waiting">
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
        )}
      </Section>

      <Section id="customers" title={t('officer.queue.customersTitle')}>
        {queue.customersWaiting.length === 0 ? (
          <p className="text-body text-ink-2">{t('officer.queue.customersEmpty')}</p>
        ) : (
          <ul className="flex flex-col gap-3">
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
                    </span>
                  </NextLink>
                </RowCard>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}
