'use client'

import { Button, EmptyState, OverlapIllustration } from '@identlayer/ui'
import { useTranslations } from 'next-intl'

/**
 * A console page that failed. It stays inside the shell, so the rail still
 * works, and it shows nothing about what failed: details go to the server
 * log, never to the screen.
 */
export default function ConsoleError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('system')
  return (
    <div className="flex flex-col gap-8" data-testid="console-error">
      <h1 className="text-section text-ink md:text-page">{t('error.title')}</h1>
      <EmptyState illustration={<OverlapIllustration />} message={t('error.body')} action={<Button onClick={reset}>{t('error.retry')}</Button>} />
    </div>
  )
}
