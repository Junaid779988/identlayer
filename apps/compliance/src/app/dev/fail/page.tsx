import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { failIfArmed, testFailuresOn } from '@/server/test-failure'

export const dynamic = 'force-dynamic'

/**
 * Test only (IDENTLAYER_TEST_ERROR_PAGES, src/server/test-failure.ts): a page
 * that fails while the test asks it to and otherwise says nothing failed. In
 * any other run this page does not exist.
 */
export default async function TestFailurePage() {
  if (!testFailuresOn()) notFound()
  failIfArmed('page')
  const t = await getTranslations('system')
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-mist px-6 py-16 text-center text-ink" data-testid="test-failure-recovered">
      <h1 className="text-section">{t('testFailure.title')}</h1>
    </main>
  )
}
