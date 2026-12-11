import type { Metadata } from 'next'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale, getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import '@fontsource-variable/readex-pro'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import { clientMessages } from '@/i18n/messages'
import { failIfArmed } from '@/server/test-failure'
import './globals.css'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('system')
  return { title: t('meta.title'), description: t('meta.description') }
}

/** English only. The language comes from src/i18n/request.ts, so there is one place that names it. */
export default async function RootLayout({ children }: { children: ReactNode }) {
  /* Test only (IDENTLAYER_TEST_ERROR_PAGES, src/server/test-failure.ts): reaches global-error.tsx through a real failed request. Off, nothing is read. */
  failIfArmed('root')
  const locale = await getLocale()
  return (
    <html lang={locale} dir="ltr">
      <body>
        {/* Only the words a client component reads go to the browser. See clientMessages. */}
        <NextIntlClientProvider messages={clientMessages}>{children}</NextIntlClientProvider>
      </body>
    </html>
  )
}
