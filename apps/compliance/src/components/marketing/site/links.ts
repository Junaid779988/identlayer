/**
 * The site map in one place (docs/site/v2/DIRECTION.md, section 9), so the
 * nav, the menu and the footer agree. Labels are message keys under
 * `marketing.site`. Guides are linked from the footer now that they are published (section 9).
 */
export const ROUTES = {
  home: '/',
  realEstate: '/real-estate',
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

/** The four links in the bar at 760 px and wider. */
export const NAV = [
  { key: 'realEstate', href: ROUTES.realEstate },
  { key: 'how', href: ROUTES.how },
  { key: 'inspection', href: ROUTES.inspection },
  { key: 'pricing', href: ROUTES.pricing },
] as const

/** The six links in the phone menu. */
export const MENU = [
  { key: 'realEstate', href: ROUTES.realEstate },
  { key: 'how', href: ROUTES.how },
  { key: 'inspection', href: ROUTES.inspection },
  { key: 'security', href: ROUTES.security },
  { key: 'pricing', href: ROUTES.pricing },
  { key: 'about', href: ROUTES.about },
] as const

export const FOOTER = {
  product: [
    { key: 'realEstate', href: ROUTES.realEstate },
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
