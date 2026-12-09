/**
 * Pricing, briefly. Plans come from src/config/plans.ts. No price is set, so
 * none is shown: a plan without a price reads "Talk to us for pricing".
 */
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { PLANS } from '@/config/plans'
import { formatAmount } from '@/i18n/format'
import { Reveal } from '../motion/Reveal'
import { ROUTES } from '../site/links'
import { Lead, Section } from '../site/parts'

export async function Pricing() {
  const t = await getTranslations('marketing.pricing')
  const b = await getTranslations('billing')
  const c = await getTranslations('common')
  return (
    <Section labelledBy="pricing-title" className="mk-pricing">
      <Reveal className="mk-center">
        <h2 id="pricing-title" className="mk-h2">
          {t('title')}
        </h2>
        <Lead>{t('body')}</Lead>
      </Reveal>
      <ul className="mk-plans">
        {PLANS.map((plan, index) => {
          const amount = formatAmount(plan.monthlyPriceAed)
          return (
            <Reveal as="li" key={plan.id} step={Math.min(3, index + 1) as 1 | 2 | 3} className="mk-plan">
              <span className="mk-plan-name">{b(`plans.${plan.nameKey}`)}</span>
              {plan.managedService ? <span className="mk-plan-note">{t('managed')}</span> : null}
              <span className="mk-plan-price">{amount === null ? t('talk') : b('home.perMonth', { price: c('money.aed', { amount }) })}</span>
            </Reveal>
          )
        })}
      </ul>
      <Reveal className="mk-center mk-after">
        <NextLink href={ROUTES.walkthrough} className="mk-btn mk-btn-primary">
          {t('action')}
        </NextLink>
      </Reveal>
    </Section>
  )
}
