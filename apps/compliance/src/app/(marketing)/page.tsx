import { SECTOR_PACK_IDS, SECTOR_PACKS, type SectorPackId } from '@identlayer/core'
import { Button, IndexCard, StatusPill, type Sector } from '@identlayer/ui'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { PLANS } from '@/config/plans'
import { formatAmount, plural } from '@/i18n/format'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('marketing')
  return { title: t('meta.title'), description: t('meta.description') }
}

/** Message keys cannot hold a dot, so `ae.real_estate` is looked up as `ae_real_estate`. */
const sectorKey = (id: SectorPackId) => id.replace('.', '_') as SectorMessageKey
type SectorMessageKey = { [Id in SectorPackId]: Id extends `${infer A}.${infer B}` ? `${A}_${B}` : Id }[SectorPackId]

const STEPS = ['one', 'two', 'three'] as const

/** A pack names its colour family as a token. Anything unexpected falls back to the neutral family. */
function sectorOf(token: string): Sector {
  return token === 'lagoon' || token === 'saffron' || token === 'iris' || token === 'rose' ? token : 'cobalt'
}

export default async function MarketingHome() {
  const t = await getTranslations('marketing')
  const b = await getTranslations('billing')
  const c = await getTranslations('common')
  return (
    <div className="mx-auto flex w-full max-w-content flex-col gap-24 px-[var(--page-pad)] py-16 md:py-24">
      <section className="flex max-w-[60ch] flex-col gap-6">
        <h1 className="text-section text-ink md:text-page">{t('hero.headline')}</h1>
        <p className="text-body text-ink-2">{t('hero.subline')}</p>
        <div className="flex flex-wrap gap-4">
          <Button asChild variant="brand" size="lg">
            <NextLink href="/sign-up">{t('hero.start')}</NextLink>
          </Button>
          <Button asChild variant="secondary" size="lg">
            <NextLink href="/sign-in">{t('hero.walkthrough')}</NextLink>
          </Button>
        </div>
      </section>

      <section id="sectors" className="flex flex-col gap-8" aria-labelledby="sectors-title">
        <h2 id="sectors-title" className="text-section text-ink">
          {t('sectors.title')}
        </h2>
        <ul className="grid gap-6 md:grid-cols-2" data-testid="sector-cards">
          {SECTOR_PACK_IDS.map((id) => {
            const pack = SECTOR_PACKS[id]
            const built = pack.status === 'built'
            const key = sectorKey(id)
            const rules = pack.triggers.length + pack.sanctionsRules.length + pack.proceedRules.length
            return (
              <li key={id}>
                <IndexCard tab={built ? t('sectors.live') : t('sectors.comingNext')} sector={sectorOf(pack.colourToken)} className="flex h-full flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <h3 className="text-card text-ink">{t(`sectors.${key}.name`)}</h3>
                    <StatusPill status={built ? 'cleared' : 'progress'} label={built ? t('sectors.live') : t('sectors.comingNext')} size="sm" />
                  </div>
                  <p className="text-body text-ink-2">{t(`sectors.${key}.body`)}</p>
                  {built ? <p className="text-caption text-ink-2 tabular-nums">{t('sectors.rulesCited', { count: plural(rules).n })}</p> : null}
                </IndexCard>
              </li>
            )
          })}
        </ul>
      </section>

      <section id="how" className="flex flex-col gap-8" aria-labelledby="how-title">
        <h2 id="how-title" className="text-section text-ink">
          {t('how.title')}
        </h2>
        <ol className="grid gap-6 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step} className="flex flex-col gap-2">
              <span className="text-figure text-cobalt-600 tabular-nums" aria-hidden>
                {plural(index + 1).n}
              </span>
              <h3 className="text-card text-ink">{t(`how.steps.${step}.title`)}</h3>
              <p className="text-body text-ink-2">{t(`how.steps.${step}.body`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="pricing" className="flex flex-col gap-8" aria-labelledby="pricing-title">
        <div className="flex flex-col gap-2">
          <h2 id="pricing-title" className="text-section text-ink">
            {t('pricing.title')}
          </h2>
          <p className="text-body text-ink-2">{t('pricing.body')}</p>
        </div>
        <ul className="grid gap-6 md:grid-cols-3" data-testid="pricing">
          {PLANS.map((plan) => {
            const amount = formatAmount(plan.monthlyPriceAed)
            return (
              <li key={plan.id}>
                <IndexCard className="flex flex-col gap-2">
                  <h3 className="text-card text-ink">{b(`plans.${plan.nameKey}`)}</h3>
                  <p className="text-body text-ink-2 tabular-nums">{amount === null ? c('money.notSet') : b('home.perMonth', { price: c('money.aed', { amount }) })}</p>
                </IndexCard>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
