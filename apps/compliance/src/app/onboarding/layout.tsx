import { Button } from '@identlayer/ui'
import { LogOut } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { AccountProviders } from '@/components/account/AccountProviders'
import { BrandMark } from '@/components/BrandMark'
import { getCaller } from '@/server/session'
import { signOutAction } from '@/server/session-actions'

/**
 * Setup has its own quiet frame: the brand, the organisation and a way out.
 * No rail: setup is one sequence, and each page gates itself.
 */
export default async function OnboardingLayout({ children }: { children: ReactNode }) {
  const caller = await getCaller()
  if (caller === null) redirect('/sign-in')
  const t = await getTranslations('onboarding')
  const a = await getTranslations('auth')
  const c = await getTranslations('common')
  return (
    <div className="flex min-h-dvh flex-col bg-mist text-ink">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-canvas focus:p-3">
        {c('shell.skipToContent')}
      </a>
      <header className="border-b border-line bg-canvas">
        <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-4 px-[var(--page-pad)] py-4">
          <NextLink href="/" className="rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500">
            <BrandMark />
          </NextLink>
          <div className="flex min-w-0 items-center gap-4">
            <span className="hidden truncate text-label text-ink-2 sm:inline">{caller.orgName}</span>
            <form action={signOutAction}>
              <Button type="submit" variant="quiet" size="sm" icon={<LogOut aria-hidden size={20} strokeWidth={1.75} />}>
                {t('frame.signOut')}
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main id="main-content" className="mx-auto w-full max-w-[880px] flex-1 px-[var(--page-pad)] py-12 md:py-16">
        <AccountProviders closeLabel={a('toast.close')} regionLabel={a('toast.region')}>
          {children}
        </AccountProviders>
      </main>
    </div>
  )
}
