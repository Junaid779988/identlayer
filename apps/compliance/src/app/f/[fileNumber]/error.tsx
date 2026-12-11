'use client'

import { Button } from '@identlayer/ui'
import { useTranslations } from 'next-intl'
import NextLink from 'next/link'
import { BrandMark } from '@/components/BrandMark'

/**
 * The public file check's error page (claims pass, 11 December 2026). Anyone
 * holding a buyer file can open /f/[fileNumber] without signing in, so the
 * root `app/error.tsx` (then "tell your administrator") did not fit them. This
 * says the check gave no answer, that this says nothing against the file, and
 * offers "Try again" (Next's `retry`, not `reset`:
 * node_modules/next/dist/docs/app/api-reference/file-conventions/error.md,
 * "retry"). It shows no detail of what failed and no file number.
 */
export default function FileCheckError({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations('system')
  return (
    <main className="min-h-dvh bg-mist text-ink" data-testid="file-check-error">
      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-12 px-5 py-12 md:px-8 md:py-16">
        <NextLink href="/" aria-label={t('publicError.file.home')} className="self-start rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500">
          <BrandMark />
        </NextLink>
        <div className="flex flex-col gap-3">
          <h1 className="text-section">{t('publicError.file.title')}</h1>
          <p className="text-body text-ink-2">{t('publicError.file.body')}</p>
        </div>
        <div>
          <Button onClick={retry}>{t('publicError.file.retry')}</Button>
        </div>
      </div>
    </main>
  )
}
