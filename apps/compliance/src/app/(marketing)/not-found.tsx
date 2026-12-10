/**
 * The marketing 404 (docs/site/v2/DIRECTION.md, section 10.11): the head, one
 * line and one link. No illustration. Static: the marketing layout reads no
 * session, and whatever this file does, every marketing page does too. An
 * unknown address is answered by the catch-all's own 404
 * ((marketing)/[...missing]/not-found.tsx), which knows who is signed in.
 */
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { MarketingNotFoundBody } from '@/components/marketing/site/NotFoundBody'
/* Its own small sheet: whatever this file imports, every marketing page loads. */
import '@/components/marketing/company/notfound.css'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('marketing.notFound.meta')
  return { title: { absolute: t('title') }, robots: { index: false, follow: true } }
}

export default async function MarketingNotFound() {
  return <MarketingNotFoundBody home={null} />
}
