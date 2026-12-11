'use client'

import { Button, EmptyState, OverlapIllustration } from '@identlayer/ui'
import { useTranslations } from 'next-intl'

/**
 * A setup step that failed. Nothing about what failed is shown; progress already saved stays saved.
 * Setup is the new firm's owner's own work (`onboarding.ts`: only the owner may run it), so there is no
 * administrator to tell: the words (`system.onboardingError`, film pass) say the finished steps are kept and
 * that setup resumes at the first step not done (`OnboardingStart`), and this segment's layout keeps the
 * sign out button beside them.
 */
export default function OnboardingError({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations('system')
  return (
    <div className="flex flex-col gap-16" data-testid="onboarding-error">
      <h1 className="text-section text-ink md:text-page">{t('onboardingError.title')}</h1>
      <EmptyState illustration={<OverlapIllustration sector="lagoon" />} message={t('onboardingError.body')} action={<Button onClick={retry}>{t('onboardingError.retry')}</Button>} />
    </div>
  )
}
