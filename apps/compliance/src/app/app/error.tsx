'use client'

import { Button, EmptyState, OverlapIllustration } from '@identlayer/ui'
import { useTranslations } from 'next-intl'

/**
 * A workspace page that failed. It stays inside the shell, so the rail still
 * works, and shows nothing about what failed: details go to the server log.
 */
export default function WorkspaceError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('system')
  return (
    <div className="flex flex-col gap-8" data-testid="workspace-error">
      <h1 className="text-section text-ink md:text-page">{t('error.title')}</h1>
      <EmptyState illustration={<OverlapIllustration sector="lagoon" />} message={t('error.body')} action={<Button onClick={reset}>{t('error.retry')}</Button>} />
    </div>
  )
}
