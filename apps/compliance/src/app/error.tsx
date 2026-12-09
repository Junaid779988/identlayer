'use client'

import { Button } from '@identlayer/ui'
import { useTranslations } from 'next-intl'
import { BrandMark } from '@/components/BrandMark'

/** The error page. It shows no detail of what failed: details go to the server log, never to the screen. */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('system')
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-mist px-6 py-16 text-center text-ink" data-testid="error-page">
      <BrandMark />
      <div className="flex max-w-[52ch] flex-col gap-3">
        <h1 className="text-section">{t('error.title')}</h1>
        <p className="text-body text-ink-2">{t('error.body')}</p>
      </div>
      <Button onClick={reset}>{t('error.retry')}</Button>
    </main>
  )
}
