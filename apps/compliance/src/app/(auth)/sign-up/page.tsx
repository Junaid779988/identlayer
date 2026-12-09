import { Button } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'

export default async function SignUpPage() {
  const t = await getTranslations('system')
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-section text-ink md:text-page">{t('signUp.title')}</h1>
        <p className="text-body text-ink-2">{t('signUp.body')}</p>
      </div>
      <div>
        <Button asChild>
          <NextLink href="/sign-in">{t('signUp.toDemo')}</NextLink>
        </Button>
      </div>
    </div>
  )
}
