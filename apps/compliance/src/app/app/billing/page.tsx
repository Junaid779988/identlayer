import { IndexCard, PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { NotForYou } from '@/components/shell/NotForYou'
import { formatAmount, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { requireRole } from '@/server/session'
import { plansForBilling } from '@/server/usecases'

export default async function BillingPage() {
  const gate = await requireRole('billing')
  if (!gate.ok) return gate.reason === 'signed_out' ? null : <NotForYou surface="billing" user={gate.user} reason={gate.reason} embedded />
  const page = await getPageContext('billing')
  if (page === null) return null
  const plans = await plansForBilling(page.ctx)
  const t = await getTranslations('billing')
  const c = await getTranslations('common')
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('home.title')} subtitle={t('home.subtitle')} />
      <section className="flex flex-col gap-4" aria-labelledby="plans-title">
        <h2 id="plans-title" className="text-card text-ink">
          {t('home.plansTitle')}
        </h2>
        <ul className="grid gap-6 md:grid-cols-3" data-testid="plans">
          {plans.map((plan) => {
            const amount = formatAmount(plan.monthlyPriceAed)
            return (
              <li key={plan.id}>
                <IndexCard tab={t('home.tab')} className="flex flex-col gap-3">
                  <h3 className="text-card text-ink">{t(`plans.${plan.nameKey}`)}</h3>
                  <p className="text-section text-ink tabular-nums" data-price={amount === null ? 'not-set' : 'set'}>
                    {amount === null ? c('money.notSet') : t('home.perMonth', { price: c('money.aed', { amount }) })}
                  </p>
                  <ul className="flex flex-col gap-1 text-body text-ink-2">
                    <li>{t('home.seats', { seats: plan.seatsIncluded === null ? t('home.notSetShort') : plural(plan.seatsIncluded).n })}</li>
                    <li>{t('home.verifications', { count: plan.verificationsIncluded === null ? t('home.notSetShort') : plural(plan.verificationsIncluded).n })}</li>
                    {plan.managedService ? <li>{t('home.managed')}</li> : null}
                  </ul>
                </IndexCard>
              </li>
            )
          })}
        </ul>
        <p className="text-body text-ink-2">{t('home.checkoutClosed')}</p>
      </section>
    </div>
  )
}
