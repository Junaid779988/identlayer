/**
 * How it works (docs/site/DIRECTION.md, section 10.4).
 *
 * The headline and the three steps as a rail, then the pinned sequence that
 * is the page's centrepiece, what happens after the decision, who does what,
 * and the closing. Static: server components, with the shared ScrollSequence
 * and MotionRoot as the only script.
 */
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { HowSequence } from '@/components/marketing/how/HowSequence'
import { Roles } from '@/components/marketing/how/Roles'
import { StepRail } from '@/components/marketing/how/StepRail'
import { PageHero } from '@/components/marketing/inner/PageHero'
import { Reveal } from '@/components/marketing/motion/Reveal'
import { Closing } from '@/components/marketing/site/Closing'
import { Facts } from '@/components/marketing/site/Facts'
import { ArrowLink, Section } from '@/components/marketing/site/parts'
import '@/components/marketing/inner/inner.css'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('marketing.how.meta')
  const title = t('title')
  const description = t('description')
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: '/how-it-works' },
    openGraph: { title, description, url: '/how-it-works', siteName: 'identlayer', type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  }
}

export default async function HowItWorksPage() {
  const t = await getTranslations('marketing.how')
  return (
    <>
      <PageHero id="how-title" title={t('title')} sub={t('sub')}>
        <StepRail />
      </PageHero>
      <HowSequence />
      <Section labelledBy="after-title">
        <Reveal>
          <h2 id="after-title" className="mk-h2">
            {t('after.title')}
          </h2>
        </Reveal>
        <Facts items={(['share', 'watch', 'inspect'] as const).map((key) => ({ title: t(`after.${key}.title`), body: t(`after.${key}.body`) }))} />
        <Reveal className="mk-after">
          <ArrowLink href="/inspection">{t('after.more')}</ArrowLink>
        </Reveal>
      </Section>
      <Roles />
      <Closing />
    </>
  )
}
