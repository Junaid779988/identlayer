/**
 * Pricing (docs/site/DIRECTION.md, section 10.7, with the owner's decision of
 * 9 December 2026: no prices anywhere, "Talk to us for pricing").
 *
 * The plans, what each includes, how pricing will work, and questions with
 * true answers. Plans are read from src/config/plans.ts; while every price
 * there is null, no amount appears on the page.
 */
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { PageHero } from '@/components/marketing/inner/PageHero'
import { Reveal } from '@/components/marketing/motion/Reveal'
import { Compare, HowPricing, PlanCards, Questions } from '@/components/marketing/pricing/Plans'
import { ROUTES } from '@/components/marketing/site/links'
import { Section } from '@/components/marketing/site/parts'
import '@/components/marketing/inner/inner.css'
import '@/components/marketing/pages.css'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('marketing.pricingPage.meta')
  const title = t('title')
  const description = t('description')
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: '/pricing' },
    openGraph: { title, description, url: '/pricing', siteName: 'identlayer', type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  }
}

export default async function PricingPage() {
  const t = await getTranslations('marketing.pricingPage')
  return (
    <>
      <PageHero id="pricing-title" title={t('title')} sub={t('sub')}>
        <div className="mk-cta mk-pp-hero-cta">
          <NextLink href={ROUTES.walkthrough} className="mk-btn mk-btn-primary">
            {t('action')}
          </NextLink>
          <NextLink href={ROUTES.start} className="mk-btn mk-btn-quiet">
            {t('start')}
          </NextLink>
        </div>
      </PageHero>
      <PlanCards />
      <Compare />
      <HowPricing />
      <Questions />
      <Section labelledBy="pricing-end" className="mk-pp-end">
        <Reveal className="mk-center">
          <h2 id="pricing-end" className="mk-pp-end-title">
            {t('fine')}
          </h2>
          <div className="mk-cta mk-pp-end-cta">
            <NextLink href={ROUTES.walkthrough} className="mk-btn mk-btn-primary">
              {t('action')}
            </NextLink>
            <NextLink href={ROUTES.start} className="mk-btn mk-btn-quiet">
              {t('start')}
            </NextLink>
          </div>
        </Reveal>
      </Section>
    </>
  )
}
