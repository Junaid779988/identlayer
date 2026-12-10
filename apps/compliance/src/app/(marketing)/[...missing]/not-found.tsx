/**
 * The 404 for an address no route serves, inside the marketing layout. The
 * same calm page as the site's 404, with one difference: a signed-in person
 * is led to their own home ("Go to my home", notFoundFrameFor: homePathFor,
 * or the second factor while it is owed) instead of the site's home page. It
 * reads the session here, in the catch-all's own segment, so the marketing
 * layout and every other marketing page stay static.
 */
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { MarketingNotFoundBody } from '@/components/marketing/site/NotFoundBody'
import { callerForNotFound } from '@/components/shell/NotFound'
import { notFoundFrameFor } from '@/components/shell/not-found-frame'
import '@/components/marketing/company/notfound.css'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('marketing.notFound.meta')
  return { title: { absolute: t('title') }, robots: { index: false, follow: true } }
}

export default async function MissingNotFound() {
  const user = await callerForNotFound()
  return <MarketingNotFoundBody home={user === null ? null : notFoundFrameFor(user).home} />
}
