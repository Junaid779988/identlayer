/**
 * The home hero (DIRECTION.md, section 8): "Who paid for unit 1804?" at
 * 149 px across the grid, the standfirst in columns 8 to 12, bottom-aligned
 * with the second line, then the film.
 */
import { getTranslations } from 'next-intl/server'
import { Film } from '../film/Film'
import { say } from '../site/rich'
import { ROUTES } from '../site/links'
import { Button, Head, TextLink } from '../site/type'

export async function Hero() {
  const t = await getTranslations('marketing.home.hero')
  return (
    <section className="ed-hero" aria-labelledby="hero-head">
      <div className="ed-wrap ed-grid">
        <Head as="h1" size="4xl" id="hero-head">
          {say(t, 'title')}
        </Head>
        <div className="ed-hero-stand">
          <p>{say(t, 'standfirst')}</p>
          <div className="ed-hero-cta">
            <Button href={ROUTES.walkthrough}>{t('walkthrough')}</Button>
            <TextLink href="#files">{t('read')}</TextLink>
          </div>
        </div>
      </div>
      <Film />
    </section>
  )
}
