/**
 * How it works (docs/site/v2/DIRECTION.md, section 10.3): the product at
 * real size, as flat screens on white, each named by the person who sees it.
 * No film and no scroll moment. Static, server components only.
 */
import { getTranslations } from 'next-intl/server'
import { Lanes } from '@/components/marketing/how/Lanes'
import { BuyerScreens, DecisionScreen, NewDealScreen } from '@/components/marketing/how/Screens'
import { Closing } from '@/components/marketing/site/Closing'
import { ROUTES } from '@/components/marketing/site/links'
import { plain } from '@/components/marketing/site/rich'
import { Body, Head, Lede, Section, TextLink } from '@/components/marketing/site/type'
import { PageLd, pageMetadata } from '@/components/marketing/site/seo'
import '@/components/marketing/how/how.css'

export const generateMetadata = () => pageMetadata('how')

export default async function HowItWorksPage() {
  const t = await getTranslations('marketing.how')
  return (
    <>
      <PageLd page="how" />
      <Section className="ed-hw-top" labelledBy="how-head" rule={false}>
        <Head as="h1" id="how-head">
          {t('title')}
        </Head>
        <Lede>
          <p>{t('standfirst')}</p>
        </Lede>
      </Section>

      <Section className="ed-hw-ch ed-hw-agent" labelledBy="how-agent">
        <Head id="how-agent" size="xl">
          {plain(t, 'agent.title')}
        </Head>
        <Body>
          <p>{t('agent.caption')}</p>
        </Body>
        <NewDealScreen />
      </Section>

      <Section className="ed-hw-ch ed-hw-buyer" labelledBy="how-buyer">
        <Head id="how-buyer" size="xl">
          {t('buyer.title')}
        </Head>
        <Body>
          <p>{t('buyer.caption')}</p>
        </Body>
        <BuyerScreens />
      </Section>

      <Section className="ed-hw-ch ed-hw-checks" labelledBy="how-checks">
        <Head id="how-checks" size="xl">
          {t('checks.title')}
        </Head>
        <Body>
          <p>{t('checks.caption')}</p>
        </Body>
        <Lanes />
      </Section>

      <Section className="ed-hw-ch ed-hw-decide" labelledBy="how-decide">
        <Head id="how-decide" size="xl">
          {plain(t, 'decide.title')}
        </Head>
        <Body>
          <p>{plain(t, 'decide.caption')}</p>
        </Body>
        <DecisionScreen />
      </Section>

      <Section className="ed-hw-after" labelledBy="how-after">
        <Head id="how-after" size="xl">
          {t('after.title')}
        </Head>
        <Lede>
          <p>{t('after.body')}</p>
          <p>
            <TextLink href={ROUTES.inspection}>{t('after.more')}</TextLink>
          </p>
        </Lede>
      </Section>

      <Closing title={t('closing')} />
    </>
  )
}
