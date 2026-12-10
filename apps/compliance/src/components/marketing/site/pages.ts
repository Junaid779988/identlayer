/**
 * Every marketing page in one list, for the metadata helper, the sitemap, the
 * Open Graph cards and the test that holds them together (seo.test.ts). A
 * page that is not in this list fails that test.
 *
 * `meta` is the message namespace under `marketing` that holds the page's
 * `meta.title` and `meta.description`; `head` is the key of its display head,
 * which the page's Open Graph card prints. Pure data: no Next.js imports, so
 * the test can read it.
 */
import { GUIDES } from '../guides/guides'
import { ROUTES } from './links'

export type PageKey =
  | 'home'
  | 'realEstate'
  | 'dpms'
  | 'csp'
  | 'auditors'
  | 'how'
  | 'inspection'
  | 'security'
  | 'pricing'
  | 'comingNext'
  | 'about'
  | 'contact'
  | 'privacy'
  | 'terms'
  | 'guides'

export type SitePage = {
  key: PageKey
  path: string
  /** The route folder under src/app/(marketing), '' for the home page. */
  folder: string
  /** Namespace under `marketing` that holds `meta.title` and `meta.description`. */
  meta: string
  /** Key under `marketing` of the page's display head, printed on its Open Graph card. */
  head: string
  /** Drafts and the 404 are kept out of search and out of the sitemap. */
  index: boolean
  /** The sitemap's hint, 0 to 1. Product pages first. */
  priority: number
  /** What the software is, said once on the pages that describe it. */
  software?: true
}

export const PAGES: readonly SitePage[] = [
  { key: 'home', path: ROUTES.home, folder: '', meta: '', head: 'meta.title', index: true, priority: 1, software: true },
  { key: 'realEstate', path: ROUTES.realEstate, folder: 'real-estate', meta: 'realEstate', head: 'realEstate.hero.title', index: true, priority: 0.9, software: true },
  { key: 'dpms', path: ROUTES.dpms, folder: 'precious-metals-and-stones', meta: 'sectors.dpms', head: 'sectors.dpms.hero.title', index: true, priority: 0.7, software: true },
  { key: 'csp', path: ROUTES.csp, folder: 'corporate-service-providers', meta: 'sectors.csp', head: 'sectors.csp.hero.title', index: true, priority: 0.7, software: true },
  { key: 'auditors', path: ROUTES.auditors, folder: 'auditors-and-accountants', meta: 'sectors.auditors', head: 'sectors.auditors.hero.title', index: true, priority: 0.7, software: true },
  { key: 'how', path: ROUTES.how, folder: 'how-it-works', meta: 'how', head: 'how.title', index: true, priority: 0.8 },
  { key: 'inspection', path: ROUTES.inspection, folder: 'inspection', meta: 'inspection', head: 'inspection.title', index: true, priority: 0.8 },
  { key: 'security', path: ROUTES.security, folder: 'security', meta: 'security', head: 'security.title', index: true, priority: 0.7 },
  { key: 'pricing', path: ROUTES.pricing, folder: 'pricing', meta: 'pricing', head: 'pricing.title', index: true, priority: 0.6 },
  { key: 'comingNext', path: ROUTES.comingNext, folder: 'coming-next', meta: 'comingNext', head: 'comingNext.title', index: true, priority: 0.5 },
  { key: 'guides', path: ROUTES.guides, folder: 'guides', meta: 'guides', head: 'guides.index.title', index: true, priority: 0.7 },
  { key: 'about', path: ROUTES.about, folder: 'about', meta: 'about', head: 'about.title', index: true, priority: 0.5 },
  { key: 'contact', path: ROUTES.contact, folder: 'contact', meta: 'contact', head: 'contact.title', index: true, priority: 0.6 },
  { key: 'privacy', path: ROUTES.privacy, folder: 'privacy', meta: 'legal.privacy', head: 'legal.privacy.title', index: false, priority: 0.1 },
  { key: 'terms', path: ROUTES.terms, folder: 'terms', meta: 'legal.terms', head: 'legal.terms.title', index: false, priority: 0.1 },
]

/** One guide, as a page: it hangs under /guides and is an Article. */
export type GuidePage = { slug: string; key: string; path: string; meta: string; head: string }

export const GUIDE_PAGES: readonly GuidePage[] = GUIDES.map((guide) => ({
  slug: guide.slug,
  key: guide.key,
  path: `${ROUTES.guides}/${guide.slug}`,
  meta: `guides.items.${guide.key}`,
  head: `guides.items.${guide.key}.title`,
}))

export function page(key: PageKey): SitePage {
  const found = PAGES.find((entry) => entry.key === key)
  if (!found) throw new Error(`No marketing page ${key}`)
  return found
}

/** "Pricing | identlayer" gives "Pricing", for a breadcrumb or a tab. */
export function shortTitle(title: string): string {
  return title.replace(/\s*\|\s*identlayer$/, '')
}

/** The Open Graph card's address for a path: /og for the home page, /og/real-estate, /og/guides/source-of-funds. */
export function ogPath(path: string): string {
  return path === '/' ? '/og' : `/og${path}`
}
