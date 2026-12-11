import { useTranslations } from 'next-intl'

/**
 * Shown while a developer page loads. Shared words only and no shape of any
 * file, because a loading state is sent before the page's own gate has run.
 */
export default function Loading() {
  const t = useTranslations('common')
  return (
    <div className="flex flex-col gap-16" role="status" aria-busy="true" data-testid="developer-loading">
      <span className="sr-only">{t('loading')}</span>
      <div aria-hidden className="flex flex-col gap-3">
        <div className="h-8 w-2/3 max-w-reading rounded-control bg-line motion-safe:animate-pulse" />
        <div className="h-4 w-1/3 rounded-control bg-line motion-safe:animate-pulse" />
      </div>
      <div aria-hidden className="grid gap-6 md:grid-cols-2">
        <div className="h-48 rounded-index bg-line motion-safe:animate-pulse" />
        <div className="h-48 rounded-index bg-line motion-safe:animate-pulse" />
      </div>
    </div>
  )
}
