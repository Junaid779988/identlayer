/**
 * Home hero: three sentences, one line, two actions, then the film on its
 * stage. Centred. The entrance is CSS only, so it runs before script loads;
 * the h1 is text and is the page's largest paint.
 */
import { getTranslations } from 'next-intl/server'
import { HeroFilm } from '../film/HeroFilm'
import { CtaPair } from '../site/parts'

export async function Hero() {
  const t = await getTranslations('marketing.hero')
  return (
    <section className="mk-hero" aria-labelledby="hero-title">
      <div className="mk-wrap mk-hero-in">
        <h1 id="hero-title" className="mk-hero-title">
          <span>{t('line1')}</span> <span>{t('line2')}</span> <span>{t('line3')}</span>
        </h1>
        <p className="mk-hero-sub">{t('subline')}</p>
        <CtaPair start={t('start')} walkthrough={t('walkthrough')} className="mk-hero-cta" />
        <div className="mk-hero-stage">
          <HeroFilm />
        </div>
      </div>
    </section>
  )
}
