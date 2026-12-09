/**
 * The closing band every page ends on: a row of bare tabs rising, the
 * invitation at 76 px, and the two actions. Pass other words for other pages.
 */
import { getTranslations } from 'next-intl/server'
import { SectorTabsRow } from '../graphics/SectorTabs'
import { Reveal } from '../motion/Reveal'
import { CtaPair, Section } from './parts'

export async function Closing({ title, body }: { title?: string; body?: string }) {
  const t = await getTranslations('marketing.closing')
  return (
    <Section labelledBy="closing-title" className="mk-closing">
      <Reveal className="mk-closing-in">
        <SectorTabsRow sectors={['lagoon', 'cobalt', 'cobalt']} play={0.9} className="mk-closing-tabs" />
        <h2 id="closing-title" className="mk-closing-title">
          {title ?? t('title')}
        </h2>
        <p className="mk-closing-body">{body ?? t('body')}</p>
        <CtaPair start={t('start')} walkthrough={t('walkthrough')} className="mk-closing-cta" />
      </Reveal>
    </Section>
  )
}
