import { Button } from '@identlayer/ui'
import { CircleSlash, Info } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { AccountForm } from '@/components/account/AccountForm'
import { Note } from '@/components/account/parts'
import { signUpWithSupabaseAction } from '@/server/auth/actions'
import { signInServiceConfigured } from '@/server/auth/config'
import { dataMode } from '@/server/env'
import { signUpAction } from '../actions'

export const dynamic = 'force-dynamic'

export default async function SignUpPage() {
  const t = await getTranslations('auth')
  const local = dataMode() === 'local'
  /* Supabase mode with a sign-in service: Supabase Auth, or the fake provider on this computer (docs/SUPABASE.md). */
  const service = dataMode() === 'supabase' && signInServiceConfigured()
  /* The organisation name field follows the kind chosen below it. */
  const developerWords = { field: 'kind', by: { developer: { label: t('signUp.organisationDeveloper'), hint: t('signUp.organisationDeveloperHint'), required: t('signUp.required.organisationDeveloper') } } }
  if (service) {
    return (
      <div className="flex flex-col gap-16">
        <header className="flex flex-col gap-3">
          <h1 className="text-section text-ink md:text-page">{t('signUp.title')}</h1>
          <p className="max-w-reading text-body text-ink-2">{t('signUp.service.body')}</p>
        </header>
        <AccountForm
          testId="sign-up-form"
          action={signUpWithSupabaseAction}
          submit={t('signUp.service.submit')}
          submitting={t('signUp.service.submitting')}
          done={t('signUp.service.done')}
          errors={{
            invalid_input: t('signUp.service.errors.invalid_input'),
            not_permitted: t('signUp.service.errors.not_permitted'),
            not_found: t('signUp.service.errors.not_found'),
            blocked: t('signUp.service.errors.blocked'),
            conflict: t('signUp.service.errors.conflict'),
            not_configured: t('signUp.service.errors.not_configured'),
            error: t('signUp.service.errors.error'),
          }}
          fields={[
            { kind: 'text', name: 'name', label: t('signUp.name'), hint: t('signUp.nameHint'), required: t('signUp.required.name'), maxLength: 120, autoComplete: 'name' },
            { kind: 'text', type: 'email', name: 'email', label: t('signUp.email'), hint: t('signUp.emailHint'), required: t('signUp.required.email'), maxLength: 254, autoComplete: 'email' },
            { kind: 'text', type: 'password', name: 'password', label: t('signUp.service.password'), hint: t('signUp.service.passwordHint'), required: t('signUp.service.required.password'), maxLength: 256, autoComplete: 'new-password' },
            { kind: 'text', name: 'organisation', label: t('signUp.organisation'), hint: t('signUp.organisationHint'), required: t('signUp.required.organisation'), maxLength: 160, autoComplete: 'organization', follows: developerWords },
            { kind: 'radio', name: 'kind', label: t('signUp.kind'), defaultValue: 'brokerage', options: [{ value: 'brokerage', label: t('signUp.kindBrokerage'), hint: t('signUp.kindBrokerageHint') }, { value: 'developer', label: t('signUp.kindDeveloper'), hint: t('signUp.kindDeveloperHint') }] },
          ]}
        />
        <p className="flex flex-wrap items-center gap-3 text-body text-ink-2">
          {t('signUp.haveAccount')}
          <Button asChild variant="quiet" size="sm">
            <NextLink href="/sign-in">{t('signUp.signIn')}</NextLink>
          </Button>
        </p>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-16">
      <header className="flex flex-col gap-3">
        <h1 className="text-section text-ink md:text-page">{local ? t('signUp.title') : t('signUp.notConfiguredTitle')}</h1>
        <p className="max-w-reading text-body text-ink-2">{local ? t('signUp.body') : t('signUp.notConfigured')}</p>
      </header>
      {local ? (
        <div className="flex flex-col gap-8">
          <Note icon={<Info size={20} strokeWidth={1.75} />}>{t('signUp.localNote')}</Note>
          <AccountForm
            testId="sign-up-form"
            action={signUpAction}
            followNext
            submit={t('signUp.submit')}
            submitting={t('signUp.submitting')}
            done={t('signUp.done')}
            errors={{
              invalid_input: t('signUp.errors.invalid_input'),
              not_permitted: t('signUp.errors.not_permitted'),
              not_found: t('signUp.errors.not_found'),
              blocked: t('signUp.errors.blocked'),
              conflict: t('signUp.errors.conflict'),
              not_configured: t('signUp.errors.not_configured'),
              error: t('signUp.errors.error'),
            }}
            fields={[
              { kind: 'text', name: 'name', label: t('signUp.name'), hint: t('signUp.nameHint'), required: t('signUp.required.name'), maxLength: 120, autoComplete: 'name' },
              { kind: 'text', type: 'email', name: 'email', label: t('signUp.email'), hint: t('signUp.emailHint'), required: t('signUp.required.email'), maxLength: 254, autoComplete: 'email' },
              { kind: 'text', name: 'organisation', label: t('signUp.organisation'), hint: t('signUp.organisationHint'), required: t('signUp.required.organisation'), maxLength: 160, autoComplete: 'organization', follows: developerWords },
              { kind: 'radio', name: 'kind', label: t('signUp.kind'), defaultValue: 'brokerage', options: [{ value: 'brokerage', label: t('signUp.kindBrokerage'), hint: t('signUp.kindBrokerageHint') }, { value: 'developer', label: t('signUp.kindDeveloper'), hint: t('signUp.kindDeveloperHint') }] },
            ]}
          />
        </div>
      ) : (
        <Note icon={<CircleSlash size={20} strokeWidth={1.75} />} testId="sign-up-not-configured">
          {t('signUp.notConfigured')}
        </Note>
      )}
      <p className="flex flex-wrap items-center gap-3 text-body text-ink-2">
        {t('signUp.haveAccount')}
        <Button asChild variant="quiet" size="sm">
          <NextLink href="/sign-in">{t('signUp.signIn')}</NextLink>
        </Button>
      </p>
    </div>
  )
}
