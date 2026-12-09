import { PageHeader } from '@identlayer/ui'
import { Info } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Facts, Note, SimpleTable } from '@/components/account/parts'
import { formatAmount, formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { usageForPlatform } from '@/server/usecases'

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
