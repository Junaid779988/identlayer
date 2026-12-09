/**
 * /sectors/[slug]: the three sectors after real estate (DIRECTION.md,
 * section 10.3). Prerendered for the three slugs only; any other slug is a 404.
 * What each page says about its pack is read from the pack at build time.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { ComingSector } from '@/components/marketing/sector/ComingSector'
import { SECTOR_SLUGS, sectorKey, sectorStage, type SectorSlug } from '@/components/marketing/site/sectors'
import '@/components/marketing/sector/sector.css'

export const dynamicParams = false

export function generateStaticParams() {
  return Object.keys(SECTOR_SLUGS).map((slug) => ({ slug }))
}

function resolve(slug: string): { slug: SectorSlug; id: (typeof SECTOR_SLUGS)[SectorSlug] } | null {
  return slug in SECTOR_SLUGS ? { slug: slug as SectorSlug, id: SECTOR_SLUGS[slug as SectorSlug] } : null
}

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = resolve((await params).slug)
  if (!found) return {}
  const t = await getTranslations('marketing')
  const key = sectorKey(found.id) as 'ae_dpms' | 'ae_csp' | 'ae_auditors'
  const title = `${t(`sectors.${key}.name`)} | identlayer`
  const sector = t(`sectorPage.sectors.${key}.lower`)
  const description = t(`sectorPage.meta.${sectorStage(found.id)}`, { sector })
  const path = `/sectors/${found.slug}`
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: 'identlayer', type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  }
}

export default async function SectorPage({ params }: Props) {
  const found = resolve((await params).slug)
  if (!found) notFound()
  const t = await getTranslations('marketing')
  const key = sectorKey(found.id) as 'ae_dpms' | 'ae_csp' | 'ae_auditors'
  const structured = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'identlayer', item: 'https://identlayer.com/' },
      { '@type': 'ListItem', position: 2, name: t(`sectors.${key}.name`), item: `https://identlayer.com/sectors/${found.slug}` },
    ],
  }
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured) }} />
      <ComingSector id={found.id} slug={found.slug} />
    </>
  )
}
