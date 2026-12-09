/**
 * Structured data for search engines (schema.org JSON-LD), as pure functions
 * so seo.test.ts can read them. It says only what the site says: no price, no
 * rating, no review, no address, no profile on another site, no publish date
 * we do not have. Words come in from the message file through the caller.
 */
export const SITE_URL = 'https://identlayer.com'
export const SITE_NAME = 'identlayer'

const ORG_ID = `${SITE_URL}/#organization`
const SITE_ID = `${SITE_URL}/#website`

export const abs = (path: string): string => (path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}`)

type Thing = Record<string, unknown>

export function organization(): Thing {
  return {
    '@type': 'Organization',
    '@id': ORG_ID,
    name: SITE_NAME,
    url: abs('/'),
    logo: { '@type': 'ImageObject', url: abs('/brand/icon-512.png'), width: 512, height: 512 },
  }
}

export function website(): Thing {
  return { '@type': 'WebSite', '@id': SITE_ID, name: SITE_NAME, url: abs('/'), publisher: { '@id': ORG_ID } }
}

/** The product. Prices are not set, so there is no `offers`, and there are no ratings. */
export function software(description: string): Thing {
  return {
    '@type': 'SoftwareApplication',
    '@id': `${SITE_URL}/#software`,
    name: SITE_NAME,
    url: abs('/'),
    description,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    inLanguage: 'en',
    publisher: { '@id': ORG_ID },
  }
}

/** Home, then each step to the page. The home page has no trail. */
export function breadcrumbs(trail: readonly { name: string; path: string }[]): Thing {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((step, index) => ({ '@type': 'ListItem', position: index + 1, name: step.name, item: abs(step.path) })),
  }
}

/** A guide. `checked` is the day it was last read against the sources, so it is the date modified, not a date published. */
export function article(input: { headline: string; description: string; path: string; image: string; checked: string }): Thing {
  return {
    '@type': 'Article',
    headline: input.headline,
    description: input.description,
    url: abs(input.path),
    mainEntityOfPage: abs(input.path),
    image: abs(input.image),
    dateModified: input.checked,
    inLanguage: 'en',
    author: { '@id': ORG_ID },
    publisher: { '@id': ORG_ID },
  }
}

export function graph(...things: Thing[]): Thing {
  return { '@context': 'https://schema.org', '@graph': things }
}

/** JSON for a script tag: `<` is escaped so no string in it can close the tag. */
export function serialise(data: Thing): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}
