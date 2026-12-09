import { Button, EmptyState, OrbitIllustration } from '@identlayer/ui'
import { LogOut } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { unstable_rethrow } from 'next/navigation'
import type { SessionUser } from '../../server/access'
import { getCaller } from '../../server/session'
import { signOutAction } from '../../server/session-actions'
import { BrandMark } from '../BrandMark'
import { notFoundFrameFor } from './not-found-frame'

/*
 * The 404 a signed-in person meets. It is one answer for every case: an
 * address that was never a page, a record that does not exist and a record
 * this person may not see all read the same, word for word. It says nothing
 * about what was asked for, and its one action leads to the person's own home
 * (notFoundFrameFor: homePathFor, or the second factor while it is owed), the same place sign-in and "Go to my home" lead.
 */

/** The signed-in person, or null. A 404 never fails on its own: a session that cannot be read is treated as signed out. */
export async function callerForNotFound(): Promise<SessionUser | null> {
  try {
    return await getCaller()
  } catch (error) {
    /* Next's own signals (dynamic rendering, redirects) must pass through. */
    unstable_rethrow(error)
    return null
  }
}

/** `notFound` for an address with no page behind it; `badAddress` for one that cannot even be read (a broken percent escape). */
export type NotFoundWords = 'notFound' | 'badAddress'

/** The words and the one action. Shared by the framed root 404 and every surface's 404 inside its rail. */
export async function NotFoundMessage({ user, words = 'notFound' }: { user: SessionUser | null; words?: NotFoundWords }) {
  const t = await getTranslations('system')
  const home = user === null ? '/' : notFoundFrameFor(user).home
  return (
    <div className="flex flex-col items-center gap-6 py-16 text-center" data-testid={words === 'notFound' ? 'not-found' : 'bad-address'}>
      <OrbitIllustration />
      <div className="flex max-w-reading flex-col gap-3">
        <h1 className="text-section text-ink md:text-page">{t(`${words}.title`)}</h1>
        <p className="text-body text-ink-2">{t(`${words}.body`)}</p>
      </div>
      <Button asChild>
        <NextLink href={home} data-testid="not-found-home">
          {user === null ? t('notFound.home') : t('notFound.myHome')}
        </NextLink>
      </Button>
    </div>
  )
}

/**
 * A surface's not-found.tsx: rendered inside the surface layout, so the rail
 * stays, and the person can carry on from where they were.
 */
export async function SurfaceNotFound() {
  return <NotFoundMessage user={await callerForNotFound()} />
}

/**
 * The root 404 for a signed-in person, on an address outside any surface:
 * the quiet frame setup uses (brand, organisation, sign out) around the same
 * message. The brand leads to the person's home, not to the marketing site.
 */
export async function FramedNotFound({ user, words = 'notFound' }: { user: SessionUser; words?: NotFoundWords }) {
  const c = await getTranslations('common')
  const { home, showPerson } = notFoundFrameFor(user)
  return (
    <div className="flex min-h-dvh flex-col bg-mist text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-canvas focus:p-3"
      >
        {c('shell.skipToContent')}
      </a>
      <header className="border-b border-line bg-canvas" data-testid="not-found-frame">
        <div className="mx-auto flex w-full max-w-content items-center justify-between gap-4 px-[var(--page-pad)] py-4">
          <NextLink href={home} className="rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-cobalt-500">
            <BrandMark />
          </NextLink>
          <div className="flex min-w-0 items-center gap-4">
            {showPerson ? (
              <span className="hidden min-w-0 flex-col text-end sm:flex" aria-label={c('shell.signedInAs', { name: user.displayName })}>
                <span className="truncate text-label text-ink">{user.displayName}</span>
                <span className="truncate text-caption text-ink-2">{user.orgName}</span>
              </span>
            ) : null}
            <form action={signOutAction}>
              <Button type="submit" variant="quiet" size="sm" icon={<LogOut aria-hidden size={20} strokeWidth={1.75} />}>
                {c('shell.signOut')}
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto flex w-full max-w-content flex-1 flex-col justify-center px-[var(--page-pad)] outline-none">
        <NotFoundMessage user={user} words={words} />
      </main>
    </div>
  )
}

/** The root 404 for someone signed out: the brand, the words and the way to the home page. Nothing else. */
export async function CalmNotFound({ words = 'notFound' }: { words?: NotFoundWords }) {
  const t = await getTranslations('system')
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-mist px-6 py-16 text-center text-ink" data-testid={words === 'notFound' ? 'not-found' : 'bad-address'}>
      <BrandMark />
      <h1 className="text-section">{t(`${words}.title`)}</h1>
      <EmptyState
        illustration={<OrbitIllustration />}
        message={t(`${words}.body`)}
        action={
          <Button asChild>
            <NextLink href="/">{t('notFound.home')}</NextLink>
          </Button>
        }
      />
    </main>
  )
}
