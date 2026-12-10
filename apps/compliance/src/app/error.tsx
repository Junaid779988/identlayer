'use client'

import { Button } from '@identlayer/ui'
import { useTranslations } from 'next-intl'
import { BrandMark } from '@/components/BrandMark'

/**
 * The error page. It shows no detail of what failed: details go to the server log, never to the screen.
 * "Try again" calls Next's `retry`, which re-fetches and renders the segment again; `reset` only clears
 * the boundary and renders the same failed server output (node_modules/next/dist/docs/app/api-reference/file-conventions/error.md,
 * "retry"). Same fix as `global-error.tsx` (copy pass review).
 */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations('system')
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-mist px-6 py-16 text-center text-ink" data-testid="error-page">
      <BrandMark />
      <div className="flex max-w-[52ch] flex-col gap-3">
        <h1 className="text-section">{t('error.title')}</h1>
        <p className="text-body text-ink-2">{t('error.body')}</p>
      </div>
      <Button onClick={retry}>{t('error.retry')}</Button>
    </main>
  )
}
