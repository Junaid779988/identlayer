/**
 * Search engines may read the marketing site and nothing else. The product
 * surfaces sit behind sign-in, the buyer link (/l/) carries a private token,
 * and the public file check (/f/) names a brokerage's file: none of them
 * belongs in an index. Each also sends its own noindex.
 */
import type { MetadataRoute } from 'next'
import { abs, SITE_URL } from '@/components/marketing/site/ld'

/** Paths no crawler should read. Shared with seo.test.ts. */
export const DISALLOW = [
  '/app$',
  '/app/',
  '/console',
  '/developer',
  '/admin',
  '/desk',
  '/onboarding',
  '/sign-in',
  '/sign-up',
  '/l/',
  '/f/',
  '/api/',
  '/dev/',
  '/design',
] as const

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: [...DISALLOW] }],
    sitemap: abs('/sitemap.xml'),
    host: SITE_URL,
  }
}
