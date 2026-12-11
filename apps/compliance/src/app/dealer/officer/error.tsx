'use client'

import { Button, EmptyState, OverlapIllustration } from '@identlayer/ui'
import { useTranslations } from 'next-intl'

/**
 * A dealer page that failed. It stays inside the shell, so the rail still
 * works, and shows nothing about what failed: details go to the server log.
 */
export default function DealerError({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations('system')
  return (
    <div className="flex flex-col gap-16" data-testid="dealer-error">
      <h1 className="text-section text-ink md:text-page">{t('error.title')}</h1>
      <EmptyState illustration={<OverlapIllustration sector="saffron" />} message={t('error.body')} action={<Button onClick={retry}>{t('error.retry')}</Button>} />
    </div>
  )
}
