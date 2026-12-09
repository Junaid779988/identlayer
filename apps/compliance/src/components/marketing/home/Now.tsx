/**
 * Where identlayer is today: one paragraph at lede size under a rule, with no
 * head. The rule sets for the three other kinds of business exist in the
 * engine (builtSectorPacks lists all four), but only the real estate
 * workspace has screens, so the paragraph says "come next" for the others.
 */
import { getTranslations } from 'next-intl/server'
import { Lede, Section } from '../site/type'

export async function Now() {
  const t = await getTranslations('marketing.home.now')
  return (
    <Section id="now" className="ed-now">
      <Lede>
        <p>{t('body')}</p>
      </Lede>
    </Section>
  )
}
