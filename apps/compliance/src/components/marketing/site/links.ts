/**
 * The site map in one place (docs/site/v2/DIRECTION.md, section 9), so the
 * nav, the menu and the footer agree. Labels are message keys under
 * `marketing.site`. Guides are linked from the footer now that they are published (section 9).
 * Each kind of business has its own page (brief 7.6); the bar reaches them
 * through the Sectors list, the phone menu and the footer list them.
 */
export const ROUTES = {
  home: '/',
  realEstate: '/real-estate',
  dpms: '/precious-metals-and-stones',
  csp: '/corporate-service-providers',
  auditors: '/auditors-and-accountants',
  how: '/how-it-works',
  inspection: '/inspection',
  security: '/security',
  pricing: '/pricing',
  comingNext: '/coming-next',
  guides: '/guides',
  about: '/about',
  contact: '/contact',
  walkthrough: '/contact',
  signIn: '/sign-in',
  signUp: '/sign-up',
  start: '/sign-up',
  privacy: '/privacy',
  terms: '/terms',
  status: '/status',
} as const

/** The four kinds of business, in the order the site lists them: the Sectors list in the bar, the menu and the footer. */
export const SECTORS = [
  { key: 'realEstate', href: ROUTES.realEstate },
  { key: 'dpms', href: ROUTES.dpms },
  { key: 'csp', href: ROUTES.csp },
  { key: 'auditors', href: ROUTES.auditors },
] as const

/** The links in the bar at 900 px and wider, after the Sectors list. */
export const NAV = [
  { key: 'how', href: ROUTES.how },
  { key: 'inspection', href: ROUTES.inspection },
  { key: 'pricing', href: ROUTES.pricing },
] as const

/** The links in the phone menu: the four kinds of business, then the rest. */
export const MENU = [
  ...SECTORS,
  { key: 'how', href: ROUTES.how },
  { key: 'inspection', href: ROUTES.inspection },
  { key: 'security', href: ROUTES.security },
  { key: 'pricing', href: ROUTES.pricing },
  { key: 'about', href: ROUTES.about },
] as const

export const FOOTER = {
  sectors: SECTORS,
  product: [
    { key: 'how', href: ROUTES.how },
    { key: 'inspection', href: ROUTES.inspection },
    { key: 'security', href: ROUTES.security },
  ],
  company: [
    { key: 'about', href: ROUTES.about },
    { key: 'guides', href: ROUTES.guides },
    { key: 'pricing', href: ROUTES.pricing },
    { key: 'contact', href: ROUTES.contact },
  ],
  legal: [
    { key: 'privacy', href: ROUTES.privacy },
    { key: 'terms', href: ROUTES.terms },
  ],
} as const
