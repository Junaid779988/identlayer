import { Button, EmptyState, OrbitIllustration } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { BrandMark } from '@/components/BrandMark'

export default async function NotFound() {
  const t = await getTranslations('system')
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-mist px-6 py-16 text-center text-ink" data-testid="not-found">
      <BrandMark />
      <h1 className="text-section">{t('notFound.title')}</h1>
      <EmptyState
        illustration={<OrbitIllustration />}
        message={t('notFound.body')}
        action={
          <Button asChild>
            <NextLink href="/">{t('notFound.home')}</NextLink>
          </Button>
        }
      />
    </main>
  )
}
