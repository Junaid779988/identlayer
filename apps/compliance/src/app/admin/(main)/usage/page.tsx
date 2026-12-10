import { PageHeader } from '@identlayer/ui'
import { Info } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Facts, Note, SimpleTable } from '@/components/account/parts'
import { formatAmount, formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { usageForPlatform, usageHistoryForPlatform } from '@/server/usecases'
import { UsageChart } from '@/components/account/UsageChart'

export const dynamic = 'force-dynamic'

export default async function AdminUsage() {
  const page = await getPageContext('admin')
  if (page === null) return null
  const view = await usageForPlatform(page.ctx)
  const t = await getTranslations('admin')
  const c = await getTranslations('common')
  const money = (value: number | null) => {
    const amount = formatAmount(value)
    return amount === null ? <span data-cost="not-set">{t('common.notSet')}</span> : c('money.aed', { amount })
  }
  const history = await usageHistoryForPlatform(page.ctx)
  const monthLabel = (from: string) => new Intl.DateTimeFormat('en-AE', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(from))
  const chartMonths = history.map((month) => ({ month: month.month, label: monthLabel(month.from), verifications: month.verifications, screenings: month.screenings }))
  const last = chartMonths.at(-1)
  const anyUsage = history.some((month) => month.verifications + month.screenings > 0)
  const costsMissing = view.unitCosts.verification === null || view.unitCosts.screening === null
  return (
    <div className="flex flex-col gap-12">
      <PageHeader title={t('usage.title')} subtitle={t('usage.subtitle', { from: formatDate(view.period.from), to: formatDate(new Date(Date.parse(view.period.to) - 86_400_000).toISOString()) })} />
      <p className="max-w-reading text-body text-ink-2">{t('usage.body')}</p>
      {costsMissing ? (
        <Note icon={<Info size={20} strokeWidth={1.75} />} tone="hold" testId="costs-not-set">
          {t('usage.costsNotSet')}
        </Note>
      ) : null}
      <Facts
        items={[
          [t('usage.unitVerification'), money(view.unitCosts.verification)],
          [t('usage.unitScreening'), money(view.unitCosts.screening)],
        ]}
      />
      <section className="flex flex-col gap-6" aria-labelledby="usage-history" data-testid="usage-history">
        <div className="flex flex-col gap-2">
          <h2 id="usage-history" className="text-section text-ink">
            {t('usage.history.title')}
          </h2>
          <p className="max-w-reading text-body text-ink-2">{t('usage.history.body')}</p>
        </div>
        {!anyUsage || last === undefined ? (
          <p className="rounded-index border border-dashed border-line p-7 text-body text-ink-2" data-testid="usage-history-none">
            {t('usage.history.none')}
          </p>
        ) : (
          <div className="flex flex-col gap-6 rounded-index border border-line bg-canvas p-7">
            <UsageChart
              months={chartMonths}
              names={{ verifications: t('usage.history.verifications'), screenings: t('usage.history.screenings') }}
              summary={t('usage.history.summary', { first: chartMonths[0]?.label ?? last.label, last: last.label, verifications: plural(last.verifications).n, screenings: plural(last.screenings).n })}
            />
            <details className="group flex flex-col gap-4" data-testid="usage-history-table">
              <summary className="cursor-pointer text-label text-cobalt-700 underline-offset-4 hover:underline">{t('usage.history.table')}</summary>
              <div className="pt-4">
                <SimpleTable
                  caption={t('usage.history.caption')}
                  head={[t('usage.history.month'), t('usage.history.verifications'), t('usage.history.screenings')]}
                  numeric={[1, 2]}
                  rows={chartMonths.map((month) => ({ id: month.month, cells: [month.label, plural(month.verifications).n, plural(month.screenings).n] }))}
                />
              </div>
            </details>
          </div>
        )}
      </section>
      {view.rows.length === 0 ? (
        <p className="rounded-index border border-dashed border-line p-7 text-body text-ink-2">{t('usage.empty')}</p>
      ) : (
        <SimpleTable
          testId="admin-usage"
          caption={t('usage.title')}
          head={[t('usage.organisation'), t('usage.verifications'), t('usage.screenings'), t('usage.cost')]}
          numeric={[1, 2, 3]}
          rows={[
            ...view.rows.map((row) => ({ id: row.orgId, cells: [row.name, plural(row.verifications).n, plural(row.screenings).n, money(row.totalCost)] })),
            { id: 'total', cells: [<strong key="t" className="font-semibold">{t('usage.total')}</strong>, plural(view.totals.verifications).n, plural(view.totals.screenings).n, money(costsMissing ? null : view.rows.reduce((sum, row) => sum + (row.totalCost ?? 0), 0))] },
          ]}
        />
      )}
    </div>
  )
}
