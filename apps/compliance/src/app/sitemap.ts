/**
 * identlayer.com's sitemap: every marketing page that is open to search, from
 * the one list in components/marketing/site/pages.ts. Drafts (privacy, terms)
 * and the product surfaces are left out. No last-modified date is given except
 * for the guides, which carry the day they were last read against the sources.
 */
import type { MetadataRoute } from 'next'
import { CHECKED_ON } from '@/components/marketing/guides/guides'
import { abs } from '@/components/marketing/site/ld'
import { GUIDE_PAGES, PAGES } from '@/components/marketing/site/pages'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...PAGES.filter((entry) => entry.index).map((entry) => ({ url: abs(entry.path), priority: entry.priority })),
    ...GUIDE_PAGES.map((entry) => ({ url: abs(entry.path), lastModified: CHECKED_ON, priority: 0.6 })),
  ]
}
