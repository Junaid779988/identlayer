import { Button } from '@identlayer/ui'
import { CircleSlash, Info } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { AccountForm } from '@/components/account/AccountForm'
import { Note } from '@/components/account/parts'
import { dataMode } from '@/server/env'
import { signUpAction } from '../actions'

export const dynamic = 'force-dynamic'

export default async function SignUpPage() {
  const t = await getTranslations('auth')
  const local = dataMode() === 'local'
  return (
    <div className="flex flex-col gap-12">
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
            next="/onboarding"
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
              { kind: 'text', name: 'organisation', label: t('signUp.organisation'), hint: t('signUp.organisationHint'), required: t('signUp.required.organisation'), maxLength: 160, autoComplete: 'organization' },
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
