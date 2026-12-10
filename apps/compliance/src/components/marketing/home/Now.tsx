/**
 * Where identlayer is today: one paragraph at lede size under a rule, with no
 * head. The rule sets for all four kinds of business are in the engine
 * (builtSectorPacks lists them), and the dealer, corporate service provider
 * and auditor workspaces have screens, but they open only for demo
 * organisations. So the paragraph offers real estate and says the other
 * three "come next" (marketing.home.now.body).
 *
 * Under it, the four sector pages (brief 7.6), in the order and with the
 * names and states of the Sectors list in the bar (SECTORS in site/links.ts,
 * marketing.site.sectorsMenu), so the home page body reaches each of them
 * (docs pass). The same type as the Sectors list: the name at 19 px, its
 * state in ink-2 under it, a hairline between rows.
 */
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { SECTORS } from '../site/links'
import { Lede, Section } from '../site/type'

export async function Now() {
  const t = await getTranslations('marketing.home.now')
  const s = await getTranslations('marketing.site.sectorsMenu')
  return (
    <Section id="now" className="ed-now">
      <Lede>
        <p>{t('body')}</p>
      </Lede>
      <nav className="ed-now-sectors" aria-labelledby="now-sectors-title" data-testid="home-sectors">
        <h2 id="now-sectors-title" className="ed-now-sectors-title">
          {t('sectorsTitle')}
        </h2>
        <ul>
          {SECTORS.map((sector) => (
            <li key={sector.href}>
              <NextLink href={sector.href}>
                <span className="ed-sectors-name">{s(`${sector.key}.name`)}</span>
                <span className="ed-sectors-state">{s(`${sector.key}.state`)}</span>
              </NextLink>
            </li>
          ))}
        </ul>
      </nav>
    </Section>
  )
}
