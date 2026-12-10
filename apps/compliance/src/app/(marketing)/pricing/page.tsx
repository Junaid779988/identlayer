/**
 * Pricing (docs/site/v2/DIRECTION.md, section 10.6). One screen: what a plan
 * will include, the one line that says prices are not set, and the button.
 * Under it, the plans as src/config/plans.ts lists them, each with who it is
 * for, who decides on a buyer and its monthly amount: Stripe's for the plan's
 * price when billing is connected, the config amount otherwise, "Price not
 * set" when neither has one. The page never invents an amount.
 */
import { getTranslations } from 'next-intl/server'
import { ROUTES } from '@/components/marketing/site/links'
import { say } from '@/components/marketing/site/rich'
import { Body, Button, Head, Lede, Notes, Section } from '@/components/marketing/site/type'
import { formatAmount } from '@/i18n/format'
import { publicPlans } from '@/server/billing-deps'
import { PageLd, pageMetadata } from '@/components/marketing/site/seo'
import '@/components/marketing/company/company.css'

export const generateMetadata = () => pageMetadata('pricing')

/* Amounts come from Stripe when it is connected: read again at most every ten minutes. */
export const revalidate = 600

export default async function PricingPage() {
  const t = await getTranslations('marketing.pricing')
  const names = await getTranslations('billing.plans')
  const plans = await publicPlans()
  const anyPrice = plans.some((plan) => plan.monthlyPriceAed !== null)
  return (
    <>
      <PageLd page="pricing" />
      <Section className="ed-co-top" labelledBy="pr-head" rule={false}>
        <Head as="h1" id="pr-head">
          {t('title')}
        </Head>
        <Lede>
          <p>{say(t, 'lede', 'pricing')}</p>
        </Lede>
        <div className="ed-pr-line">
          <Body>
            <p>{anyPrice ? t('lineSet') : t('line')}</p>
            <p>{t('how')}</p>
          </Body>
          <Button href={ROUTES.walkthrough}>{t('button')}</Button>
        </div>
        <Notes
          scope="pricing"
          label={t('notes.label')}
          notes={[
            { n: '1', text: say(t, 'notes.n1', 'pricing') },
            { n: '2', text: say(t, 'notes.n2', 'pricing') },
          ]}
        />
      </Section>

      <Section className="ed-pr-plans" labelledBy="pr-plans">
        <Head id="pr-plans" size="xl">
          {t('plans.title')}
        </Head>
        <div className="ed-pr-cols" aria-hidden>
          <span>{t('plans.name')}</span>
          <span>{t('plans.for')}</span>
          <span>{t('plans.decides')}</span>
        </div>
        <ul className="ed-pr-list">
          {plans.map((plan) => (
            <li key={plan.id} className="ed-pr-plan">
              <div className="ed-pr-name">
                <h3>{names(plan.nameKey)}</h3>
                <p className="ed-pr-price" data-price={plan.monthlyPriceAed === null ? 'not-set' : 'set'}>
                  <span className="ed-sr">{t('plans.price')}: </span>
                  {formatAmount(plan.monthlyPriceAed) === null ? t('plans.notSet') : t('plans.perMonth', { amount: formatAmount(plan.monthlyPriceAed) ?? '' })}
                </p>
              </div>
              <p className="ed-pr-for">
                <span className="ed-pr-key" aria-hidden>
                  {t('plans.for')}
                </span>
                <span className="ed-sr">{t('plans.for')}: </span>
                {t(`plans.${plan.nameKey}.for`)}
              </p>
              <p className="ed-pr-who">
                <span className="ed-pr-key" aria-hidden>
                  {t('plans.decides')}
                </span>
                <span className="ed-sr">{t('plans.decides')}: </span>
                <u className="ed-signed-name">{t(`plans.${plan.nameKey}.decides`)}</u>
              </p>
            </li>
          ))}
        </ul>
      </Section>
    </>
  )
}
