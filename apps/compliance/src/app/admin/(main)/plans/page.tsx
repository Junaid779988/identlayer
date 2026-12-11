import { PageHeader } from '@identlayer/ui'
import { Info } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Note, SimpleTable } from '@/components/account/parts'
import { formatAmount, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { plansForPlatform } from '@/server/usecases'

export const dynamic = 'force-dynamic'

export default async function AdminPlans() {
  const page = await getPageContext('admin')
  if (page === null) return null
  const rows = await plansForPlatform(page.ctx)
  const t = await getTranslations('admin')
  const b = await getTranslations('billing')
  const c = await getTranslations('common')
  const money = (value: number | null) => {
    const amount = formatAmount(value)
    return amount === null ? <span data-price="not-set">{c('money.notSet')}</span> : c('money.aed', { amount })
  }
  const count = (value: number | null) => (value === null ? t('common.notSet') : plural(value).n)
  return (
    <div className="flex flex-col gap-16">
      <PageHeader title={t('plans.title')} subtitle={t('plans.subtitle')} />
      <Note icon={<Info size={20} strokeWidth={1.75} />}>{t('plans.body')}</Note>
      <SimpleTable
        testId="admin-plans"
        caption={t('plans.title')}
        head={[t('plans.plan'), t('plans.price'), t('plans.seats'), t('plans.verifications'), t('plans.overage'), t('plans.managed'), t('plans.organisations')]}
        numeric={[1, 2, 3, 4, 6]}
        rows={rows.map(({ plan, organisations }) => ({
          id: plan.id,
          cells: [b(`plans.${plan.nameKey}`), money(plan.monthlyPriceAed), count(plan.seatsIncluded), count(plan.verificationsIncluded), money(plan.overagePerVerificationAed), plan.managedService ? t('plans.yes') : t('plans.no'), plural(organisations).n],
        }))}
      />
    </div>
  )
}
