/**
 * What an inspector sees (docs/site/DIRECTION.md, section 10.5).
 *
 * The pack assembled part by part (the pinned sequence), why the record can
 * be trusted and what a hash does not do, the rest of the programme with what
 * identlayer holds today, and the closing. Every claim about hashes is what
 * packages/core does: events.ts (the chained record and verifyChain) and
 * manifest.ts (issued files, verifyManifest).
 */
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { DEMO } from '@/components/marketing/graphics/demo'
import { PageHero } from '@/components/marketing/inner/PageHero'
import { Chain } from '@/components/marketing/inspection/Chain'
import { PackSequence } from '@/components/marketing/inspection/PackSequence'
import { Programme } from '@/components/marketing/inspection/Programme'
import { Refusal } from '@/components/marketing/inspection/Refusal'
import { Reveal } from '@/components/marketing/motion/Reveal'
import { Closing } from '@/components/marketing/site/Closing'
import { Caption, Lead, Section } from '@/components/marketing/site/parts'
import '@/components/marketing/inner/inner.css'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('marketing.inspection.meta')
  const title = t('title')
  const description = t('description')
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: '/inspection' },
    openGraph: { title, description, url: '/inspection', siteName: 'identlayer', type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  }
}

export default async function InspectionPage() {
  const t = await getTranslations('marketing.inspection')
  const g = await getTranslations('marketing.graphics')
  return (
    <>
      <PageHero id="inspection-title" title={t('title')} sub={t('sub')}>
        <p className="mk-ph-hash" aria-hidden>
          <span>{g('pack.hashTitle')}</span>
          <code>{DEMO.recordHash.join(' ')}</code>
        </p>
      </PageHero>
      <PackSequence />
      <Section labelledBy="trust-title" innerClassName="mk-trust">
        <div className="mk-trust-head">
          <Reveal>
            <h2 id="trust-title" className="mk-h2">
              {t('trust.title')}
            </h2>
          </Reveal>
          <Reveal step={1}>
            <Lead>{t('trust.lead')}</Lead>
          </Reveal>
        </div>
        <Reveal step={1} className="mk-trust-chain">
          <Chain />
          <Caption>{t('trust.caption')}</Caption>
        </Reveal>
        <div className="mk-trust-more">
          <Reveal className="mk-trust-block">
            <h3>{t('manifest.title')}</h3>
            <p>{t('manifest.body')}</p>
            <Refusal className="mk-trust-refusal" />
            <Caption>{g('officerCaption')}</Caption>
          </Reveal>
          <Reveal step={1} className="mk-trust-block">
            <h3>{t('limits.title')}</h3>
            <p>{t('limits.body')}</p>
          </Reveal>
        </div>
      </Section>
      <Programme />
      <Closing title={t('closing.title')} body={t('closing.body')} />
    </>
  )
}
