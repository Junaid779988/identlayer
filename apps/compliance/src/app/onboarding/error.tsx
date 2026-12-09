'use client'

import { Button, EmptyState, OverlapIllustration } from '@identlayer/ui'
import { useTranslations } from 'next-intl'

/** A setup step that failed. Nothing about what failed is shown; progress already saved stays saved. */
export default function OnboardingError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('system')
  return (
    <div className="flex flex-col gap-8" data-testid="onboarding-error">
      <h1 className="text-section text-ink md:text-page">{t('error.title')}</h1>
      <EmptyState illustration={<OverlapIllustration sector="lagoon" />} message={t('error.body')} action={<Button onClick={reset}>{t('error.retry')}</Button>} />
    </div>
  )
}
