/**
 * About (docs/site/v2/DIRECTION.md, section 10.9). Why identlayer exists, the
 * mark at the three sizes it is drawn for, and where things stand, in the
 * home page's own words. No team, investors, customers, counts or addresses:
 * the owner has supplied none.
 */
import { getTranslations } from 'next-intl/server'
import { MarkSizes } from '@/components/marketing/company/MarkSizes'
import { Body, Head, Lede, Section } from '@/components/marketing/site/type'
import { PageLd, pageMetadata } from '@/components/marketing/site/seo'
import '@/components/marketing/company/company.css'

export const generateMetadata = () => pageMetadata('about')

export default async function AboutPage() {
  const t = await getTranslations('marketing.about')
  const now = await getTranslations('marketing.home.now')
  return (
    <>
      <PageLd page="about" />
      <Section className="ed-co-top" labelledBy="ab-head" rule={false}>
        <Head as="h1" id="ab-head">
          {t('title')}
        </Head>
        <Lede>
          <p>{t('lede')}</p>
        </Lede>
      </Section>

      <Section className="ed-ab-mark" labelledBy="ab-mark">
        <Head id="ab-mark">{t('mark.title')}</Head>
        <Body>
          <p>{t('mark.body')}</p>
        </Body>
        <MarkSizes alt={t('mark.alt')} captions={[t('mark.small'), t('mark.mid'), t('mark.large')]} />
      </Section>

      <Section className="ed-ab-now" labelledBy="ab-now">
        <Head id="ab-now" size="xl">
          {t('now.title')}
        </Head>
        <Lede>
          <p>{now('body')}</p>
        </Lede>
      </Section>
    </>
  )
}
