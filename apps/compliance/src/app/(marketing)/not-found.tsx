/**
 * The marketing 404 (docs/site/v2/DIRECTION.md, section 10.11): the head, one
 * line and one link. No illustration.
 */
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { ROUTES } from '@/components/marketing/site/links'
import { Head, Lede, Section, TextLink } from '@/components/marketing/site/type'
/* Its own small sheet: whatever this file imports, every marketing page loads. */
import '@/components/marketing/company/notfound.css'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('marketing.notFound.meta')
  return { title: { absolute: t('title') }, robots: { index: false, follow: true } }
}

export default async function MarketingNotFound() {
  const t = await getTranslations('marketing.notFound')
  return (
    <Section className="ed-nf" labelledBy="nf-head" rule={false}>
      <Head as="h1" id="nf-head">
        {t('title')}
      </Head>
      <Lede>
        <p data-testid="not-found">{t('body')}</p>
        <TextLink href={ROUTES.home}>{t('home')}</TextLink>
      </Lede>
    </Section>
  )
}
