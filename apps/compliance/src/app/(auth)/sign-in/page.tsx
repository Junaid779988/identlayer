import { Button, RowCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { Note } from '@/components/account/parts'
import { getLocalAccounts } from '@/server/context'
import { dataMode } from '@/server/env'
import { demoOrgById, PERSONAS } from '@/server/personas'
import { signInAsPersona } from '@/server/session-actions'
import { signInAsAccount } from '../actions'
import { CircleSlash } from 'lucide-react'

export const dynamic = 'force-dynamic'

export default async function SignInPage() {
  const t = await getTranslations('auth')
  const local = dataMode() === 'local'
  const accounts = local ? await getLocalAccounts() : []
  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-3">
        <h1 className="text-section text-ink md:text-page">{local ? t('signIn.title') : t('signIn.notConfiguredTitle')}</h1>
        <p className="max-w-reading text-body text-ink-2">{local ? t('signIn.body') : t('signIn.notConfigured')}</p>
      </header>

      {local ? (
        <>
          <section aria-labelledby="accounts-title" className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h2 id="accounts-title" className="text-card text-ink">
                {t('signIn.accountsTitle')}
              </h2>
              <p className="text-body text-ink-2">{t('signIn.accountsBody')}</p>
            </div>
            {accounts.length === 0 ? (
              <p className="rounded-row bg-mist p-4 text-label font-normal text-ink-2" data-testid="no-accounts">
                {t('signIn.accountsEmpty')}
              </p>
            ) : (
              <ul className="flex flex-col gap-3" data-testid="accounts">
                {accounts.map((account) => (
                  <li key={account.userId}>
                    <RowCard className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-label text-ink">{account.displayName}</p>
                        <p className="truncate text-caption text-ink-2">{account.orgName}</p>
                      </div>
                      <form action={signInAsAccount}>
                        <input type="hidden" name="account" value={account.userId} />
                        <Button type="submit" variant="secondary" size="sm" data-account={account.displayName} aria-label={t('signIn.signInAs', { name: account.displayName })}>
                          {t('signIn.submit')}
                        </Button>
                      </form>
                    </RowCard>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="personas-title" className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h2 id="personas-title" className="text-card text-ink">
                {t('signIn.personasTitle')}
              </h2>
              <p className="text-body text-ink-2">{t('signIn.personasBody')}</p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2" data-testid="personas">
              {PERSONAS.map((persona) => (
                <li key={persona.id}>
                  <RowCard className="flex h-full flex-col justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-label text-ink">{persona.displayName}</p>
                      <p className="text-caption text-ink-2">{t('signIn.at', { role: t(`signIn.role.${persona.role}`), org: demoOrgById(persona.orgId)?.name ?? '' })}</p>
                    </div>
                    <form action={signInAsPersona}>
                      <input type="hidden" name="persona" value={persona.id} />
                      <Button type="submit" variant="secondary" size="sm" data-persona={persona.id} aria-label={t('signIn.signInAs', { name: persona.displayName })}>
                        {t('signIn.submit')}
                      </Button>
                    </form>
                  </RowCard>
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : (
        <Note icon={<CircleSlash size={20} strokeWidth={1.75} />} testId="sign-in-not-configured">
          {t('signIn.notConfigured')}
        </Note>
      )}

      <p className="flex flex-wrap items-center gap-3 text-body text-ink-2">
        {t('signIn.noAccount')}
        <Button asChild variant="quiet" size="sm">
          <NextLink href="/sign-up">{t('signIn.signUp')}</NextLink>
        </Button>
      </p>
    </div>
  )
}
