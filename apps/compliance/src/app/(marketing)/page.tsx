/**
 * identlayer.com home (docs/site/DIRECTION.md, section 10.1).
 *
 * Static. Server components throughout; the only client code is the film
 * player, the journey's ScrollSequence and the shared MotionRoot.
 */
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { Guides } from '@/components/marketing/home/Guides'
import { Hero } from '@/components/marketing/home/Hero'
import { Inspector } from '@/components/marketing/home/Inspector'
import { Journey } from '@/components/marketing/home/Journey'
import { Pricing } from '@/components/marketing/home/Pricing'
import { Sectors } from '@/components/marketing/home/Sectors'
import { Security } from '@/components/marketing/home/Security'
import { Statement } from '@/components/marketing/home/Statement'
import { Closing } from '@/components/marketing/site/Closing'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('marketing.meta')
  const title = t('title')
  const description = t('description')
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: '/' },
    openGraph: {
      title,
      description,
      url: '/',
      siteName: 'identlayer',
      type: 'website',
      images: [{ url: '/site/hero-poster.png', width: 1920, height: 1080, alt: t('posterAlt') }],
      videos: [{ url: '/site/hero.mp4', width: 1920, height: 1080, type: 'video/mp4' }],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/site/hero-poster.png'] },
  }
}

const STRUCTURED = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'Organization', name: 'identlayer', url: 'https://identlayer.com' },
    { '@type': 'WebSite', name: 'identlayer', url: 'https://identlayer.com' },
    {
      '@type': 'SoftwareApplication',
      name: 'identlayer',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      description: 'Compliance software for UAE real estate brokers: customer checks, owner tracing, source of funds, screening and report drafts, kept on one record.',
    },
  ],
}

export default function MarketingHome() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED) }} />
      <Hero />
      <Statement />
      <Sectors />
      <Journey />
      <Inspector />
      <Security />
      <Pricing />
      <Guides />
      <Closing />
    </>
  )
}
