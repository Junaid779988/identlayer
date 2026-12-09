import { Button, Link } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { BrandMark } from '@/components/BrandMark'

export default async function MarketingLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations('marketing')
  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 w-full max-w-content items-center justify-between gap-4 px-[var(--page-pad)]">
          <NextLink href="/" className="rounded-control">
            <BrandMark />
          </NextLink>
          <nav aria-label={t('nav.sectors')} className="flex items-center gap-4">
            <Link asChild quiet className="hidden md:inline-flex">
              <NextLink href="/#sectors">{t('nav.sectors')}</NextLink>
            </Link>
            <Link asChild quiet className="hidden md:inline-flex">
              <NextLink href="/#how">{t('nav.how')}</NextLink>
            </Link>
            <Link asChild quiet className="hidden md:inline-flex">
              <NextLink href="/#pricing">{t('nav.pricing')}</NextLink>
            </Link>
            <Link asChild quiet>
              <NextLink href="/sign-in">{t('nav.signIn')}</NextLink>
            </Link>
            <Button asChild size="sm" variant="brand">
              <NextLink href="/sign-up">{t('nav.start')}</NextLink>
            </Button>
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-line bg-mist">
        <div className="mx-auto flex w-full max-w-content flex-wrap items-center justify-between gap-4 px-[var(--page-pad)] py-8 text-caption text-ink-2">
          <span>{t('footer.rights')}</span>
          <span className="flex gap-4">
            <Link asChild quiet>
              <NextLink href="/status">{t('footer.status')}</NextLink>
            </Link>
            <Link asChild quiet>
              <NextLink href="/design">{t('footer.design')}</NextLink>
            </Link>
          </span>
        </div>
      </footer>
    </div>
  )
}
