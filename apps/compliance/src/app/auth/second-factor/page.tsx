import { Button } from '@identlayer/ui'
import { CircleCheck, CircleSlash } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { redirect } from 'next/navigation'
import { AccountForm, type AccountErrorWords } from '@/components/account/AccountForm'
import { Note } from '@/components/account/parts'
import { SecondFactorEnrolment } from '@/components/account/SecondFactorEnrolment'
import { requestSecondFactorResetAction, signOutSupabaseAction, startSecondFactorAction, verifySecondFactorAction } from '@/server/auth/actions'
import { secondFactorView } from '@/server/auth/second-factor'

export const dynamic = 'force-dynamic'

/**
 * The second sign-in step in supabase mode: set up an authenticator app, or
 * enter its code. Roles that need it (everyone but agents and viewers) are
 * sent here after signing in, and the gate sends them here from any surface
 * until this session has passed it.
 */
export default async function SecondFactorPage() {
  const t = await getTranslations('auth')
  const view = await secondFactorView()
  if (view.state === 'signed_out') redirect('/sign-in')

  const errors: AccountErrorWords = {
    invalid_input: t('secondFactor.errors.invalid_input'),
    not_permitted: t('secondFactor.errors.not_permitted'),
    not_found: t('secondFactor.errors.not_found'),
    blocked: t('secondFactor.errors.blocked'),
    conflict: t('secondFactor.errors.conflict'),
    not_configured: t('secondFactor.errors.not_configured'),
    error: t('secondFactor.errors.error'),
  }
  const title =
    view.state === 'not_configured'
      ? t('secondFactor.notConfiguredTitle')
      : view.state === 'done'
        ? t('secondFactor.doneTitle')
        : view.state === 'verify'
          ? t('secondFactor.verifyTitle')
          : t('secondFactor.enrolTitle')
  const body =
    view.state === 'not_configured'
      ? t('secondFactor.notConfigured')
      : view.state === 'done'
        ? t('secondFactor.doneBody')
        : view.state === 'verify'
          ? t('secondFactor.verifyBody')
          : t('secondFactor.enrolBody')

  return (
    <div className="flex flex-col gap-12" data-testid="second-factor" data-step={view.state}>
      <header className="flex flex-col gap-3">
        <h1 className="text-section text-ink md:text-page">{title}</h1>
        <p className="max-w-reading text-body text-ink-2">{body}</p>
      </header>

      {view.state === 'not_configured' ? (
        <Note icon={<CircleSlash size={20} strokeWidth={1.75} />} testId="second-factor-not-configured">
          {t('secondFactor.notConfigured')}
        </Note>
      ) : null}

      {view.state === 'done' ? (
        <div className="flex flex-wrap items-center gap-4">
          <Note tone="cleared" icon={<CircleCheck size={20} strokeWidth={1.75} />}>{t('secondFactor.done')}</Note>
          {view.home !== null ? (
            <Button asChild>
              <NextLink href={view.home}>{t('secondFactor.goHome')}</NextLink>
            </Button>
          ) : null}
        </div>
      ) : null}

      {view.state === 'verify' ? (
        <AccountForm
          testId="second-factor-form"
          action={verifySecondFactorAction}
          followNext
          submit={t('secondFactor.submit')}
          submitting={t('secondFactor.submitting')}
          done={t('secondFactor.done')}
          errors={errors}
          fields={[
            { kind: 'text', name: 'code', label: t('secondFactor.code'), hint: t('secondFactor.codeHint'), required: t('secondFactor.required'), maxLength: 7, mono: true, inputMode: 'numeric', autoComplete: 'one-time-code' },
          ]}
        />
      ) : null}

      {view.state === 'verify' ? (
        <section aria-labelledby="lost-title" className="flex flex-col gap-4" data-testid="second-factor-lost">
          <div className="flex flex-col gap-1">
            <h2 id="lost-title" className="text-card text-ink">
              {t('secondFactor.lost.title')}
            </h2>
            <p className="max-w-reading text-body text-ink-2">{t('secondFactor.lost.body')}</p>
          </div>
          <AccountForm
            testId="second-factor-reset-form"
            submitVariant="secondary"
            action={requestSecondFactorResetAction}
            submit={t('secondFactor.lost.submit')}
            submitting={t('secondFactor.lost.submitting')}
            done={t('secondFactor.lost.done')}
            errors={{
              invalid_input: t('secondFactor.lost.errors.invalid_input'),
              not_permitted: t('secondFactor.lost.errors.not_permitted'),
              not_found: t('secondFactor.lost.errors.not_found'),
              blocked: t('secondFactor.lost.errors.blocked'),
              conflict: t('secondFactor.lost.errors.conflict'),
              not_configured: t('secondFactor.lost.errors.not_configured'),
              error: t('secondFactor.lost.errors.error'),
            }}
            fields={[]}
          />
        </section>
      ) : null}

      {view.state === 'enrol' ? (
        <SecondFactorEnrolment
          start={startSecondFactorAction}
          verify={verifySecondFactorAction}
          words={{
            start: t('secondFactor.start'),
            starting: t('secondFactor.starting'),
            qrAlt: t('secondFactor.qrAlt'),
            secretLabel: t('secondFactor.secretLabel'),
            code: t('secondFactor.code'),
            codeHint: t('secondFactor.codeHint'),
            required: t('secondFactor.required'),
            submit: t('secondFactor.submit'),
            submitting: t('secondFactor.submitting'),
            done: t('secondFactor.done'),
            errors,
          }}
        />
      ) : null}

      {view.state !== 'not_configured' ? (
        <form action={signOutSupabaseAction}>
          <Button type="submit" variant="quiet" size="sm" className="-ms-3" data-testid="second-factor-sign-out">
            {t('secondFactor.signOut')}
          </Button>
        </form>
      ) : null}
    </div>
  )
}
