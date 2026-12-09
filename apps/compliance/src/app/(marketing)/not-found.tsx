/**
 * The marketing 404 (docs/site/DIRECTION.md, section 10.15), in the language
 * of the product's empty states: an index card with a cobalt "Not found" tab,
 * empty, with a hollow ring where its progress would be, standing in front of
 * the four sector tabs.
 */
import { IndexTab } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { SectorTabsRow } from '@/components/marketing/graphics/SectorTabs'
import { ROUTES } from '@/components/marketing/site/links'
import '@/components/marketing/pages.css'

export default async function MarketingNotFound() {
  const t = await getTranslations('marketing.notFound')
  return (
    <section aria-labelledby="nf-title" className="mk-nf" data-testid="not-found">
      <div className="mk-wrap mk-nf-in">
        <div className="mk-nf-pic">
          <SectorTabsRow className="mk-nf-tabs" />
          <div className="mk-nf-card" role="img" aria-label={t('alt')}>
            <span className="mk-card-tab mk-nf-tab" aria-hidden>
              <IndexTab>{t('tab')}</IndexTab>
            </span>
            <span className="mk-nf-face" aria-hidden>
              <svg viewBox="0 0 88 88" className="mk-nf-ring">
                <circle cx="44" cy="44" r="38" pathLength={1} />
              </svg>
              <span className="mk-nf-lines">
                <i />
                <i />
                <i />
              </span>
            </span>
          </div>
        </div>
        <h1 id="nf-title" className="mk-nf-title">
          {t('title')}
        </h1>
        <p className="mk-nf-body">{t('body')}</p>
        <div className="mk-cta mk-nf-cta">
          <NextLink href={ROUTES.home} className="mk-btn mk-btn-primary">
            {t('home')}
          </NextLink>
          <NextLink href="/how-it-works" className="mk-btn mk-btn-quiet">
            {t('how')}
          </NextLink>
        </div>
      </div>
    </section>
  )
}
