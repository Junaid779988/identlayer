import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { CalmNotFound, callerForNotFound, FramedNotFound } from '@/components/shell/NotFound'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('system')
  return { title: t('badAddress.title'), robots: { index: false, follow: false } }
}

/**
 * Where src/proxy.ts sends an address Next itself cannot decode (a broken
 * percent escape such as %E0%A4%A), with status 400, in place of Next's raw
 * error page. It names nothing from the address. Signed in, it has the same
 * frame and home link as the root 404.
 */
export default async function AddressNotReadable() {
  const user = await callerForNotFound()
  return user === null ? <CalmNotFound words="badAddress" /> : <FramedNotFound user={user} words="badAddress" />
}
