import { IndexCard, StatusPill } from '@identlayer/ui'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { BrandMark } from '@/components/BrandMark'
import { formatDateTime, plural } from '@/i18n/format'
import { getLinkContext } from '@/server/context'
import { partyLinkView } from '@/server/usecases'

export const dynamic = 'force-dynamic'
/* A private link: keep it out of search engines and out of the Referer header of anything the page loads. */
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default async function PartyLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const t = await getTranslations('buyer')
  const opened = await getLinkContext(token)

  if (!opened.ok) {
    /* One page for every reason a link does not open, so a guess learns nothing. Only "slow down" differs. */
    const key = opened.reason === 'rate_limited' ? 'rateLimited' : 'unavailable'
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-8 bg-canvas px-6 py-12 text-ink" data-testid="link-unavailable">
        <BrandMark />
        <div className="flex flex-col gap-2">
          <h1 className="text-section">{t(`${key}.title`)}</h1>
          <p className="text-body text-ink-2">{t(`${key}.body`)}</p>
        </div>
      </main>
    )
  }

  const view = await partyLinkView(opened.ctx)
  const steps: { id: 'consent' | 'identity' | 'owners' | 'sourceOfFunds'; state: 'done' | 'open' | 'try_again' }[] = [
    { id: 'consent', state: view.steps.consent ? 'done' : 'open' },
    { id: 'identity', state: view.steps.identity },
    ...(view.steps.owners === null ? [] : [{ id: 'owners' as const, state: view.steps.owners ? ('done' as const) : ('open' as const) }]),
    { id: 'sourceOfFunds', state: view.steps.sourceOfFunds ? 'done' : 'open' },
  ]
  const left = steps.filter((step) => step.state !== 'done').length

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-8 bg-canvas px-6 py-12 text-ink" data-testid="link-open">
      <BrandMark />
      <div className="flex flex-col gap-3">
        <h1 className="text-section">{t('welcome.title', { name: view.party.displayName })}</h1>
        <p className="text-body">{t('welcome.askedBy', { organisation: view.organisation?.name ?? '' })}</p>
        <p className="text-body text-ink-2">{t('welcome.why')}</p>
      </div>
      <IndexCard tab={t('steps.title')} sector="lagoon" className="flex flex-col gap-4">
        <p className="text-label text-ink">{t('steps.stepsLeft', plural(left))}</p>
        <ol className="flex flex-col gap-3">
          {steps.map((step) => (
            <li key={step.id} className="flex items-center justify-between gap-3">
              <span className="text-body">{t(`steps.${step.id}`)}</span>
              <StatusPill status={step.state === 'done' ? 'cleared' : step.state === 'try_again' ? 'hold' : 'progress'} label={t(`steps.${step.state}`)} size="sm" />
            </li>
          ))}
        </ol>
      </IndexCard>
      <p className="text-body text-ink-2">{t('next')}</p>
      {view.identitySimulated ? <p className="text-caption text-ink-2">{t('simulatedNote')}</p> : null}
      <p className="text-caption text-ink-2">{t('welcome.expires', { date: formatDateTime(opened.expiresAt) })}</p>
    </main>
  )
}
