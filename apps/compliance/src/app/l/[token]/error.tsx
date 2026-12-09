'use client'

import { Button } from '@identlayer/ui'
import { useTranslations } from 'next-intl'
import { BrandMark } from '@/components/BrandMark'

/**
 * When the link page itself fails to load. It says nothing of what failed
 * (details go to the server log) and offers the one thing that helps: trying
 * again. What the person already gave is saved on the link.
 */
export default function LinkError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('common')
  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-8 px-6 pt-8 pb-12 sm:pt-12" data-testid="link-error">
        <BrandMark />
        <div className="flex flex-col gap-3">
          <h1 className="text-section">{t('linkError.title')}</h1>
          <p className="text-body text-ink-2">{t('linkError.body')}</p>
        </div>
        <Button variant="primary" size="lg" fullWidth onClick={reset}>
          {t('linkError.retry')}
        </Button>
      </main>
    </div>
  )
}
