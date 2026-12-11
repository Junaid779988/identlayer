import { useTranslations } from 'next-intl'

/** Shown while a setup step loads. Shared words only. */
export default function Loading() {
  const t = useTranslations('common')
  return (
    <div className="flex flex-col gap-16" role="status" aria-busy="true" data-testid="onboarding-loading">
      <span className="sr-only">{t('loading')}</span>
      <div aria-hidden className="h-1 w-full rounded-full bg-line motion-safe:animate-pulse" />
      <div aria-hidden className="flex flex-col gap-3">
        <div className="h-8 w-1/2 rounded-control bg-line motion-safe:animate-pulse" />
        <div className="h-4 w-2/3 rounded-control bg-line motion-safe:animate-pulse" />
      </div>
      <div aria-hidden className="h-64 rounded-index bg-line motion-safe:animate-pulse" />
    </div>
  )
}
