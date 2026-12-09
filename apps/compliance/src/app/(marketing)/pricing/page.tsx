/**
 * Pricing (docs/site/v2/DIRECTION.md, section 10.6). One screen: what a plan
 * will include, the one line that says prices are not set, and the button.
 * Under it, the plans as src/config/plans.ts lists them, each with who it is
 * for and who decides on a buyer. No amount appears: every price there is
 * null, and the page never invents one.
 */
import { getTranslations } from 'next-intl/server'
import { ROUTES } from '@/components/marketing/site/links'
import { say } from '@/components/marketing/site/rich'
import { Body, Button, Head, Lede, Notes, Section } from '@/components/marketing/site/type'
import { PLANS } from '@/config/plans'
import { PageLd, pageMetadata } from '@/components/marketing/site/seo'
import '@/components/marketing/company/company.css'

export const generateMetadata = () => pageMetadata('pricing')

export default async function PricingPage() {
  const t = await getTranslations('marketing.pricing')
  const names = await getTranslations('billing.plans')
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
            <p>{t('line')}</p>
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
          {PLANS.map((plan) => (
            <li key={plan.id} className="ed-pr-plan">
              <h3 className="ed-pr-name">{names(plan.nameKey)}</h3>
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
