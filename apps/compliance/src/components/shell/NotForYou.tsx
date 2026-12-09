import { Button, Link } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { homePathFor, SECOND_FACTOR_PATH, type SessionUser, type SurfaceId } from '../../server/access'
import { BrandMark } from '../BrandMark'

/**
 * The calm page a signed-in person sees when a surface is not theirs. It
 * names who the area is for and points them home. It never says what the
 * area contains.
 */
export async function NotForYou({
  surface,
  user,
  reason,
  embedded = false,
}: {
  surface: SurfaceId
  user: SessionUser
  reason: 'wrong_role' | 'mfa_required'
  /** True when it is shown inside a shell that already has the page's `main` and the brand. */
  embedded?: boolean
}) {
  const t = await getTranslations('common')
  const Frame = embedded ? 'div' : 'main'
  return (
    <Frame
      className={embedded ? 'flex flex-col items-center gap-8 py-16 text-center text-ink' : 'flex min-h-dvh flex-col items-center justify-center gap-8 bg-mist px-6 py-16 text-center text-ink'}
      data-testid="not-for-you"
    >
      {embedded ? null : <BrandMark />}
      <div className="flex max-w-[52ch] flex-col gap-3">
        <h1 className="text-section">{reason === 'mfa_required' ? t('notForYou.mfaTitle') : t(`notForYou.${surface}`)}</h1>
        <p className="text-body text-ink-2">
          {reason === 'mfa_required' ? t('notForYou.mfaBody') : t('notForYou.body', { name: user.displayName, org: user.orgName })}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-4">
        {reason === 'mfa_required' ? (
          <Button asChild>
            <NextLink href={SECOND_FACTOR_PATH}>{t('notForYou.mfaAction')}</NextLink>
          </Button>
        ) : (
          <Button asChild>
            <NextLink href={homePathFor(user)}>{t('notForYou.goHome')}</NextLink>
          </Button>
        )}
        <Link asChild>
          <NextLink href="/sign-in">{t('notForYou.switchPerson')}</NextLink>
        </Link>
      </div>
    </Frame>
  )
}

/** The page everyone in a suspended organisation sees, on every surface. It names no reason: that stays on the platform's record. */
export async function Paused({ user }: { user: SessionUser }) {
  const t = await getTranslations('common')
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-mist px-6 py-16 text-center text-ink" data-testid="organisation-paused">
      <BrandMark />
      <div className="flex max-w-[52ch] flex-col gap-3">
        <h1 className="text-section">{t('paused.title')}</h1>
        <p className="text-body text-ink-2">{t('paused.body', { org: user.orgName })}</p>
      </div>
      <Link asChild>
        <NextLink href="/sign-in">{t('notForYou.switchPerson')}</NextLink>
      </Link>
    </main>
  )
}
