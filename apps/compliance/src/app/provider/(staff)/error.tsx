'use client'

import { Button, EmptyState, OverlapIllustration } from '@identlayer/ui'
import { useTranslations } from 'next-intl'

/**
 * An engagement page that failed. It stays inside the shell, so the rail still
 * works, and shows nothing about what failed: details go to the server log.
 */
export default function EngagementError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('system')
  return (
    <div className="flex flex-col gap-8" data-testid="engagement-error">
      <h1 className="text-section text-ink md:text-page">{t('error.title')}</h1>
      <EmptyState illustration={<OverlapIllustration sector="iris" />} message={t('error.body')} action={<Button onClick={reset}>{t('error.retry')}</Button>} />
    </div>
  )
}
