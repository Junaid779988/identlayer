/**
 * /real-estate: the built sector (docs/site/DIRECTION.md, section 10.2).
 *
 * Static. Every regulatory line on this page is listed with its rows in
 * src/components/marketing/sector/trace.ts, or is read from the real estate
 * pack itself (report triggers, retention events, the source of each check).
 */
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { Asks } from '@/components/marketing/sector/Asks'
import { Decides } from '@/components/marketing/sector/Decides'
import { Kept } from '@/components/marketing/sector/Kept'
import { RealEstateHero } from '@/components/marketing/sector/RealEstateHero'
import { ReportDue } from '@/components/marketing/sector/ReportDue'
import { Who } from '@/components/marketing/sector/Who'
import { Closing } from '@/components/marketing/site/Closing'
import '@/components/marketing/sector/sector.css'

const PATH = '/real-estate'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('marketing.realEstate.meta')
  const title = t('title')
  const description = t('description')
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: PATH },
    openGraph: { title, description, url: PATH, siteName: 'identlayer', type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  }
}

export default async function RealEstatePage() {
  const t = await getTranslations('marketing')
  const structured = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: 'identlayer',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        description: t('realEstate.meta.description'),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'identlayer', item: 'https://identlayer.com/' },
          { '@type': 'ListItem', position: 2, name: t('realEstate.meta.crumb'), item: `https://identlayer.com${PATH}` },
        ],
      },
    ],
  }
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured) }} />
      <RealEstateHero />
      <Who />
      <Asks />
      <ReportDue />
      <Decides />
      <Kept />
      <Closing />
    </>
  )
}
