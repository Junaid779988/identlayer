import { Button, IndexCard, Link } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { dataMode } from '@/server/env'
import { demoOrgById, PERSONAS } from '@/server/personas'
import { signInAsPersona } from '@/server/session-actions'

export const dynamic = 'force-dynamic'

export default async function SignInPage() {
  const t = await getTranslations('system')
  const local = dataMode() === 'local'
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-section text-ink md:text-page">{local ? t('signIn.demoTitle') : t('signIn.title')}</h1>
        <p className="text-body text-ink-2">{local ? t('signIn.demoBody') : t('signIn.notConfigured')}</p>
      </div>
      {local ? (
        <ul className="grid gap-4 md:grid-cols-2" data-testid="personas">
          {PERSONAS.map((persona) => (
            <li key={persona.id}>
              <IndexCard className="flex h-full flex-col justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <p className="text-card text-ink">{persona.displayName}</p>
                  <p className="text-body text-ink-2">{t('signIn.at', { role: t(`signIn.role.${persona.role}`), org: demoOrgById(persona.orgId)?.name ?? '' })}</p>
                </div>
                <form action={signInAsPersona}>
                  <input type="hidden" name="persona" value={persona.id} />
                  <Button type="submit" variant="secondary" data-persona={persona.id}>
                    {t('signIn.signInAs', { name: persona.displayName })}
                  </Button>
                </form>
              </IndexCard>
            </li>
          ))}
        </ul>
      ) : null}
      <Link asChild>
        <NextLink href="/sign-up">{t('signIn.signUp')}</NextLink>
      </Link>
    </div>
  )
}
