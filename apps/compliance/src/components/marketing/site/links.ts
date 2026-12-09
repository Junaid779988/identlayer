/**
 * The marketing site map in one place (docs/site/DIRECTION.md, sections 6
 * and 9), so the nav, the mobile menu, the footer and the sitemap agree.
 * Labels are message keys under `marketing.nav` or `marketing.footer`.
 *
 * Several of these routes are built by the page builders who follow the home
 * page. A link here may point at a page that does not exist yet.
 */
export const NAV_LINKS = [
  { key: 'realEstate', href: '/real-estate' },
  { key: 'how', href: '/how-it-works' },
  { key: 'inspection', href: '/inspection' },
  { key: 'security', href: '/security' },
  { key: 'pricing', href: '/pricing' },
  { key: 'guides', href: '/guides' },
] as const

export const SECTOR_LINKS = {
  'ae.real_estate': '/real-estate',
  'ae.dpms': '/sectors/precious-metals-and-stones',
  'ae.csp': '/sectors/corporate-service-providers',
  'ae.auditors': '/sectors/auditors-and-accountants',
} as const

export const ROUTES = {
  home: '/',
  start: '/sign-up',
  signIn: '/sign-in',
  walkthrough: '/contact',
  about: '/about',
  contact: '/contact',
  privacy: '/privacy',
  terms: '/terms',
  status: '/status',
} as const
