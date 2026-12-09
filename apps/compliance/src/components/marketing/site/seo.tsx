/**
 * Metadata and structured data for every marketing page, from one list
 * (pages.ts). A page calls
 *
 *   export const generateMetadata = () => pageMetadata('pricing')
 *
 * and renders <PageLd page="pricing" /> once. Guides use guideMetadata(slug)
 * and <GuideLd slug={slug} />. Words come from each page's `meta` messages;
 * the Open Graph card is drawn by src/app/og/[[...path]]/route.tsx.
 */
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { CHECKED_ON } from '../guides/guides'
import { abs, article, breadcrumbs, graph, organization, serialise, SITE_NAME, software, website } from './ld'
import { GUIDE_PAGES, ogPath, page, PAGES, shortTitle, type GuidePage, type PageKey, type SitePage } from './pages'

/** The Open Graph card's size (src/app/og). */
export const OG_SIZE = { width: 1200, height: 630 } as const
/** The home page shares the film's last frame (scripts/site/export-hero.mjs). */
const POSTER = { url: '/site/hero-poster.png', width: 1920, height: 1080 } as const
/* Absolute: Next.js resolves images against metadataBase but not videos. */
const FILM = { url: abs('/site/hero.mp4'), width: 1920, height: 1080, type: 'video/mp4' } as const

type Loose = ((key: string) => string) & { has: (key: string) => boolean }

async function words(): Promise<Loose> {
  return (await getTranslations('marketing')) as unknown as Loose
}

const metaKey = (namespace: string, key: string) => (namespace === '' ? `meta.${key}` : `${namespace}.meta.${key}`)

function build(input: { path: string; title: string; description: string; image: { url: string; width: number; height: number; alt: string }; index: boolean; type: 'website' | 'article'; video?: true }): Metadata {
  const { path, title, description, image } = input
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    ...(input.index ? {} : { robots: { index: false, follow: true } }),
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      locale: 'en',
      type: input.type,
      images: [image],
      ...(input.video ? { videos: [FILM] } : {}),
    },
    twitter: { card: 'summary_large_image', title, description, images: [{ url: image.url, alt: image.alt }] },
  }
}

export async function pageMetadata(key: PageKey): Promise<Metadata> {
  const t = await words()
  const entry = page(key)
  const title = t(metaKey(entry.meta, 'title'))
  const description = t(metaKey(entry.meta, 'description'))
  if (key === 'home') {
    return build({ path: entry.path, title, description, index: true, type: 'website', video: true, image: { ...POSTER, alt: t('meta.posterAlt') } })
  }
  const image = { url: ogPath(entry.path), ...OG_SIZE, alt: t(entry.head) }
  return build({ path: entry.path, title, description, index: entry.index, type: 'website', image })
}

function guide(slug: string): GuidePage {
  const found = GUIDE_PAGES.find((entry) => entry.slug === slug)
  if (!found) throw new Error(`No guide ${slug}`)
  return found
}

export async function guideMetadata(slug: string): Promise<Metadata> {
  const t = await words()
  const entry = guide(slug)
  const title = t(`${entry.meta}.meta.title`)
  const description = t(`${entry.meta}.meta.description`)
  const image = { url: ogPath(entry.path), ...OG_SIZE, alt: t(entry.head) }
  return build({ path: entry.path, title, description, index: true, type: 'article', image })
}

function crumb(t: Loose, entry: SitePage): { name: string; path: string } {
  const named = metaKey(entry.meta, 'crumb')
  return { name: t.has(named) ? t(named) : shortTitle(t(metaKey(entry.meta, 'title'))), path: entry.path }
}

function Script({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serialise(data) }} />
}

/**
 * The page's structured data: the organisation and site on the home page, the
 * software where a page describes it, and a breadcrumb on every inner page.
 */
export async function PageLd({ page: key }: { page: PageKey }) {
  const t = await words()
  const entry = page(key)
  const home = PAGES[0]!
  const things = []
  if (key === 'home') things.push(organization(), website())
  if (entry.software) things.push(software(t('meta.description')))
  if (key !== 'home') things.push(breadcrumbs([{ name: SITE_NAME, path: home.path }, crumb(t, entry)]))
  return <Script data={graph(...things)} />
}

export async function GuideLd({ slug }: { slug: string }) {
  const t = await words()
  const entry = guide(slug)
  const index = page('guides')
  return (
    <Script
      data={graph(
        article({
          headline: t(entry.head),
          description: t(`${entry.meta}.meta.description`),
          path: entry.path,
          image: ogPath(entry.path),
          checked: CHECKED_ON,
        }),
        breadcrumbs([
          { name: SITE_NAME, path: '/' },
          crumb(t, index),
          { name: t(entry.head), path: entry.path },
        ]),
      )}
    />
  )
}
