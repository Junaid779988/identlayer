/**
 * Where identlayer is today: one paragraph at lede size under a rule, with no
 * head. The rule sets for all four kinds of business are in the engine
 * (builtSectorPacks lists them), and the dealer, corporate service provider
 * and auditor workspaces have screens, but they open only for demo
 * organisations. So the paragraph offers real estate and says the other
 * three "come next" (marketing.home.now.body).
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
