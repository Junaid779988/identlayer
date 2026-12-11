import { Button } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { CircleAlert, MailCheck } from 'lucide-react'
import { AccountForm } from '@/components/account/AccountForm'
import { Note } from '@/components/account/parts'
import { getAuthProvider } from '@/server/auth/supabase-session'
import { signInServiceConfigured } from '@/server/auth/config'
import { getInvitationDeps } from '@/server/context'
import { dataMode } from '@/server/env'
import { getCaller } from '@/server/session'
import { invitationView } from '@/server/usecases'
import { acceptInvitationAction, signUpFromInvitationAction } from './actions'

export const dynamic = 'force-dynamic'

/**
 * A team invitation (docs/OPEN_QUESTIONS.md 54). The page names the
 * organisation and the role only; it never shows the invited address, so a
 * forwarded link tells its reader nothing more than who sent it. Every
 * visit counts one try at the invitation door before the token is looked up
 * (getInvitationDeps, invitationView).
 */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const t = await getTranslations('auth')
  const view = await invitationView(await getInvitationDeps(), token)
  const errors = {
    invalid_input: t('invite.errors.invalid_input'),
    not_permitted: t('invite.errors.not_permitted'),
    not_found: t('invite.errors.not_found'),
    blocked: t('invite.errors.blocked'),
    conflict: t('invite.errors.conflict'),
    not_configured: t('invite.errors.not_configured'),
    error: t('invite.errors.error'),
  }
  /* A limited try reads the same page whatever the token: nothing was looked up (brief 16). */
  const state = view === 'rate_limited' ? 'rate_limited' : view === null ? 'not_found' : view.state
  if (view === null || view === 'rate_limited' || state !== 'pending') {
    const closed = state === 'pending' ? 'not_found' : state
    return (
      <div className="flex flex-col gap-16" data-testid="invite-closed" data-state={closed}>
        <header className="flex flex-col gap-3">
          <h1 className="text-section text-ink md:text-page">{t(`invite.closed.${closed}.title`)}</h1>
        </header>
        <Note tone="hold" icon={<CircleAlert size={20} strokeWidth={1.75} />} testId="invite-closed-note">
          {t(`invite.closed.${closed}.body`)}
        </Note>
        <Button asChild variant="quiet" size="sm" className="self-start">
          <NextLink href="/sign-in">{t('invite.signInLink')}</NextLink>
        </Button>
      </div>
    )
  }
  const supabase = dataMode() === 'supabase'
  const service = supabase && signInServiceConfigured()
  const signedIn = supabase ? service && (await (await getAuthProvider()).currentUser()) !== null : (await getCaller()) !== null
  const accept = acceptInvitationAction.bind(null, token)
  const join = signUpFromInvitationAction.bind(null, token)
  const role = t(`invite.role.${view.role}`)
  return (
    <div className="flex flex-col gap-16" data-testid="invite-page">
      <header className="flex flex-col gap-3">
        <p className="text-label text-ink-3">{t(`invite.kind.${view.organisationKind}`)}</p>
        <h1 className="text-section text-ink md:text-page">{t('invite.title', { organisation: view.organisation })}</h1>
        <p className="max-w-reading text-body text-ink-2">{t('invite.body', { organisation: view.organisation, role })}</p>
      </header>
      {signedIn ? (
        <section aria-labelledby="invite-accept-title" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="invite-accept-title" className="text-card text-ink">{t('invite.signedIn.title')}</h2>
            <p className="text-body text-ink-2">{t('invite.signedIn.body')}</p>
          </div>
          <AccountForm
            testId="invite-accept-form"
            action={accept}
            followNext
            fields={[]}
            submit={t('invite.signedIn.submit')}
            submitting={t('invite.signedIn.submitting')}
            done={t('invite.signedIn.done')}
            errors={errors}
          />
        </section>
      ) : null}
      {supabase && !service ? null : (
        <section aria-labelledby="invite-join-title" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="invite-join-title" className="text-card text-ink">{t('invite.join.title')}</h2>
            <p className="text-body text-ink-2">{t('invite.join.body')}</p>
          </div>
          {supabase ? null : (
            <Note icon={<MailCheck size={20} strokeWidth={1.75} />} testId="invite-local-note">
              {t('invite.join.localNote')}
            </Note>
          )}
          <AccountForm
            testId="invite-join-form"
            action={join}
            followNext
            submitVariant={signedIn ? 'secondary' : 'primary'}
            submit={t('invite.join.submit')}
            submitting={t('invite.join.submitting')}
            done={supabase ? t('invite.join.doneConfirm') : t('invite.join.done')}
            errors={errors}
            fields={[
              { kind: 'text', name: 'name', label: t('invite.join.name'), required: t('invite.join.required.name'), maxLength: 120, autoComplete: 'name' },
              { kind: 'text', type: 'email', name: 'email', label: t('invite.join.email'), required: t('invite.join.required.email'), maxLength: 254, autoComplete: 'email' },
              ...(supabase
                ? [{ kind: 'text' as const, type: 'password' as const, name: 'password', label: t('invite.join.password'), hint: t('invite.join.passwordHint'), required: t('invite.join.required.password'), maxLength: 256, autoComplete: 'new-password' }]
                : []),
            ]}
          />
        </section>
      )}
      <p className="flex flex-wrap items-center gap-3 text-body text-ink-2" data-testid="invite-sign-in">
        {t('invite.signIn')}
        <Button asChild variant="quiet" size="sm">
          <NextLink href="/sign-in">{t('invite.signInLink')}</NextLink>
        </Button>
      </p>
    </div>
  )
}
