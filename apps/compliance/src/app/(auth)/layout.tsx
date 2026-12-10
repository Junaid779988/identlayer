import { FilesIllustration, ICON_SIZE } from '@identlayer/ui'
import { Check } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { AccountProviders } from '@/components/account/AccountProviders'
import { BrandMark } from '@/components/BrandMark'
import { dataMode } from '@/server/env'

/**
 * Sign-in and sign-up. Two columns from tablet width: a calm panel on mist
 * that says what the product is for, and the task itself on canvas. On a
 * phone the panel steps aside and the task comes first.
 */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations('auth')
  const c = await getTranslations('common')
  const points = ['one', 'two', 'three'] as const
  return (
    <div className="min-h-dvh bg-canvas text-ink md:grid md:grid-cols-12">
      <aside className="hidden flex-col justify-between gap-16 bg-mist p-12 md:col-span-5 md:flex lg:p-16">
        <NextLink href="/" className="self-start rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500">
          <BrandMark />
        </NextLink>
        <div className="flex max-w-[44ch] flex-col gap-8">
          <FilesIllustration sector="lagoon" size={200} />
          <div className="flex flex-col gap-4">
            <p className="text-section text-ink">{t('aside.title')}</p>
            <p className="text-body text-ink-2">{t('aside.body')}</p>
          </div>
          <ul className="flex flex-col gap-3">
            {points.map((point) => (
              <li key={point} className="flex items-start gap-3 text-body text-ink">
                <span aria-hidden className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full bg-lagoon-100 text-lagoon-700">
                  <Check aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
                </span>
                <span>{t(`aside.points.${point}`)}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-caption text-ink-2">{dataMode() === 'local' ? t('aside.local') : c('brand')}</p>
      </aside>
      <main id="main-content" className="flex min-h-dvh flex-col gap-12 px-5 py-8 sm:px-8 md:col-span-7 md:px-16 md:py-16">
        <NextLink href="/" className="self-start rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500 md:hidden">
          <BrandMark />
        </NextLink>
        <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col justify-center">
          <AccountProviders closeLabel={t('toast.close')} regionLabel={t('toast.region')}>
            {children}
          </AccountProviders>
        </div>
      </main>
    </div>
  )
}
