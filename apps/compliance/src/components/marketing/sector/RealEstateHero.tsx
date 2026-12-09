/**
 * The real estate page's first screen, 7 + 5: the promise on the leading
 * side, the finished buyer file on a daylight stage on the trailing side.
 * The entrance is CSS only (it runs before script), and the file is the
 * finished picture, so nothing waits on JavaScript.
 */
import { getTranslations } from 'next-intl/server'
import { BuyerFile } from '../graphics/BuyerFile'
import { Caption, CtaPair } from '../site/parts'

export async function RealEstateHero() {
  const t = await getTranslations('marketing')
  return (
    <section className="re-hero" aria-labelledby="re-title">
      <div className="mk-wrap re-hero-in">
        <div className="re-hero-text">
          <h1 id="re-title" className="re-h1">
            {t('realEstate.hero.title')}
          </h1>
          <p className="re-hero-sub">{t('realEstate.hero.sub')}</p>
          <CtaPair start={t('realEstate.hero.start')} walkthrough={t('realEstate.hero.walkthrough')} className="re-hero-cta" />
        </div>
        <figure className="re-hero-fig">
          <div className="re-stage re-hero-stage">
            <BuyerFile className="re-hero-file" />
          </div>
          <Caption className="re-hero-cap">{t('graphics.officerCaption')}</Caption>
        </figure>
      </div>
    </section>
  )
}
